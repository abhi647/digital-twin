// C. Automotive components end-of-line (scenario replay): guarded assembly cell with a
// static robot, powered roller transfer on fixture pallets, end-of-line test bays and an
// outbound queue. Static equipment; model state reaches the scene only through applyFrame().
import { Kit, Instancer, stationGroup, sharedGeometry, mat4, rollerConveyor, guardRun, fenceRun, controlCabinet, hmiPendant, stackLight, setLamps, robotArm, floorLine, floorRect, hatch, hall, roof, column } from '../core/parts.js'
import { insideRoof } from '../core/roof-visibility.js'
import { lampSet, STATE_COLORS } from '../core/materials.js'
import { CAMERAS as ALL } from './cameras.js'

const T = globalThis.THREE
const CAMERAS = ALL.automotive
const H = { x0: -20, x1: 20, z0: -12, z1: 12 }
const CELL = { x: -13, z: 0, w: 7, d: 6 }
const TRANSFER = { x0: -9.4, x1: 1.6, z: 0, slots: 8, pitch: 1.25 }
const BAYS = [{ x: 5.2, z: -3.5 }, { x: 5.2, z: 3.5 }]
const OUT = { x0: 13.2, z0: -1.4, cols: 4, rows: 3, levels: 3 } // KLT dollies: 4 x 3 positions, 3 levels, 2 units/level
const HOLD = { x: 13.8, z: -7.2 }
export const LAYOUT = { units: 'metres', hall: H, cell: CELL, transfer: TRANSFER, bays: BAYS, outbound: OUT, repairHold: HOLD }

function unitGeometry() {
  // Synthetic brake-caliper module: cast housing + two pistons + bracket (~0.32 x 0.2 x 0.22 m)
  const parts = [new T.BoxGeometry(0.32, 0.16, 0.2).translate(0, 0.08, 0), new T.CylinderGeometry(0.045, 0.045, 0.06, 14).translate(-0.07, 0.19, 0), new T.CylinderGeometry(0.045, 0.045, 0.06, 14).translate(0.07, 0.19, 0), new T.BoxGeometry(0.08, 0.06, 0.26).translate(0, 0.03, 0)]
  return T.BufferGeometryUtils.mergeGeometries(parts.map((g) => g.toNonIndexed()))
}
const carrierGeometry = () => T.BufferGeometryUtils.mergeGeometries([new T.BoxGeometry(0.6, 0.04, 0.6).translate(0, 0.02, 0), new T.BoxGeometry(0.12, 0.08, 0.12).translate(-0.18, 0.08, 0), new T.BoxGeometry(0.12, 0.08, 0.12).translate(0.18, 0.08, 0)].map((g) => g.toNonIndexed()))

