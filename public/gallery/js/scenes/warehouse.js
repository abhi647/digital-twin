// B. Fulfilment warehouse (scenario replay). Selective pallet racking with ground-level
// carton-flow pick faces, marked aisles, manual pick carts, a tote packing queue, pack
// benches and dispatch staging. Model state reaches the scene only through applyFrame().
import { Kit, Instancer, stationGroup, sharedGeometry, mat4, rackRun, rollerConveyor, controlCabinet, floorLine, floorRect, hatch, hall, roof, column } from '../core/parts.js'
import { insideRoof } from '../core/roof-visibility.js'
import { STATE_COLORS } from '../core/materials.js'
import { CAMERAS as ALL } from './cameras.js'

const T = globalThis.THREE
const CAMERAS = ALL.warehouse
const H = { x0: -26, x1: 26, z0: -16, z1: 14 }
const RACK_Z0 = -14.4, BAY = 2.8, BAYS = 6
// aisle centre lines (x) and rack row centres, derived once from the plan
const AISLES = [], RACKS = []
{ let x = -25.6; RACKS.push(x + 0.55); x += 1.1; for (let i = 0; i < 6; i++) { AISLES.push(x + 1.5); x += 3.0; RACKS.push(x + 0.55); x += 1.1; if (i < 5) { RACKS.push(x + 0.6); x += 1.2 } } }
const BENCH_Z = [-10.6, -7.6, -4.6, -1.6], BENCH_X = 13.2
const QUEUE_LANES = [8.6, 9.5, 10.4], QUEUE_Z0 = -12.6, QUEUE_PITCH = 0.66, PER_LANE = 20
const DOLLY = { x0: 8.4, z0: 2.6, cols: 4, rows: 4, dx: 0.8, dz: 0.75, high: 5 }
const CAGE_LANES = [{ x: 18.6, z0: -12.6 }, { x: 20.2, z0: -12.6 }], CAGE_PITCH = 0.95, CAGES_PER_LANE = 15, PARCELS_PER_CAGE = 20
const LATE = { x: 22.6, z0: -0.6 }
export const LAYOUT = { units: 'metres', hall: H, aisles: AISLES, racks: RACKS, benches: BENCH_Z.map((z) => ({ x: BENCH_X, z })), queue: { lanes: QUEUE_LANES, perLane: PER_LANE }, staging: CAGE_LANES }

function cartGeometry(M) {
  // Two-shelf manual picking trolley, 1.0 x 0.6 m, push handle, four castors, two totes.
  const k = new Kit(M)
  k.box('steelZinc', 1.0, 0.03, 0.6, 0, 0.18, 0); k.box('steelZinc', 1.0, 0.03, 0.6, 0, 0.62, 0)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.box('steelZinc', 0.03, 0.85, 0.03, sx * 0.48, 0.12, sz * 0.28); k.cyl('tyre', 0.06, 0.04, sx * 0.44, 0.06, sz * 0.26, 12, 'z') }
  k.box('plasticBlue', 0.03, 0.45, 0.55, -0.5, 0.75, 0); k.cyl('plasticBlack', 0.018, 0.55, -0.52, 1.16, 0, 10, 'z')
  k.box('toteBlue', 0.6, 0.3, 0.4, 0.15, 0.65, 0); k.box('toteGrey', 0.6, 0.3, 0.4, 0.15, 0.21, 0)
  return k.build('cart')
}

