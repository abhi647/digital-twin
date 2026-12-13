// Packaging adapter: the only route from model output to the scene and the KPI panel.
// Sources (all produce the existing API result schema):
//   saved   - committed synthetic fixtures (public/gallery/data/beverage/*.json)
//   api     - an existing run opened by ID through /api/v1/runs/{id}/results (+ /events)
//   browser - the identical engine file run in a Web Worker
// The adapter never computes metrics; it only re-indexes the model's own snapshots.

export const SCENARIOS = [
  { id: 'baseline', label: 'Baseline', change: 'As specified' },
  { id: 'faster-filler', label: 'Faster filler', change: 'Filler 4.5 → 3.6 s per case-eq.' },
  { id: 'second-case-packer', label: 'Second case packer', change: 'Case packers 1 → 2 (parallel)' },
]
export const STATION_IDS = ['filler', 'labeler', 'case-packer', 'palletizer']

const dataBase = new URL('../../data/beverage/', import.meta.url)

export async function loadSaved() {
  const out = {}
  await Promise.all(SCENARIOS.map(async (s) => { const r = await fetch(new URL(`${s.id}.json`, dataBase)); if (!r.ok) throw new Error(`saved run ${s.id}: HTTP ${r.status}`); out[s.id] = await r.json() }))
  return { source: 'saved', results: out }
}

// Open a run saved by the existing results API, by run ID (contract unchanged).
// Only the replay seed's trace is downloaded (paged through /events); other seeds come back
// as metrics only, which is all the batch table needs.
export async function loadApiRun(runId, { base = '', replaySeed } = {}) {
  const id = encodeURIComponent(runId)
  const st = await fetch(`${base}/api/v1/runs/${id}`).then((r) => r.json())
  if (st.status !== 'completed') throw new Error(st.detail || `run ${runId} is ${st.status}`)
  const rr = await fetch(`${base}/api/v1/runs/${id}/results?events=none`); if (!rr.ok) throw new Error(`results HTTP ${rr.status}`)
  const result = await rr.json()
  const seed = result.perSeed.some((p) => p.seed === replaySeed) ? replaySeed : result.perSeed[0].seed
  const events = []
  for (let cursor = 0; cursor !== null;) {
    const r = await fetch(`${base}/api/v1/runs/${id}/events?seed=${seed}&cursor=${cursor}&limit=500`); if (!r.ok) throw new Error(`events HTTP ${r.status}`)
    const page = await r.json(); events.push(...page.items); cursor = page.nextCursor
  }
  result.perSeed.find((p) => p.seed === seed).events = events
  result.replay = { ...(result.replay || {}), seed, playback: 'sampled-snapshots', eventsIncludedForSeeds: [seed] }
  return result
}

export async function apiAvailable() {
  try { const r = await fetch('/api/v1/twins/packaging-line', { cache: 'no-store' }); return r.ok } catch { return false }
}

// Run a full three-scenario comparison through the API, then open each run by ID.
export async function runViaApi(shared, onStatus = () => {}, replaySeed = shared.seeds?.[0]) {
  const ids = {}
  for (const s of SCENARIOS) {
    const r = await fetch('/api/v1/runs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...shared, scenarioId: s.id }) })
    const x = await r.json(); if (!r.ok) throw new Error(x.detail); ids[s.id] = x.runId
  }
  const out = {}
  for (const s of SCENARIOS) {
    for (let i = 0; ; i++) { const st = await fetch(`/api/v1/runs/${ids[s.id]}`).then((r) => r.json()); onStatus(`${s.label}: ${st.status}`); if (st.status === 'completed') break; if (st.status === 'failed') throw new Error(st.error); await new Promise((r) => setTimeout(r, 150)) }
    out[s.id] = await loadApiRun(ids[s.id], { replaySeed })
  }
  return { source: 'api', results: out, runIds: ids }
}

export function runInBrowser(shared, onStatus = () => {}) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('../worker.js', import.meta.url), { type: 'module' })
    w.onmessage = (e) => { if (e.data.status) return onStatus(e.data.status); w.terminate(); e.data.error ? reject(new Error(e.data.error)) : resolve({ source: 'browser', results: e.data.results }) }
    w.onerror = (e) => { w.terminate(); reject(new Error(e.message)) }
    w.postMessage({ shared })
  })
}

// Index one seed's sampled snapshots into frames. Frame 0 is the empty line at t = 0
// (before the first sample). Between samples the viewer holds the last sample; it never
// interpolates positions.
export function framesFor(result, seed) {
  const ps = result.perSeed.find((p) => p.seed === seed)
  if (!ps?.events?.length) throw new Error(`no event trace for seed ${seed} in ${result.runId}`)
  const horizon = result.simulatedHorizon.value * 3600
  const byT = new Map()
  let good = 0
  const goodAt = []
  for (const e of ps.events) {
    if (e.eventType === 'snapshot') {
      if (!byT.has(e.modelTimeSeconds)) byT.set(e.modelTimeSeconds, {})
      byT.get(e.modelTimeSeconds)[e.stationId] = { state: e.state, machineStates: e.machineStates, queue: e.quantity, bufferId: e.bufferId }
    } else if (e.eventType === 'good-cases-completed') { good = e.cumulativeQuantity; goodAt.push([e.modelTimeSeconds, good]) }
  }
  const times = [...byT.keys()].sort((a, b) => a - b)
  const interval = times.length > 1 ? times[1] - times[0] : horizon
  const empty = Object.fromEntries(STATION_IDS.map((id) => [id, { state: 'idle', machineStates: [], queue: 0 }]))
  const frames = [{ t: 0, stations: empty, good: 0, beforeFirstSample: true }]
  let gi = 0, g = 0
  for (const t of times) { while (gi < goodAt.length && goodAt[gi][0] <= t) g = goodAt[gi++][1]; frames.push({ t, stations: byT.get(t), good: g }) }
  return { seed, horizon, interval, playback: 'sampled-snapshots', frames, finalGood: ps.goodCases, perSeed: ps }
}

export function frameAt(trace, t) {
  // last sample at or before t (binary search)
  const f = trace.frames
  let lo = 0, hi = f.length - 1
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (f[m].t <= t) lo = m; else hi = m - 1 }
  return f[lo]
}

// Inputs that are identical across the three scenarios, and what each scenario changes.
export function comparisonInputs(results) {
  const ids = Object.keys(results), first = results[ids[0]]
  const seeds = first.seeds, horizon = first.simulatedHorizon.value
  const same = ids.every((id) => JSON.stringify(results[id].seeds) === JSON.stringify(seeds) && results[id].simulatedHorizon.value === horizon && results[id].summary.targetGoodCases === first.summary.targetGoodCases)
  const overrides = results[ids[0]].effectiveInputs?.overrides ?? {}
  return { seeds, horizonHours: horizon, targetGoodCases: first.summary.targetGoodCases, consistent: same, overrides }
}