function assemblyCell(k, inst, M) {
  k.push(CELL.x, 0, CELL.z)
  const W = CELL.w / 2, D = CELL.d / 2
  fenceRun(k, -W, -D, W, -D); fenceRun(k, -W, -D, -W, D); fenceRun(k, W, -D, W, -0.7); fenceRun(k, W, 0.7, W, D)
  fenceRun(k, -W, D, -0.9, D); fenceRun(k, 0.9, D, W, D) // operator load window between
  for (const x of [-0.9, 0.9]) { k.box('paintYellow', 0.08, 1.9, 0.08, x, 0, D); k.box('plasticBlack', 0.03, 1.6, 0.03, x, 0.2, D - 0.05) } // light curtain
  k.box('stainlessDark', 1.6, 0.06, 0.8, 0, 0.9, D - 0.7); k.box('paintGrey', 1.6, 0.9, 0.8, 0, 0, D - 0.7) // load table
  robotArm(k, -0.5, -0.6, -Math.PI / 4, { pose: 'reach', paint: 'paintWhite', base: 'paintGraphite' })
  k.box('paintGrey', 1.3, 0.85, 0.9, 1.3, 0, -0.2); k.box('stainlessDark', 1.3, 0.06, 0.9, 1.3, 0.85, -0.2) // fixture table
  for (const dx of [-0.4, 0.4]) { k.box('paintBlue', 0.1, 0.25, 0.1, 1.3 + dx, 0.91, -0.2); k.box('aluminium', 0.04, 0.04, 0.3, 1.3 + dx, 1.12, -0.2) } // clamps
  k.box('paintGraphite', 0.5, 0.5, 0.4, -2.5, 0, -2.4); k.box('screen', 0.3, 0.2, 0.005, -2.5, 0.25, -2.19)
  hmiPendant(k, 2.0, 1.2, D + 0.1, Math.PI)
  // part presentation flow racks outside the operator side
  for (const x of [-2.4, 2.4]) { k.push(x, 0, D + 1.0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('aluminium', 0.04, 1.8, 0.04, sx * 0.7, 0, sz * 0.35); for (let l = 0; l < 3; l++) { k.add('aluminium', new T.BoxGeometry(1.4, 0.03, 0.7), 0, 0.5 + l * 0.5, 0, 0.12, 0, 0); for (let b = 0; b < 4; b++) k.add(l % 2 ? 'toteBlue' : 'toteGrey', new T.BoxGeometry(0.3, 0.15, 0.4), -0.5 + b * 0.33, 0.6 + l * 0.5, 0, 0.12, 0, 0) } k.pop() }
  controlCabinet(k, 0.5, -D - 0.8, 0, { w: 2.4, hmi: true })
  k.contact(CELL.w, CELL.d, 0, 0)
  k.pop()
}

function testBay(k, M, b) {
  k.push(b.x, 0, b.z)
  const side = Math.sign(b.z) || 1, W = 1.6, D = 1.5
  // enclosure: polycarbonate walls on extrusion frame; sliding door faces the transfer
  guardRun(k, -W, -side * D, W, -side * D, 2.3, { base: 0.1 })
  guardRun(k, -W, -side * D, -W, side * D, 2.3, { base: 0.1 })
  guardRun(k, W, -side * D, W, side * D, 2.3, { base: 0.1 })
  guardRun(k, -W, side * D, -0.6, side * D, 2.3, { base: 0.1 }); guardRun(k, 0.6, side * D, W, side * D, 2.3, { base: 0.1 })
  k.box('aluminium', 2 * W, 0.05, 2 * D, 0, 2.3, 0); k.box('lampPanel', 1.2, 0.01, 0.4, 0, 2.29, 0)
  // test fixture: stainless table, clamping fixture, harness, leak/function tester head
  k.box('paintGrey', 1.4, 0.82, 0.9, 0, 0, 0); k.box('stainless', 1.4, 0.05, 0.9, 0, 0.82, 0)
  k.box('paintBlue', 0.5, 0.12, 0.5, 0, 0.87, 0); for (const dx of [-0.3, 0.3]) k.box('aluminium', 0.08, 0.5, 0.08, dx, 0.87, -0.35)
  k.box('aluminium', 0.7, 0.08, 0.08, 0, 1.37, -0.35); k.box('paintGraphite', 0.22, 0.3, 0.22, 0, 1.08, -0.2) // tester head
  k.cyl('plasticBlack', 0.02, 0.9, 0.5, 0.88, -0.2, 8, 'x')
  // 19-inch test rack and operator screen outside the bay
  k.push(W + 0.55, 0, 0); k.box('paintGraphite', 0.6, 2.0, 0.8, 0, 0, 0); for (let i = 0; i < 6; i++) k.box(i % 2 ? 'plasticGrey' : 'plasticBlack', 0.005, 0.16, 0.7, -0.301, 0.3 + i * 0.25, 0); k.box('screen', 0.005, 0.3, 0.5, -0.303, 1.75, 0); k.pop()
  k.contact(2 * W + 1.2, 2 * D, 0.4, 0)
  k.pop()
}

export function build(viewer) {
  const { M, scene } = viewer, G = sharedGeometry()
  const root = new T.Group(); root.name = 'automotive'
  const k = new Kit(M), inst = new Instancer()
  hall(k, { ...H, doors: [{ x: -14, w: 3.5, h: 4 }, { x: 14, w: 4, h: 4.2 }] })
  const kRoof = new Kit(M); roof(kRoof, H)
  for (const x of [-12, 0, 12]) column(k, x, 7.5, 9)
  floorLine(k, -19.6, 5.6, 19.6, 5.6); floorLine(k, -19.6, 9.4, 19.6, 9.4) // tugger route
  for (let x = -16; x < 18; x += 6) { floorLine(k, x, 7.5, x + 1.4, 7.5, 'markWhite', 0.15); floorLine(k, x + 1.4, 7.5, x + 1.0, 7.2, 'markWhite', 0.12); floorLine(k, x + 1.4, 7.5, x + 1.0, 7.8, 'markWhite', 0.12) }
  floorLine(k, -19.6, -5.6, 10, -5.6); hatch(k, -16.5, 3.05, -9.5, 3.5)
  const cellGroup = stationGroup(M, 'assembly-cell', { x: CELL.x, z: CELL.z }, (kk, ii) => assemblyCell(kk, ii, M))
  rollerConveyor(k, inst, M, { x0: TRANSFER.x0, x1: TRANSFER.x1 + 1.4, z: 0, y: 0.8, width: 0.66, pitch: 0.12, frame: 'paintGraphite', legs: 'paintGraphite' })
  // cross transfer (lift-and-turn) to the bays and spur conveyors
  k.box('paintGraphite', 0.9, 0.8, 0.9, 3.4, 0, 0); k.box('blackSteel', 0.8, 0.04, 0.8, 3.4, 0.8, 0)
  const kB1 = new Kit(M), kB2 = new Kit(M), kNoB2 = new Kit(M), iB1 = new Instancer(), iB2 = new Instancer()
  const bayStations = BAYS.slice(0, 2).map((b, i) => stationGroup(M, `test-bay-${i + 1}`, { x: b.x, z: b.z }, (kk) => testBay(kk, M, b)))
  for (const [kk, ii, b] of [[kB1, iB1, BAYS[0]], [kB2, iB2, BAYS[1]]]) { kk.push(3.4, 0, Math.sign(b.z) * 0.55, -Math.sign(b.z) * Math.PI / 2); rollerConveyor(kk, ii, M, { x0: 0, x1: Math.abs(b.z) - 0.6 - 0.55, z: 0, y: 0.8, width: 0.66, pitch: 0.12, frame: 'paintGraphite', legs: 'paintGraphite' }); kk.pop() }
  floorRect(kNoB2, BAYS[1].x - 1.7, BAYS[1].z - 1.6, BAYS[1].x + 2.3, BAYS[1].z + 1.6, 'markWhite', 0.05); hatch(kNoB2, BAYS[1].x - 1.65, BAYS[1].z - 1.55, BAYS[1].x + 2.25, BAYS[1].z - 0.6, 'markWhite', 0.4)
  // outbound conveyor and KLT dollies; repair hold rack
  rollerConveyor(k, inst, M, { x0: 7.2, x1: 12.4, z: 0, y: 0.8, width: 0.66, pitch: 0.12, frame: 'paintGraphite', legs: 'paintGraphite' })
  floorRect(k, OUT.x0 - 0.6, OUT.z0 - 0.6, OUT.x0 + OUT.cols * 1.0 - 0.3, OUT.z0 + OUT.rows * 1.2 - 0.5, 'markWhite', 0.06)
  for (let c = 0; c < OUT.cols; c++) for (let r = 0; r < OUT.rows; r++) { const x = OUT.x0 + c * 1.0, z = OUT.z0 + r * 1.2; k.box('paintBlue', 0.8, 0.05, 0.6, x, 0.15, z); for (let l = 1; l < OUT.levels; l++) k.box('paintBlue', 0.8, 0.03, 0.6, x, 0.15 + l * 0.42, z); for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.box('paintBlue', 0.03, 1.1, 0.03, sx * 0.38 + x, 0.1, sz * 0.28 + z); k.cyl('tyre', 0.05, 0.04, sx * 0.32 + x, 0.05, sz * 0.24 + z, 10, 'z') } }
  k.push(HOLD.x, 0, HOLD.z); for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('paintGraphite', 0.05, 1.6, 0.05, sx * 1.0, 0, sz * 0.3); for (let l = 0; l < 3; l++) k.box('paintGraphite', 2.0, 0.03, 0.6, 0, 0.3 + l * 0.5, 0); k.pop()
  floorRect(k, HOLD.x - 1.3, HOLD.z - 0.6, HOLD.x + 1.3, HOLD.z + 0.6, 'markRedWhite', 0.08)
  controlCabinet(k, 5.2, -7.2, 0, { w: 1.2 })
  root.add(k.build('hall-cell-transfer')); inst.build(root); root.add(cellGroup)
  const roofGroup = kRoof.build('roof'); root.add(roofGroup)
  const bay1 = new T.Group(); bay1.add(kB1.build('bay-1')); iB1.build(bay1); bay1.add(bayStations[0])
  const bay2 = new T.Group(); bay2.add(kB2.build('bay-2')); iB2.build(bay2); bay2.add(bayStations[1])
  const noBay2 = kNoB2.build('bay-2-reserved')
  root.add(bay1, bay2, noBay2)

  /* ---------------------------------------------------- model-bound objects */
  const dyn = new T.Group(); root.add(dyn)
  const UG = unitGeometry(), CG = carrierGeometry()
  const carriers = new T.InstancedMesh(CG, M.paintGraphite, TRANSFER.slots), units = new T.InstancedMesh(UG, M.casting, TRANSFER.slots)
  for (let i = 0; i < TRANSFER.slots; i++) { const x = TRANSFER.x1 - 0.3 - i * TRANSFER.pitch; carriers.setMatrixAt(i, mat4(x, 0.8, 0)); units.setMatrixAt(i, mat4(x, 0.92, 0)) }
  const bayUnits = BAYS.map((b) => { const m = new T.Mesh(UG, M.casting); m.position.set(b.x, 0.99, b.z); m.castShadow = true; m.visible = false; dyn.add(m); return m })
  const outMax = OUT.cols * OUT.rows * OUT.levels * 2
  const outUnits = new T.InstancedMesh(UG, M.casting, outMax)
  for (let i = 0; i < outMax; i++) { const d = Math.floor(i / (OUT.levels * 2)), l = Math.floor(i / 2) % OUT.levels, s = i % 2; const x = OUT.x0 + (d % OUT.cols) * 1.0 + (s ? 0.18 : -0.18), z = OUT.z0 + Math.floor(d / OUT.cols) * 1.2; outUnits.setMatrixAt(i, mat4(x, 0.2 + l * 0.42, z)) }
  const holdMax = 30, holdUnits = new T.InstancedMesh(UG, M.casting, holdMax)
  for (let i = 0; i < holdMax; i++) holdUnits.setMatrixAt(i, mat4(HOLD.x - 0.85 + (i % 5) * 0.42, 0.33 + Math.floor(i / 10) * 0.5, HOLD.z + (Math.floor(i / 5) % 2 ? 0.14 : -0.14)))
  const cellUnit = new T.Mesh(UG, M.casting); cellUnit.position.set(CELL.x + 1.3, 0.97, CELL.z - 0.2); cellUnit.castShadow = true; dyn.add(cellUnit)
  for (const m of [carriers, units, outUnits, holdUnits]) { m.count = 0; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; dyn.add(m) }
  const lights = { cell: lampSet(), bay0: lampSet(), bay1: lampSet() }
  dyn.add(stackLight(M, lights.cell, CELL.x + 3.4, 2.0, CELL.z + 3.0))
  bay1.add(stackLight(M, lights.bay0, BAYS[0].x + 2.15, 2.0, BAYS[0].z))
  bay2.add(stackLight(M, lights.bay1, BAYS[1].x + 2.15, 2.0, BAYS[1].z))

  /* ---------------------------------------------------------- overlays */
  const overlay = new T.Group(); root.add(overlay)
  const fp = (x, z, w, d) => { const m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({ color: 0x888888, transparent: true, opacity: 0.3, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.012, z); overlay.add(m); return m }
  const fpCell = fp(CELL.x, CELL.z, CELL.w + 0.6, CELL.d + 0.6), fpBays = BAYS.map((b) => fp(b.x, b.z, 3.8, 3.4))
  const flowG = new T.Group(); overlay.add(flowG)
  const flowMat = new T.MeshBasicMaterial({ color: 0x3f9a63, transparent: true, opacity: 0.85, depthWrite: false })
  for (let i = 0; i < 8; i++) { const s = new T.Shape(); s.moveTo(0, -0.25); s.lineTo(0.25, 0); s.lineTo(0, 0.25); s.lineTo(-0.1, 0.25); s.lineTo(0.15, 0); s.lineTo(-0.1, -0.25); const m = new T.Mesh(new T.ShapeGeometry(s), flowMat); m.rotation.x = -Math.PI / 2; m.position.set(TRANSFER.x0 + 0.6 + i * 1.35, 1.25, 0.75); flowG.add(m) }
  const bnRing = new T.Group(); overlay.add(bnRing)
  const bnMat = new T.MeshBasicMaterial({ color: 0xd2493a, transparent: true, opacity: 0.9, depthWrite: false })
  const dashRect = (x0, z0, x1, z1) => { bnRing.clear(); const seg = (ax, az, bx, bz) => { const L = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.round(L / 0.6)); for (let i = 0; i < n; i += 2) { const m = new T.Mesh(new T.PlaneGeometry(L / n, 0.12), bnMat); m.rotation.set(-Math.PI / 2, 0, -Math.atan2(bz - az, bx - ax)); m.position.set(ax + ((i + 0.5) / n) * (bx - ax), 0.016, az + ((i + 0.5) / n) * (bz - az)); bnRing.add(m) } }; seg(x0, z0, x1, z0); seg(x1, z0, x1, z1); seg(x1, z1, x0, z1); seg(x0, z1, x0, z0) }

  scene.add(root)
  viewer.fitShadow(new T.Box3().setFromCenterAndSize(new T.Vector3(0, 0, 0), new T.Vector3(42, 8, 26)))
  viewer.beforeRender = (cam) => { roofGroup.visible = insideRoof(cam, H) }

  let bays = 1, overlays = { state: false, flow: false, bottleneck: false }, last = null, lastData = null, scenarioId = null
  function setScenario(id, n) { scenarioId = id; bays = n; bay2.visible = n >= 2; noBay2.visible = n < 2; if (last) applyFrame(last, lastData); viewer.invalidate() }

  function applyFrame(st, data) {
    last = st; lastData = data
    const n = Math.min(TRANSFER.slots, st.transfer); carriers.count = units.count = n
    st.bays.forEach((u, i) => { bayUnits[i].visible = i < bays && u != null })
    outUnits.count = Math.min(outMax, st.outbound)
    holdUnits.count = Math.min(holdMax, st.failed)
    cellUnit.visible = st.cell === 'busy' || st.cell === 'blocked'
    setLamps(lights.cell, st.cell, overlays.state)
    setLamps(lights.bay0, st.bays[0] != null ? 'busy' : 'idle', overlays.state)
    setLamps(lights.bay1, st.bays[1] != null ? 'busy' : 'idle', overlays.state)
    fpCell.material.color.set(STATE_COLORS[st.cell]); fpBays.forEach((m, i) => { m.material.color.set(STATE_COLORS[st.bays[i] != null ? 'busy' : 'idle']); m.visible = overlays.state && i < bays })
    fpCell.visible = overlays.state
    flowMat.color.set(st.transfer >= TRANSFER.slots ? 0xe0a12e : st.transfer === 0 ? 0x8a949a : 0x3f9a63)
    labels(st, data)
    viewer.invalidate()
  }

  function labels(st, data) {
    const L = viewer
    if (overlays.state) {
      L.addLabel('cell', `<b>Assembly cell</b> <span class="dot ${st.cell}"></span>${st.cell === 'blocked' ? 'blocked: transfer full' : 'running'}`, [CELL.x, 2.6, CELL.z], 'state')
      st.bays.forEach((u, i) => L.addLabel(`bay${i}`, `<b>Test bay ${i + 1}</b> <span class="dot ${u != null ? 'busy' : 'idle'}"></span>${u != null ? `testing #${u}` : 'waiting for a unit'}`, [BAYS[i].x, 2.9, BAYS[i].z], 'state'))
      if (st.bays.length < 2) L.removeLabel('bay1')
    } else { ['cell', 'bay0', 'bay1'].forEach((id) => L.removeLabel(id)) }
    if (overlays.flow) {
      L.addLabel('transfer', `<b>Roller transfer</b> ${st.transfer}/${TRANSFER.slots} waiting for test`, [-4, 1.6, 0], `flow ${st.transfer >= TRANSFER.slots ? 'blocked' : st.transfer ? '' : 'starved'}`)
      L.addLabel('out', `<b>Outbound queue</b> ${st.outbound} units · ${st.cleared} cleared`, [OUT.x0 + 1.5, 1.7, OUT.z0 + 1.2], 'flow')
      L.addLabel('hold', `<b>Repair hold</b> ${st.failed} failed`, [HOLD.x, 1.9, HOLD.z], 'flow')
    } else { ['transfer', 'out', 'hold'].forEach((id) => L.removeLabel(id)) }
    const m = data?.scenarios?.[scenarioId]?.replay?.metrics
    if (overlays.bottleneck && m) {
      if (m.bottleneck === 'test-bays') dashRect(BAYS[0].x - 2.2, BAYS[0].z - 2.0, BAYS[0].x + 2.8, (bays > 1 ? BAYS[1].z : BAYS[0].z) + 2.0)
      else dashRect(CELL.x - CELL.w / 2 - 0.5, CELL.z - CELL.d / 2 - 0.5, CELL.x + CELL.w / 2 + 0.5, CELL.z + CELL.d / 2 + 0.5)
      const txt = m.bottleneck === 'test-bays' ? `test ${bays > 1 ? 'stations' : 'station'}, ${Math.round(m.testBayUtilisation * 100)}% busy` : `assembly cell, ${Math.round(m.assemblyCellBusyShare * 100)}% busy`
      const at = m.bottleneck === 'test-bays' ? [BAYS[0].x, 3.6, BAYS[0].z] : [CELL.x, 3.4, CELL.z]
      L.addLabel('bottleneck', `Model bottleneck (whole run): <b>${txt}</b>`, at, 'bottleneck')
    } else { bnRing.clear(); L.removeLabel('bottleneck') }
  }

  function setOverlays(o) { overlays = { ...overlays, ...o }; flowG.visible = overlays.flow; bnRing.visible = overlays.bottleneck; fpCell.visible = overlays.state; fpBays.forEach((m, i) => { m.visible = overlays.state && i < bays }); if (last) applyFrame(last, lastData); else viewer.invalidate() }
  setOverlays({})
  return { root, cameras: CAMERAS, layout: LAYOUT, setScenario, applyFrame, setOverlays, setBottleneck() {} }
}