function packBench(k, z, M) {
  k.push(BENCH_X, 0, z)
  k.box('paintGrey', 0.85, 0.04, 2.0, 0, 0.88, 0) // worktop
  for (const sz of [-1, 1]) { k.box('paintBlue', 0.06, 0.88, 0.06, -0.38, 0, sz * 0.95); k.box('paintBlue', 0.06, 0.88, 0.06, 0.38, 0, sz * 0.95) }
  k.box('paintBlue', 0.8, 0.03, 1.9, 0, 0.25, 0) // lower shelf with flat cartons
  for (let i = 0; i < 6; i++) k.box('cardboardPlain', 0.6, 0.012, 0.8, -0.05, 0.28 + i * 0.015, -0.4)
  k.box('cardboardPlain', 0.6, 0.12, 0.8, -0.05, 0.28, 0.45)
  k.box('paintBlue', 0.06, 1.2, 0.06, -0.38, 0.9, -0.95); k.box('paintBlue', 0.06, 1.2, 0.06, -0.38, 0.9, 0.95); k.box('paintBlue', 0.3, 0.04, 1.96, -0.25, 1.5, 0) // upright + shelf
  k.box('cardboardPlain', 0.25, 0.3, 0.4, -0.25, 1.54, -0.6); k.box('cardboardPlain', 0.25, 0.22, 0.35, -0.25, 1.54, 0.1)
  k.box('aluminium', 0.3, 0.03, 1.2, -0.25, 2.06, 0); k.box('lampPanel', 0.28, 0.01, 1.1, -0.25, 2.05, 0) // task light
  k.box('plasticBlack', 0.05, 0.32, 0.5, -0.2, 1.0, 0.55); k.box('screen', 0.005, 0.28, 0.46, -0.17, 1.02, 0.55) // monitor
  k.box('paintWhite', 0.22, 0.18, 0.25, -0.2, 0.92, -0.75) // label printer
  k.cyl('paintWhite', 0.15, 0.6, -0.3, 1.15, 0.0, 16, 'z') // void-fill roll
  k.box('rubber', 0.8, 0.015, 1.2, 0.85, 0, 0) // anti-fatigue mat
  k.contact(1.0, 2.1, 0, 0)
  k.pop()
}

function rollCage(k, x, z) {
  // Steel roll cage 0.8 x 0.7 x 1.7 m on castors (geometry; parcels are instanced)
  k.push(x, 0, z)
  k.box('steelZinc', 0.8, 0.05, 0.7, 0, 0.12, 0)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.box('steelZinc', 0.03, 1.6, 0.03, sx * 0.38, 0.12, sz * 0.33); k.cyl('tyre', 0.05, 0.04, sx * 0.32, 0.05, sz * 0.28, 10, 'z') }
  k.add('wireMesh', new T.PlaneGeometry(0.76, 1.5), 0, 0.92, -0.34); k.add('wireMesh', new T.PlaneGeometry(0.66, 1.5), -0.39, 0.92, 0, 0, Math.PI / 2, 0); k.add('wireMesh', new T.PlaneGeometry(0.66, 1.5), 0.39, 0.92, 0, 0, Math.PI / 2, 0)
  k.pop()
}

function trailer(k) {
  // 13.6 m box trailer at the outside of dock door 1 (right wall), nose pointing away.
  k.push(H.x1 + 7.6, 0, -6)
  k.box('paintWhite', 13.6, 2.7, 2.55, 0, 1.25, 0); k.box('paintGraphite', 13.6, 0.25, 2.4, 0, 1.0, 0)
  for (const x of [3.6, 4.9, 6.2]) for (const s of [-1, 1]) k.cyl('tyre', 0.5, 0.3, x, 0.5, s * 0.95, 20, 'z')
  k.box('paintGraphite', 0.2, 1.0, 0.2, -4, 0, 0.9); k.box('paintGraphite', 0.2, 1.0, 0.2, -4, 0, -0.9)
  k.pop()
}

