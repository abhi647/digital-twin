// Seven Billion Analytics small seeded queue models for the two scenario replays
// (B: fulfilment warehouse packing, C: automotive end-of-line test).
//
// These are NOT Airsup Factory Skill output. They are deliberately small,
// event-driven FIFO multi-server models written for this gallery, used because
// both replays need random order/unit arrivals, which the Airsup engine does
// not model (it releases at capacity or at takt).
//
// Comparison rule: every order/unit's attributes (arrival, aisle, pick, pack and
// test times, test result) are drawn from the seed alone, before any scenario
// is simulated (common random numbers). Scenarios differ only in resource count.
// All data are synthetic.

export const QUEUE_MODEL_VERSION = '1.0.0-sba-queue'
export const DEFAULT_SEEDS = Array.from({ length: 30 }, (_, i) => i + 101)
export const REPLAY_SEED = 101

export function mulberry32(seed) {
  let a = seed >>> 0
  return function () {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function normal(r) { let u = 0, v = 0; while (u === 0) u = r(); while (v === 0) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) }
export function lognormal(r, mean, cv) { const s2 = Math.log(1 + cv * cv); return Math.exp(Math.log(mean) - s2 / 2 + Math.sqrt(s2) * normal(r)) }
const expo = (r, mean) => -Math.log(1 - r()) * mean
const r1 = (v) => Math.round(v * 10) / 10

// Minimal event list: (time, sequence) ordered; sizes here are a few thousand.
class Agenda {
  constructor() { this.a = []; this.seq = 0 }
  push(t, fn) { const e = { t, s: this.seq++, fn }; let lo = 0, hi = this.a.length; while (lo < hi) { const m = (lo + hi) >> 1; const x = this.a[m]; if (x.t < t || (x.t === t && x.s < e.s)) lo = m + 1; else hi = m } this.a.splice(lo, 0, e) }
  pop() { return this.a.shift() }
  get size() { return this.a.length }
}

function quantile(sorted, q) { if (!sorted.length) return null; return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * q))] }
function median(v) { const s = [...v].sort((a, b) => a - b); const m = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; return Math.round(m * 100) / 100 }

/* ------------------------------------------------------------------ B */

export const WAREHOUSE = {
  id: 'fulfilment-warehouse',
  title: 'Fulfilment warehouse packing',
  clockStart: '12:00',
  assumptions: {
    orderArrivalsPerHour: 88, // Poisson, synthetic afternoon wave
    releaseWindowSeconds: 4 * 3600, // orders arrive 12:00-16:00
    pickers: 12, // manual pick carts, identical in both scenarios
    pickMeanSeconds: 360, pickCv: 0.35, // single-order pick, cart at one pick face
    aisles: 6,
    packMeanSeconds: 156, packCv: 0.4, // per order at a pack bench
    cutoffSeconds: 4.5 * 3600, // carrier cutoff 16:30
    endSeconds: 5.5 * 3600, // replay ends 17:30
  },
  scenarios: { 'three-benches': { benches: 3, label: '3 pack benches' }, 'four-benches': { benches: 4, label: '4 pack benches' } },
}

export function warehouseOrders(seed, a = WAREHOUSE.assumptions) {
  const r = mulberry32(seed)
  const orders = []
  let t = 0
  const mean = 3600 / a.orderArrivalsPerHour
  for (;;) {
    t += expo(r, mean)
    if (t > a.releaseWindowSeconds) break
    orders.push({ id: orders.length + 1, arrival: r1(t), aisle: Math.floor(r() * a.aisles), pick: r1(lognormal(r, a.pickMeanSeconds, a.pickCv)), pack: r1(lognormal(r, a.packMeanSeconds, a.packCv)) })
  }
  return orders
}

