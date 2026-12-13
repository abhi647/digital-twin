// Narrow adapter around the pinned Airsup Factory Skill DES (AirsupHQ/factory-skill@9fde7554).
// This file runs unchanged in Node (src/server.js, tests, fixture builder) and in the browser
// (gallery Web Worker). Rendering code must never import anything but its exports.
import './airsup-des.js'

export const TWIN_ID = 'packaging-line'
export const MODEL_VERSION = '1.0.0-airsup-9fde755'
export const FIXTURE_VERSION = '1.0.0'
export const DEFAULT_SEEDS = Array.from({ length: 30 }, (_, i) => i + 101)
export const STATIONS = [
  { id: 'filler', name: 'Filler', machine: 'filler', ct: 4.5, buffer: 999999, servers: 1 },
  { id: 'labeler', name: 'Labeler', machine: 'vision', ct: 5.0, buffer: 30, servers: 1 },
  { id: 'case-packer', name: 'Case packer', machine: 'packer', ct: 7.2, buffer: 40, servers: 1 },
  { id: 'palletizer', name: 'Palletizer', machine: 'robot', ct: 4.8, buffer: 24, servers: 1 },
]

const FS = globalThis.FactorySkill

export function validateInput(body = {}) {
  const allowed = new Set(['scenarioId', 'horizonHours', 'targetGoodCases', 'seeds', 'fixture', 'overrides'])
  for (const key of Object.keys(body)) if (!allowed.has(key)) throw bad(`Unsupported field: ${key}`)
  const scenarioId = body.scenarioId || 'baseline'
  if (!['baseline', 'faster-filler', 'second-case-packer'].includes(scenarioId)) throw bad('scenarioId must be baseline, faster-filler, or second-case-packer')
  const horizonHours = numberIn(body.horizonHours ?? 8, 1, 24, 'horizonHours')
  const targetGoodCases = numberIn(body.targetGoodCases ?? 4600, 1, 20000, 'targetGoodCases')
  const seeds = body.seeds ?? DEFAULT_SEEDS
  if (!Array.isArray(seeds) || seeds.length < 1 || seeds.length > 100 || seeds.some((x) => !Number.isInteger(x) || x < 0 || x > 0xffffffff)) throw bad('seeds must contain 1–100 unsigned 32-bit integers')
  const fixture = body.fixture === true
  const overrides = body.overrides || {}
  const permittedStations = new Set(STATIONS.map((s) => s.id))
  for (const [id, o] of Object.entries(overrides)) {
    if (!permittedStations.has(id)) throw bad(`Unsupported station override: ${id}`)
    for (const key of Object.keys(o)) if (!['cycleTimeSeconds', 'machines', 'bufferCases'].includes(key)) throw bad(`Unsupported override ${id}.${key}`)
    if (o.cycleTimeSeconds != null) numberIn(o.cycleTimeSeconds, 0.5, 60, `${id}.cycleTimeSeconds`)
    if (o.machines != null && (!Number.isInteger(o.machines) || o.machines < 1 || o.machines > 4)) throw bad(`${id}.machines must be an integer from 1 to 4`)
    if (o.bufferCases != null && (!Number.isInteger(o.bufferCases) || o.bufferCases < 1 || o.bufferCases > 500)) throw bad(`${id}.bufferCases must be an integer from 1 to 500`)
  }
  return { scenarioId, horizonHours, targetGoodCases, seeds: [...new Set(seeds)], fixture, overrides }
}

function numberIn(v, min, max, name) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw bad(`${name} must be between ${min} and ${max}`)
  return v
}
function bad(message) { const e = new Error(message); e.status = 400; return e }

export function effectiveStations(input) {
  const defaults = input.fixture ? { cv: 0, yield: 1, mtbf: 0, mttr: 0 } : { cv: 0.08, yield: 0.999, mtbf: 180 * 60, mttr: 4 * 60 }
  const preset = input.scenarioId === 'faster-filler' ? { filler: { ct: 3.6 } } : input.scenarioId === 'second-case-packer' ? { 'case-packer': { servers: 2 } } : {}
  return STATIONS.map((s) => {
    const o = input.overrides[s.id] || {}
    return { ...s, ...defaults, ...(preset[s.id] || {}), ct: o.cycleTimeSeconds ?? preset[s.id]?.ct ?? s.ct, servers: o.machines ?? preset[s.id]?.servers ?? s.servers, buffer: o.bufferCases ?? s.buffer, yield: defaults.yield }
  })
}

export function makePlan(input) {
  const spec = {
    id: TWIN_ID, title: 'Packaging line digital twin', prompt: 'fictional beverage packaging line',
    product: { name: 'case-equivalent', unit: 'good cases', perToken: 1 },
    demand: { perDay: input.targetGoodCases }, calendar: { shifts: 1, hoursPerShift: input.horizonHours, startHour: 6 },
    sizing: { targetUtil: 1 }, release: 'capacity', seed: input.seeds[0],
    stations: effectiveStations(input).map((s, i) => ({ ...s, input: i === 0 ? 'feed' : undefined, stage: s.id })),
  }
  return FS.plan(spec)
}