export function build(viewer) {
  const { M, scene } = viewer, G = sharedGeometry()
  const root = new T.Group(); root.name = 'warehouse'
  const k = new Kit(M), inst = new Instancer()
  hall(k, { ...H, doors: [{ x: -20, w: 3.5, h: 4 }], rightDoors: [{ z: -6, w: 3.2, h: 4.2 }, { z: -1.5, w: 3.2, h: 4.2 }, { z: 3, w: 3.2, h: 4.2 }] })
  const kRoof = new Kit(M); roof(kRoof, H)
  for (const x of [-12, 0, 12]) column(k, x, 8.0, 9)
  // racking rows (long axis along z), ground level = carton-flow pick faces
  RACKS.forEach((x, i) => { k.push(x, 0, RACK_Z0, -Math.PI / 2); rackRun(k, inst, M, { x0: 0, bays: BAYS, z: 0, depth: 1.1, bayW: BAY, pickFace: true, seed: 7 + i }); k.pop() })
  AISLES.forEach((x) => { floorLine(k, x - 1.45, RACK_Z0, x - 1.45, RACK_Z0 + BAYS * BAY); floorLine(k, x + 1.45, RACK_Z0, x + 1.45, RACK_Z0 + BAYS * BAY) })
  // cross aisle and pedestrian route to the pack area
  floorLine(k, -25.6, 3.6, 7.2, 3.6); floorLine(k, -25.6, 7.0, 25.6, 7.0)
  for (let x = -24; x < 6; x += 1.0) floorLine(k, x, 5.0, x + 0.5, 5.0, 'markWhite', 0.25)
  floorLine(k, -25.6, 9.0, 25.6, 9.0, 'markGreen', 0.12); floorLine(k, -25.6, 10.4, 25.6, 10.4, 'markGreen', 0.12)
  // cart park (12 positions)
  floorRect(k, 6.75 - 0.4, -13.4, 6.75 + 0.4, -4.4, 'markWhite', 0.05)
  // pack queue: three gravity roller lanes + tote dolly overflow
  for (const x of QUEUE_LANES) { k.push(x, 0, QUEUE_Z0 - 0.4, -Math.PI / 2); rollerConveyor(k, inst, M, { x0: 0, x1: PER_LANE * QUEUE_PITCH + 0.4, z: 0, y: 0.75, width: 0.5, pitch: 0.11 }); k.pop() }
  floorRect(k, 8.0, QUEUE_Z0 - 0.7, 10.9, QUEUE_Z0 + PER_LANE * QUEUE_PITCH + 0.3, 'markYellow', 0.06)
  floorRect(k, DOLLY.x0 - 0.5, DOLLY.z0 - 0.5, DOLLY.x0 + DOLLY.cols * DOLLY.dx - 0.3, DOLLY.z0 + DOLLY.rows * DOLLY.dz - 0.2, 'markYellow', 0.06)
  hatch(k, DOLLY.x0 - 0.5, DOLLY.z0 - 0.5 - 0.6, DOLLY.x0 + DOLLY.cols * DOLLY.dx - 0.3, DOLLY.z0 - 0.5)
  // benches 1-3 fixed; bench 4 only in the four-bench scenario
  const benchGroups = BENCH_Z.map((z, i) => stationGroup(M, `pack-bench-${i + 1}`, { x: BENCH_X, z }, (kk) => packBench(kk, z, M)))
  const kNo4 = new Kit(M); floorRect(kNo4, BENCH_X - 0.5, BENCH_Z[3] - 1.05, BENCH_X + 0.5, BENCH_Z[3] + 1.05, 'markWhite', 0.04); hatch(kNo4, BENCH_X - 0.45, BENCH_Z[3] - 1.0, BENCH_X + 0.45, BENCH_Z[3] - 0.1, 'markWhite', 0.35)
  controlCabinet(k, 15.2, -14.3, 0, { w: 1.2, h: 1.8 })
  // dispatch staging lanes and late lane, dock levellers
  CAGE_LANES.forEach((l) => floorRect(k, l.x - 0.55, l.z0 - 0.6, l.x + 0.55, l.z0 + CAGES_PER_LANE * CAGE_PITCH - 0.3, 'markWhite', 0.06))
  floorRect(k, LATE.x - 0.55, LATE.z0 - 0.6, LATE.x + 0.55, LATE.z0 + 6 * CAGE_PITCH - 0.3, 'markRedWhite', 0.06)
  for (const z of [-6, -1.5, 3]) { k.box('steelZinc', 2.0, 0.08, 2.6, H.x1 - 1.0, 0, z); k.box('markYellow', 0.1, 0.004, 2.6, H.x1 - 2.05, 0.001, z) }
  root.add(k.build('hall-racks-pack')); inst.build(root)
  const roofGroup = kRoof.build('roof'); root.add(roofGroup)
  const fixed = new T.Group(); fixed.name = 'benches-1-3'; fixed.add(...benchGroups.slice(0, 3)); const bench4 = benchGroups[3]; const noBench4 = kNo4.build('bench-4-reserved')
  root.add(fixed, bench4, noBench4)

  /* ---------------------------------------------------- model-bound objects */
  const dyn = new T.Group(); dyn.name = 'model-bound'; root.add(dyn)
  const cartProto = cartGeometry(M)
  const carts = Array.from({ length: 12 }, (_, i) => { const c = cartProto.clone(); c.userData.pickerId = i; dyn.add(c); return c })
  const parkPos = (i) => [6.75, -13.0 + i * 0.75, Math.PI / 2]
  // totes in the packing queue: lanes first (FIFO from the bench end), then dolly stacks
  const toteGeo = new T.BoxGeometry(0.6, 0.3, 0.4).translate(0, 0.15, 0)
  const laneSlots = QUEUE_LANES.length * PER_LANE, dollySlots = DOLLY.cols * DOLLY.rows * DOLLY.high
  const totes = new T.InstancedMesh(toteGeo, M.toteBlue, laneSlots + dollySlots)
  for (let i = 0; i < laneSlots; i++) { const lane = i % QUEUE_LANES.length, pos = Math.floor(i / QUEUE_LANES.length); totes.setMatrixAt(i, mat4(QUEUE_LANES[lane], 0.75, QUEUE_Z0 + 0.2 + pos * QUEUE_PITCH, Math.PI / 2)) }
  for (let j = 0; j < dollySlots; j++) { const st = Math.floor(j / DOLLY.high), lvl = j % DOLLY.high; totes.setMatrixAt(laneSlots + j, mat4(DOLLY.x0 + (st % DOLLY.cols) * DOLLY.dx, 0.12 + lvl * 0.31, DOLLY.z0 + Math.floor(st / DOLLY.cols) * DOLLY.dz, 0)) }
  totes.count = 0; totes.castShadow = true; totes.frustumCulled = false; totes.userData.queue = 'pack-queue'; dyn.add(totes)
  const dollyBases = new T.InstancedMesh(new T.BoxGeometry(0.62, 0.1, 0.42).translate(0, 0.05, 0), M.plasticBlack, DOLLY.cols * DOLLY.rows)
  for (let s = 0; s < DOLLY.cols * DOLLY.rows; s++) dollyBases.setMatrixAt(s, mat4(DOLLY.x0 + (s % DOLLY.cols) * DOLLY.dx, 0, DOLLY.z0 + Math.floor(s / DOLLY.cols) * DOLLY.dz))
  dollyBases.count = 0; dollyBases.frustumCulled = false; dyn.add(dollyBases)
  // order on each bench: tote + open carton while the model says the bench is busy
  const benchWork = BENCH_Z.map((z) => { const g = new T.Group(); const t = new T.Mesh(toteGeo, M.toteBlue); t.position.set(BENCH_X - 0.05, 0.9, z - 0.55); const c = new T.Mesh(new T.BoxGeometry(0.45, 0.25, 0.35).translate(0, 0.125, 0), M.cardboardPlain); c.position.set(BENCH_X + 0.05, 0.9, z + 0.2); g.add(t, c); g.traverse((o) => { o.castShadow = true }); g.visible = false; dyn.add(g); return g })
  // roll cages with parcels in staging (20 parcels per cage) and the late lane
  const cageSlots = []
  CAGE_LANES.forEach((l) => { for (let i = 0; i < CAGES_PER_LANE; i++) cageSlots.push([l.x, l.z0 + i * CAGE_PITCH]) })
  const lateSlots = Array.from({ length: 6 }, (_, i) => [LATE.x, LATE.z0 + i * CAGE_PITCH])
  const cageGeo = (() => { const kk = new Kit(M); rollCage(kk, 0, 0); return kk.build('cage') })()
  const cages = [...cageSlots, ...lateSlots].map(([x, z]) => { const c = cageGeo.clone(); c.position.set(x, 0, z); c.visible = false; dyn.add(c); return c })
  const parcelGeo = new T.BoxGeometry(0.36, 0.28, 0.3).translate(0, 0.14, 0)
  const parcelMax = cages.length * PARCELS_PER_CAGE
  const parcels = new T.InstancedMesh(parcelGeo, M.cardboardPlain, parcelMax)
  const parcelSlot = (cage, j) => { const [x, z] = [...cageSlots, ...lateSlots][cage]; return mat4(x - 0.19 + (j % 2) * 0.38, 0.17 + Math.floor(j / 4) * 0.29, z - 0.16 + (Math.floor(j / 2) % 2) * 0.32) }
  parcels.count = 0; parcels.castShadow = true; parcels.frustumCulled = false; dyn.add(parcels)
  const trailerKit = new Kit(M); trailer(trailerKit); const trailerG = trailerKit.build('trailer'); dyn.add(trailerG)

  /* ---------------------------------------------------------- overlays */
  const overlay = new T.Group(); root.add(overlay)
  const benchFp = BENCH_Z.map((z) => { const m = new T.Mesh(new T.PlaneGeometry(1.6, 2.4), new T.MeshBasicMaterial({ color: 0x888888, transparent: true, opacity: 0.3, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(BENCH_X + 0.3, 0.012, z); overlay.add(m); return m })
  const flowMat = new T.MeshBasicMaterial({ color: 0x1f5f8b, transparent: true, opacity: 0.8, depthWrite: false })
  const flowG = new T.Group(); overlay.add(flowG)
  const arrow = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(z1 - z0, x1 - x0); const n = Math.max(2, Math.floor(L / 1.2)); for (let i = 0; i < n; i++) { const s = new T.Shape(); s.moveTo(0, -0.3); s.lineTo(0.3, 0); s.lineTo(0, 0.3); s.lineTo(-0.12, 0.3); s.lineTo(0.18, 0); s.lineTo(-0.12, -0.3); const m = new T.Mesh(new T.ShapeGeometry(s), flowMat); m.rotation.set(-Math.PI / 2, 0, -a); m.position.set(x0 + ((i + 0.5) / n) * (x1 - x0), 0.02, z0 + ((i + 0.5) / n) * (z1 - z0)); flowG.add(m) } }
  arrow(-20, 5.6, 6.0, 5.6); arrow(7.4, 4.0, 7.4, -12.0); arrow(11.2, -12, 11.2, 0); arrow(14.6, -6, 17.6, -6)
  const bnRing = new T.Group(); overlay.add(bnRing)
  const bnMat = new T.MeshBasicMaterial({ color: 0xd2493a, transparent: true, opacity: 0.9, depthWrite: false })
  const dashRect = (g, x0, z0, x1, z1) => { const seg = (ax, az, bx, bz) => { const L = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.round(L / 0.6)); for (let i = 0; i < n; i += 2) { const m = new T.Mesh(new T.PlaneGeometry(L / n, 0.12), bnMat); m.rotation.set(-Math.PI / 2, 0, -Math.atan2(bz - az, bx - ax)); m.position.set(ax + ((i + 0.5) / n) * (bx - ax), 0.016, az + ((i + 0.5) / n) * (bz - az)); g.add(m) } }; seg(x0, z0, x1, z0); seg(x1, z0, x1, z1); seg(x1, z1, x0, z1); seg(x0, z1, x0, z0) }

  scene.add(root)
  viewer.fitShadow(new T.Box3().setFromCenterAndSize(new T.Vector3(0, 0, -1), new T.Vector3(54, 8, 32)))
  viewer.beforeRender = (cam) => { roofGroup.visible = insideRoof(cam, H) }

  let benches = 3, overlays = { state: false, flow: false, bottleneck: false }, last = null, lastData = null, scenarioId = null
  function setScenario(id, nBenches) { scenarioId = id; benches = nBenches; bench4.visible = benches >= 4; noBench4.visible = benches < 4; benchFp[3].visible = overlays.state && benches >= 4; if (last) applyFrame(last, lastData); viewer.invalidate() }

  function applyFrame(st, data) {
    last = st; lastData = data
    // carts: those picking stand at their order's aisle (display slot along the aisle), others parked
    const busy = new Map(st.picking)
    carts.forEach((c, i) => {
      const p = busy.get(i)
      if (p) { const slot = (p.order * 7) % (BAYS * 2), side = slot % 2 ? 1 : -1; c.position.set(AISLES[p.aisle] + side * 0.75, 0, RACK_Z0 + 0.9 + Math.floor(slot / 2) * BAY); c.rotation.y = Math.PI / 2 }
      else { const [x, z, r] = parkPos(i); c.position.set(x, 0, z); c.rotation.y = r }
    })
    const q = st.packQueue.length
    totes.count = Math.min(laneSlots + dollySlots, q)
    dollyBases.count = q > laneSlots ? Math.min(DOLLY.cols * DOLLY.rows, Math.ceil((q - laneSlots) / DOLLY.high)) : 0
    benchWork.forEach((g, i) => { g.visible = i < benches && st.benches[i] != null })
    // staged parcels before the cutoff; after it the trailer has left with them
    const staged = st.truckGone ? 0 : st.staged, late = st.late
    const sCages = Math.min(cageSlots.length, Math.ceil(staged / PARCELS_PER_CAGE)), lCages = Math.min(lateSlots.length, Math.ceil(late / PARCELS_PER_CAGE))
    cages.forEach((c, i) => { c.visible = i < cageSlots.length ? i < sCages : i - cageSlots.length < lCages })
    let n = 0
    for (let j = 0; j < Math.min(staged, cageSlots.length * PARCELS_PER_CAGE); j++) parcels.setMatrixAt(n++, parcelSlot(Math.floor(j / PARCELS_PER_CAGE), j % PARCELS_PER_CAGE))
    for (let j = 0; j < Math.min(late, lateSlots.length * PARCELS_PER_CAGE); j++) parcels.setMatrixAt(n++, parcelSlot(cageSlots.length + Math.floor(j / PARCELS_PER_CAGE), j % PARCELS_PER_CAGE))
    parcels.count = n; parcels.instanceMatrix.needsUpdate = true
    trailerG.visible = !st.truckGone
    benchFp.forEach((m, i) => { m.visible = overlays.state && i < benches; m.material.color.set(STATE_COLORS[st.benches[i] != null ? 'busy' : 'idle']) })
    labels(st, data)
    viewer.invalidate()
  }

  function labels(st, data) {
    const L = viewer
    if (overlays.state) {
      st.benches.forEach((o, i) => L.addLabel(`bench${i}`, `<b>Bench ${i + 1}</b> <span class="dot ${o != null ? 'busy' : 'idle'}"></span>${o != null ? `packing #${o}` : 'idle'}`, [BENCH_X + 0.3, 2.4, BENCH_Z[i]], 'state'))
      for (let i = st.benches.length; i < 4; i++) L.removeLabel(`bench${i}`)
      L.addLabel('carts', `<b>Pick carts</b> ${st.picking.size} picking · ${12 - st.picking.size} parked`, [6.75, 1.6, -9], 'state')
    } else { for (let i = 0; i < 4; i++) L.removeLabel(`bench${i}`); L.removeLabel('carts') }
    if (overlays.flow) {
      L.addLabel('queue', `<b>Packing queue</b> ${st.packQueue.length} orders`, [9.5, 1.5, -3], 'flow')
      L.addLabel('staging', st.truckGone ? `<b>Dispatched at cutoff</b> ${st.dispatched} orders` : `<b>Staged for cutoff</b> ${st.staged} orders`, [19.4, 2.2, -5], 'flow')
      L.addLabel('late', `<b>Missed cutoff</b> ${st.late} orders`, [LATE.x, 2.2, LATE.z0 + 2.5], `flow ${st.late ? 'blocked' : 'starved'}`)
    } else { ['queue', 'staging', 'late'].forEach((id) => L.removeLabel(id)) }
    const m = data?.scenarios?.[scenarioId]?.replay?.metrics
    if (overlays.bottleneck && m) {
      bnRing.clear()
      if (m.bottleneck === 'pack-benches') dashRect(bnRing, BENCH_X - 0.8, BENCH_Z[0] - 1.4, BENCH_X + 1.4, BENCH_Z[benches - 1] + 1.4)
      else dashRect(bnRing, AISLES[0] - 2, RACK_Z0 - 0.5, AISLES.at(-1) + 2, RACK_Z0 + BAYS * BAY + 0.5)
      L.addLabel('bottleneck', `Model bottleneck (whole run): <b>${m.bottleneck === 'pack-benches' ? `pack benches, ${Math.round(m.benchUtilisationToCutoff * 100)}% busy` : 'pickers'}</b>`, [BENCH_X + 0.3, 3.2, BENCH_Z[0]], 'bottleneck')
    } else { bnRing.clear(); L.removeLabel('bottleneck') }
  }

  function setOverlays(o) { overlays = { ...overlays, ...o }; flowG.visible = overlays.flow; bnRing.visible = overlays.bottleneck; benchFp.forEach((m, i) => { m.visible = overlays.state && i < benches }); if (last) applyFrame(last, lastData); else viewer.invalidate() }
  setOverlays({})
  return { root, cameras: CAMERAS, layout: LAYOUT, setScenario, applyFrame, setOverlays, setBottleneck() {} }
}