export function simulateWarehouse(orders, benches, a = WAREHOUSE.assumptions) {
  const ag = new Agenda(), events = []
  const freePickers = Array.from({ length: a.pickers }, (_, i) => i)
  const freeBenches = Array.from({ length: benches }, (_, i) => i)
  const pickQ = [], packQ = []
  const rec = new Map(orders.map((o) => [o.id, { id: o.id }]))
  let truckGone = false, dispatched = 0
  const log = (t, type, o, extra = {}) => events.push({ t: r1(t), type, order: o?.id ?? null, ...extra })
  const tryPick = (t) => { while (pickQ.length && freePickers.length) { const o = pickQ.shift(), p = freePickers.shift(); rec.get(o.id).pickStart = t; log(t, 'pick-start', o, { picker: p, aisle: o.aisle }); ag.push(t + o.pick, (tt) => { freePickers.push(p); freePickers.sort((x, y) => x - y); rec.get(o.id).packQueued = tt; log(tt, 'pack-queued', o, { picker: p }); packQ.push(o); tryPack(tt); tryPick(tt) }) } }
  const tryPack = (t) => { while (packQ.length && freeBenches.length) { const o = packQ.shift(), b = freeBenches.shift(); rec.get(o.id).packStart = t; log(t, 'pack-start', o, { bench: b }); ag.push(t + o.pack, (tt) => { freeBenches.push(b); freeBenches.sort((x, y) => x - y); const x = rec.get(o.id); x.packed = tt; x.onTime = !truckGone; log(tt, 'packed', o, { bench: b, lane: truckGone ? 'late' : 'cutoff' }); tryPack(tt) }) } }
  for (const o of orders) ag.push(o.arrival, (t) => { rec.get(o.id).arrival = t; log(t, 'arrive', o); pickQ.push(o); tryPick(t) })
  ag.push(a.cutoffSeconds, (t) => { truckGone = true; dispatched = [...rec.values()].filter((x) => x.packed != null && x.packed <= t).length; log(t, 'dispatch', null, { quantity: dispatched }) })
  while (ag.size) { const e = ag.pop(); if (e.t > a.endSeconds) break; e.fn(e.t) }
  const rs = [...rec.values()]
  const waits = rs.filter((x) => x.packStart != null).map((x) => x.packStart - x.packQueued).sort((x, y) => x - y)
  let maxQ = 0, q = 0
  for (const e of events) { if (e.type === 'pack-queued') q++; if (e.type === 'pack-start') q--; maxQ = Math.max(maxQ, q) }
  const benchBusy = rs.filter((x) => x.packStart != null).reduce((s, x) => s + Math.min(x.packed ?? a.endSeconds, a.cutoffSeconds) - Math.min(x.packStart, a.cutoffSeconds), 0)
  const pickBusy = rs.filter((x) => x.pickStart != null).reduce((s, x) => s + Math.min(x.packQueued ?? a.endSeconds, a.cutoffSeconds) - Math.min(x.pickStart, a.cutoffSeconds), 0)
  const util = { pickers: pickBusy / (a.pickers * a.cutoffSeconds), benches: benchBusy / (benches * a.cutoffSeconds) }
  return {
    events,
    metrics: {
      ordersArrived: orders.length,
      ordersDispatchedByCutoff: dispatched,
      ordersMissedCutoff: orders.length - dispatched,
      meanPackingWaitMinutes: r1(waits.reduce((s, v) => s + v, 0) / Math.max(1, waits.length) / 60),
      p90PackingWaitMinutes: r1((quantile(waits, 0.9) ?? 0) / 60),
      maxPackingQueueOrders: maxQ,
      benchUtilisationToCutoff: Math.round(util.benches * 1000) / 1000,
      pickerUtilisationToCutoff: Math.round(util.pickers * 1000) / 1000,
      bottleneck: util.benches >= util.pickers ? 'pack-benches' : 'pickers',
    },
  }
}

/* ------------------------------------------------------------------ C */

export const AUTOMOTIVE = {
  id: 'automotive-eol',
  title: 'Automotive components end-of-line test',
  clockStart: '06:00',
  assumptions: {
    shiftSeconds: 8 * 3600,
    assemblyMeanSeconds: 78, assemblyCv: 0.12, // guarded assembly cell output, per unit
    transferCapacityUnits: 8, // roller transfer pallets waiting for test
    testMeanSeconds: 130, testCv: 0.2, // end-of-line functional test per unit
    firstPassYield: 0.95, // failed units go to a repair hold and are not cleared
    outboundCollectEverySeconds: 1800, // tugger collects the outbound queue every 30 min
  },
  scenarios: { 'one-test-bay': { bays: 1, label: '1 test station' }, 'two-test-bays': { bays: 2, label: '2 test stations' } },
}

export function automotiveUnits(seed, a = AUTOMOTIVE.assumptions) {
  const r = mulberry32(seed ^ 0x5bd1e995)
  const n = Math.ceil((a.shiftSeconds / a.assemblyMeanSeconds) * 1.5)
  return Array.from({ length: n }, (_, i) => ({ id: i + 1, assembly: r1(lognormal(r, a.assemblyMeanSeconds, a.assemblyCv)), test: r1(lognormal(r, a.testMeanSeconds, a.testCv)), pass: r() < a.firstPassYield }))
}