export function runSeed(input, seed, withEvents = true) {
  const plan = makePlan(input)
  const sim = new FS.Sim(plan, { seed, release: 'capacity', snapEvery: 60 })
  const horizon = input.horizonHours * 3600
  const events = []
  let lastGood = 0, lastScrap = 0, sequence = 0
  const step = 30
  while (sim.t < horizon) {
    sim.runUntil(Math.min(horizon, sim.t + step))
    if (withEvents) {
      for (const s of sim.list) {
        const states = s.servers.map((x) => x.state)
        const queues = Object.fromEntries(Object.entries(s.inputs).filter(([k]) => k !== '$src').map(([k, q]) => [k, q.length]))
        events.push({ modelTimeSeconds: sim.t, sequenceNumber: ++sequence, stationId: s.id, bufferId: s.after.length ? `${s.after[0]}-to-${s.id}` : null, eventType: 'snapshot', state: dominant(states), quantity: Object.values(queues).reduce((a, b) => a + b, 0), machineStates: states })
      }
      if (sim.shipped !== lastGood) events.push({ modelTimeSeconds: sim.t, sequenceNumber: ++sequence, stationId: 'palletizer', bufferId: null, eventType: 'good-cases-completed', state: 'busy', quantity: sim.shipped - lastGood, cumulativeQuantity: sim.shipped })
      if (sim.scrapped !== lastScrap) events.push({ modelTimeSeconds: sim.t, sequenceNumber: ++sequence, stationId: null, bufferId: null, eventType: 'scrap', state: null, quantity: sim.scrapped - lastScrap, cumulativeQuantity: sim.scrapped })
      lastGood = sim.shipped; lastScrap = sim.scrapped
    }
  }
  const win = sim.window(horizon + 1)
  const stationMetrics = Object.fromEntries(plan.stations.map((s) => [s.id, { ...win.st[s.id], busySeconds: round(win.st[s.id].busy * horizon), blockedSeconds: round(win.st[s.id].blocked * horizon), starvedSeconds: round(win.st[s.id].starved * horizon), downSeconds: round(win.st[s.id].down * horizon), denominatorSecondsPerMachine: horizon, machines: s.servers }]))
  const bottleneck = sim.bottleneck(horizon + 1).id
  const endWipCases=sim.wip(), releasedCases=sim.started
  return { seed, goodCases: sim.shipped, targetGap: sim.shipped - input.targetGoodCases, targetHit: sim.shipped >= input.targetGoodCases, releasedCases, endWipCases, scrapCases: sim.scrapped, materialAccountingDelta: releasedCases - sim.shipped - sim.scrapped - endWipCases, likelyBottleneck: bottleneck, stationMetrics, events }
}

function dominant(a) { return ['down', 'blocked', 'busy', 'idle'].find((x) => a.includes(x)) || 'idle' }
function round(v) { return Math.round(v * 1000) / 1000 }

export function summarize(perSeed, target) {
  const vals = perSeed.map((r) => r.goodCases).sort((a, b) => a - b)
  const median = vals.length % 2 ? vals[(vals.length - 1) / 2] : (vals[vals.length / 2 - 1] + vals[vals.length / 2]) / 2
  return { medianGoodCases: median, observedTargetHits: perSeed.filter((r) => r.targetHit).length, observedRuns: perSeed.length, observedHitRate: perSeed.filter((r) => r.targetHit).length / perSeed.length, observedDownsideRange: { minimumGoodCases: vals[0], p10GoodCases: vals[Math.floor((vals.length - 1) * 0.1)] }, targetGoodCases: target, disclaimer: 'Observed seeded-run frequency; not a guarantee.' }
}

export const ENGINE = { name: 'AirsupHQ/factory-skill runtime/des.js', commit: '9fde7554e6a30e77ea1008dec08f2ba8d8d37f27', sha256: '69deca5ece6e07228f632271ef307dd027ec795e4ad47a816d861491710f5779', snapshotIntervalSeconds: 30 }

// Shared by src/server.js (API results), the fixture builder and the in-browser worker,
// so a saved run, an API run and a browser run have the same schema.
export function buildResult(input, perSeed, { runId, createdAtUtc, completedAtUtc, inputSource = 'api-immutable-snapshot' }) {
  return { schemaVersion: '1.0.0', twinId: TWIN_ID, modelVersion: MODEL_VERSION, fixtureVersion: input.fixture ? FIXTURE_VERSION : null, runId, scenarioId: input.scenarioId, createdAtUtc, completedAtUtc, simulatedHorizon: { value: input.horizonHours, unit: 'hours' }, aggregationWindow: { value: input.horizonHours, unit: 'hours' }, inputSource, seeds: input.seeds, units: { goodCases: 'cases', stateDuration: 'seconds', cycleTime: 'seconds/case-equivalent' }, summary: summarize(perSeed, input.targetGoodCases), perSeed }
}

export function resultsCsv(result) {
  const h = 'schema_version,run_id,scenario_id,seed,good_cases,target_gap,end_wip_cases,scrap_cases,likely_bottleneck\n'
  const rows = result.perSeed.map((x) => [result.schemaVersion, result.runId, result.scenarioId, x.seed, x.goodCases, x.targetGap, x.endWipCases, x.scrapCases, x.likelyBottleneck].join(',')).join('\n')
  return h + rows + '\n'
}
