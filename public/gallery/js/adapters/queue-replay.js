// Replay adapter for the B/C queue models: rebuilds the state at time t by applying the
// model's own events in order (exact event times, no sampling, no interpolation).
const dataBase = new URL('../../data/', import.meta.url)

export async function loadQueueComparison(kind) {
  const r = await fetch(new URL(`${kind}.json`, dataBase))
  if (!r.ok) throw new Error(`${kind} replay: HTTP ${r.status}`)
  return r.json()
}

export function warehouseState(events, t, benches) {
  const s = { t, waitingPick: 0, picking: new Map(), packQueue: [], benches: Array(benches).fill(null), staged: 0, dispatched: 0, late: 0, arrived: 0, truckGone: false }
  for (const e of events) {
    if (e.t > t) break
    switch (e.type) {
      case 'arrive': s.arrived++; s.waitingPick++; break
      case 'pick-start': s.waitingPick--; s.picking.set(e.picker, { order: e.order, aisle: e.aisle }); break
      case 'pack-queued': s.picking.delete(e.picker); s.packQueue.push(e.order); break
      case 'pack-start': s.packQueue.splice(s.packQueue.indexOf(e.order), 1); s.benches[e.bench] = e.order; break
      case 'packed': s.benches[e.bench] = null; if (e.lane === 'late') s.late++; else s.staged++; break
      case 'dispatch': s.dispatched = e.quantity; s.staged = 0; s.truckGone = true; break
    }
  }
  return s
}

export function automotiveState(events, t, bays) {
  const s = { t, cell: 'busy', transfer: 0, bays: Array(bays).fill(null), outbound: 0, cleared: 0, failed: 0, assembled: 0, collected: 0 }
  for (const e of events) {
    if (e.t > t) break
    switch (e.type) {
      case 'assembly-start': s.cell = 'busy'; break
      case 'assembly-done': s.assembled++; break
      case 'cell-blocked': s.cell = 'blocked'; break
      case 'transfer-in': s.transfer++; break
      case 'test-start': s.transfer--; s.bays[e.bay] = e.unit; break
      case 'test-pass': s.bays[e.bay] = null; s.outbound++; s.cleared++; break
      case 'test-fail': s.bays[e.bay] = null; s.failed++; break
      case 'outbound-collect': s.collected += s.outbound; s.outbound = 0; break
    }
  }
  return s
}

// Step series for the timeline chart, straight from events.
export function warehouseSeries(events) {
  const q = [[0, 0]], done = [[0, 0]]
  let n = 0, staged = 0
  for (const e of events) {
    if (e.type === 'pack-queued') q.push([e.t, ++n])
    if (e.type === 'pack-start') q.push([e.t, --n])
    if (e.type === 'packed' && e.lane === 'cutoff') done.push([e.t, ++staged])
  }
  return { packQueue: q, packedBeforeCutoff: done }
}
export function automotiveSeries(events) {
  const w = [[0, 0]], c = [[0, 0]]
  let n = 0, cleared = 0
  for (const e of events) {
    if (e.type === 'transfer-in') w.push([e.t, ++n])
    if (e.type === 'test-start') w.push([e.t, --n])
    if (e.type === 'test-pass') c.push([e.t, ++cleared])
  }
  return { waiting: w, cleared: c }
}