export function simulateAutomotive(units, bays, a = AUTOMOTIVE.assumptions) {
  const ag = new Agenda(), events = []
  const transfer = [], freeBays = Array.from({ length: bays }, (_, i) => i)
  const rec = []
  let cellBusy = 0
  let next = 0, held = null, blockedSince = null, blockedTotal = 0, outbound = 0, cleared = 0, failed = 0
  const log = (t, type, u, extra = {}) => events.push({ t: r1(t), type, unit: u?.id ?? null, ...extra })
  const startAssembly = (t) => { if (next >= units.length) return; const u = units[next++]; cellBusy += Math.min(u.assembly, Math.max(0, a.shiftSeconds - t)); log(t, 'assembly-start', u); ag.push(t + u.assembly, (tt) => { const x = { id: u.id, done: tt }; rec.push(x); log(tt, 'assembly-done', u); if (transfer.length < a.transferCapacityUnits) { transfer.push({ u, x }); log(tt, 'transfer-in', u); tryTest(tt); startAssembly(tt) } else { held = { u, x }; blockedSince = tt; log(tt, 'cell-blocked', u) } }) }
  const tryTest = (t) => {
    while (transfer.length && freeBays.length) {
      const { u, x } = transfer.shift(), b = freeBays.shift(); x.testStart = t
      log(t, 'test-start', u, { bay: b })
      if (held) { transfer.push(held); log(t, 'transfer-in', held.u); blockedTotal += t - blockedSince; held = null; blockedSince = null; startAssembly(t) }
      ag.push(t + u.test, (tt) => { freeBays.push(b); freeBays.sort((p, q) => p - q); x.testEnd = tt; if (u.pass) { outbound++; cleared++; log(tt, 'test-pass', u, { bay: b }) } else { failed++; log(tt, 'test-fail', u, { bay: b }) } tryTest(tt) })
    }
  }
  startAssembly(0)
  for (let t = a.outboundCollectEverySeconds; t <= a.shiftSeconds; t += a.outboundCollectEverySeconds) ag.push(t, (tt) => { log(tt, 'outbound-collect', null, { quantity: outbound }); outbound = 0 })
  while (ag.size) { const e = ag.pop(); if (e.t > a.shiftSeconds) break; e.fn(e.t) }
  if (held) blockedTotal += a.shiftSeconds - blockedSince
  const waits = rec.filter((x) => x.testStart != null).map((x) => x.testStart - x.done).sort((p, q) => p - q)
  const testBusy = rec.filter((x) => x.testStart != null).reduce((s, x) => s + Math.min(x.testEnd ?? a.shiftSeconds, a.shiftSeconds) - x.testStart, 0)
  const util = { cell: cellBusy / a.shiftSeconds, test: testBusy / (bays * a.shiftSeconds) }
  return {
    events,
    metrics: {
      unitsAssembled: rec.length,
      unitsCleared: cleared,
      unitsFailedToRepair: failed,
      meanWaitForTestMinutes: r1(waits.reduce((s, v) => s + v, 0) / Math.max(1, waits.length) / 60),
      p90WaitForTestMinutes: r1((quantile(waits, 0.9) ?? 0) / 60),
      assemblyCellBlockedMinutes: r1(blockedTotal / 60),
      unitsWaitingAtShiftEnd: transfer.length + (held ? 1 : 0),
      assemblyCellBusyShare: Math.round(util.cell * 1000) / 1000,
      testBayUtilisation: Math.round(util.test * 1000) / 1000,
      bottleneck: util.test >= util.cell ? 'test-bays' : 'assembly-cell',
    },
  }
}

/* ------------------------------------------------------------- batches */

export function runComparison(kind, { seeds = DEFAULT_SEEDS, replaySeed = REPLAY_SEED } = {}) {
  const def = kind === 'warehouse' ? WAREHOUSE : AUTOMOTIVE
  const gen = kind === 'warehouse' ? warehouseOrders : automotiveUnits
  const sim = kind === 'warehouse' ? (items, s) => simulateWarehouse(items, s.benches) : (items, s) => simulateAutomotive(items, s.bays)
  const scenarios = {}
  for (const [id, s] of Object.entries(def.scenarios)) {
    const perSeed = seeds.map((seed) => ({ seed, ...sim(gen(seed), s).metrics }))
    const keys = Object.keys(perSeed[0]).filter((k) => k !== 'seed' && typeof perSeed[0][k] === 'number')
    const batch = Object.fromEntries(keys.map((k) => [k, { median: median(perSeed.map((x) => x[k])), min: Math.min(...perSeed.map((x) => x[k])), max: Math.max(...perSeed.map((x) => x[k])) }]))
    const bn = {}; for (const x of perSeed) bn[x.bottleneck] = (bn[x.bottleneck] || 0) + 1
    batch.bottleneck = bn
    const replay = sim(gen(replaySeed), s)
    scenarios[id] = { scenarioId: id, label: s.label, resources: s, batch, perSeed, replay: { seed: replaySeed, metrics: replay.metrics, events: replay.events } }
  }
  return { schemaVersion: '1.0.0', modelId: def.id, title: def.title, modelVersion: QUEUE_MODEL_VERSION, engine: 'Seven Billion Analytics seeded FIFO queue model (not Airsup)', synthetic: true, clockStart: def.clockStart, assumptions: def.assumptions, seeds, replaySeed, playback: 'exact-events', comparisonRule: 'Common random numbers: identical arrivals and service-time draws per seed; scenarios differ only in resource count.', scenarios }
}
