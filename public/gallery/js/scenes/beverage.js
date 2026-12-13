// A. Beverage packaging hall: enclosed filler -> labeler + vision -> guarded case packer
// -> robot palletizer, with finite accumulation buffers. Metre-based floor plan.
// Scene objects carry the model's station and buffer IDs; applyFrame() is the only
// way model output reaches the scene. Nothing here generates or alters metrics.
import { Kit, Instancer, stationGroup, sharedGeometry, mat4, rollerConveyor, bottleConveyor, accumulationTable, guardRun, fenceRun, controlCabinet, hmiPendant, stackLight, setLamps, robotArm, floorLine, floorRect, hatch, hall, roof, column } from '../core/parts.js'
import { insideRoof } from '../core/roof-visibility.js'
import { lampSet, STATE_COLORS } from '../core/materials.js'

const T = globalThis.THREE
export const BOTTLES_PER_TOKEN = 24 // one model token = one case-equivalent = 24 x 330 ml
export const CASES_PER_PALLET = 54 // 9 cases per layer x 6 layers (synthetic pallet pattern)

export const LAYOUT = {
  units: 'metres', hall: { x0: -32, x1: 32, z0: -14, z1: 16 },
  stations: {
    filler: { x: -24, z: 0, w: 4.4, d: 3.8, name: 'Rotary filler' },
    labeler: { x: -13.4, z: 0, w: 3.4, d: 2.4, name: 'Labeler + vision' },
    'case-packer': { x: -1.2, z: 0, w: 4.8, d: 2.0, name: 'Case packer' },
    palletizer: { x: 16, z: 0, w: 7, d: 7, name: 'Robot palletizer' },
  },
  buffers: {
    'filler-to-labeler': { x0: -20.2, x1: -16.4, z: 0, width: 1.0, capacityTokens: 30, kind: 'bottles' },
    'labeler-to-case-packer': { x0: -10.0, x1: -5.2, z: 0, width: 1.0, capacityTokens: 40, kind: 'bottles' },
    'case-packer-to-palletizer': { x0: 1.4, x1: 12.6, z: 0, capacityTokens: 24, kind: 'cases' },
  },
  staging: { x0: 23.6, z0: 3.6, cols: 7, rows: 8, dx: 1.05, dz: 1.5, high: 2 },
}

import { CAMERAS as ALL_CAMERAS } from './cameras.js'
const CAMERAS = ALL_CAMERAS.beverage

function filler(k, M, x, z) {
  const S = LAYOUT.stations.filler
  k.push(x, 0, z)
  k.box('stainless', S.w, 0.95, S.d, 0, 0, 0) // machine base (stainless cladding)
  k.box('plasticBlack', S.w + 0.04, 0.06, S.d + 0.04, 0, 0, 0)
  for (const s of [-1, 1]) for (const t of [-1, 1]) k.cyl('stainless', 0.06, 0.08, s * (S.w / 2 - 0.2), 0, t * (S.d / 2 - 0.2), 12) // levelling feet
  // carousel, product bowl and filling valves (visible through the guarding)
  k.cyl('stainlessDark', 1.25, 0.12, -0.3, 0.95, 0, 40)
  k.cyl('stainless', 0.22, 1.5, -0.3, 1.07, 0, 20)
  k.cyl('stainless', 1.0, 0.32, -0.3, 1.95, 0, 40)
  for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; k.cyl('stainless', 0.035, 0.42, -0.3 + Math.cos(a) * 1.1, 1.45, Math.sin(a) * 1.1, 8); k.cyl('stainlessDark', 0.02, 0.12, -0.3 + Math.cos(a) * 1.1, 1.33, Math.sin(a) * 1.1, 8) }
  k.cyl('stainlessDark', 0.48, 0.1, 1.45, 0.95, 0.4, 28); k.cyl('stainless', 0.12, 1.0, 1.45, 1.05, 0.4, 12); k.cyl('stainless', 0.42, 0.22, 1.45, 1.75, 0.4, 28) // capper turret
  for (const [sx, sz, r] of [[-1.7, 0.9, 0.32], [1.2, -0.9, 0.3]]) k.cyl('plasticBlack', r, 0.03, sx, 1.02, sz, 24) // star wheels
  // guarding: aluminium frame + polycarbonate, interlocked doors front and side
  guardRun(k, -S.w / 2, S.d / 2, S.w / 2, S.d / 2, 2.6, { base: 0.95, door: 1 })
  guardRun(k, S.w / 2, S.d / 2, S.w / 2, -S.d / 2, 2.6, { base: 0.95 })
  guardRun(k, S.w / 2, -S.d / 2, -S.w / 2, -S.d / 2, 2.6, { base: 0.95, door: 1 })
  guardRun(k, -S.w / 2, -S.d / 2, -S.w / 2, S.d / 2, 2.6, { base: 0.95 })
  k.box('stainless', S.w + 0.04, 0.12, S.d + 0.04, 0, 2.6, 0) // canopy with HEPA hood
  k.box('paintWhite', 1.6, 0.35, 1.2, -0.3, 2.72, 0)
  for (const dx of [-0.8, 0.1]) k.cyl('stainless', 0.05, 1.3, -0.3 + dx, 2.72, -0.9, 12) // product feed pipes
  k.cyl('stainless', 0.05, 3.6, -1.1, 4.02, -0.9, 12, 'z')
  // cap sorter and chute at the back
  k.box('stainless', 0.9, 0.9, 0.9, 1.4, 3.0, -1.5); k.box('stainless', 0.7, 2.1, 0.12, 1.4, 0.9, -2.2); k.box('stainless', 0.12, 0.12, 1.2, 1.4, 2.9, -1.0)
  hmiPendant(k, -1.6, 1.25, S.d / 2 + 0.1, Math.PI)
  k.contact(S.w, S.d, 0, 0)
  k.pop()
}

function labeler(k, M, x, z) {
  k.push(x, 0, z)
  k.box('stainless', 2.6, 0.9, 1.8, -0.4, 0, 0)
  k.box('plasticBlack', 2.64, 0.06, 1.84, -0.4, 0, 0)
  k.cyl('stainlessDark', 0.72, 0.1, -0.6, 0.9, 0, 36) // container table
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; k.cyl('plasticGrey', 0.04, 0.04, -0.6 + Math.cos(a) * 0.62, 1.0, Math.sin(a) * 0.62, 10) }
  k.cyl('stainless', 0.6, 0.08, -0.6, 1.5, 0, 36); k.cyl('stainless', 0.1, 0.5, -0.6, 1.0, 0, 12) // top bell
  // two pressure-sensitive label aggregates with reels on the operator side
  for (const dx of [-0.95, -0.15]) { k.box('paintGraphite', 0.5, 0.55, 0.45, dx, 0.9, 0.95); k.cyl('paintWhite', 0.24, 0.07, dx, 1.48, 1.0, 28); k.cyl('aluminium', 0.05, 0.12, dx, 1.45, 1.0, 12) }
  guardRun(k, -1.7, 1.25, 0.9, 1.25, 2.1, { base: 0.9, door: 0 })
  guardRun(k, 0.9, -0.9, -1.7, -0.9, 2.1, { base: 0.9 })
  guardRun(k, -1.7, -0.9, -1.7, 1.25, 2.1, { base: 0.9 })
  k.box('aluminium', 2.6, 0.05, 2.15, -0.4, 2.1, 0.18)
  // vision inspection tunnel and reject table downstream
  k.box('paintGraphite', 0.55, 0.65, 0.7, 1.35, 1.0, 0); k.box('plasticBlack', 0.57, 0.08, 0.72, 1.35, 1.65, 0)
  for (const s of [-1, 1]) k.box('paintGraphite', 0.12, 1.0, 0.12, 1.35, 0, s * 0.42)
  k.box('stainless', 0.9, 0.06, 0.55, 2.0, 0.9, -0.6); k.box('stainless', 0.9, 0.12, 0.02, 2.0, 0.96, -0.88); k.box('plasticBlue', 0.6, 0.55, 0.45, 2.0, 0, -0.62)
  hmiPendant(k, 0.4, 1.2, 1.3, Math.PI)
  k.contact(3.6, 2.4, 0, 0)
  k.pop()
}

function casePacker(k, M, x, z, side = 1) {
  // Wraparound case packer, 4.8 x 2.0 x 2.3 m, blank magazine on the operator side.
  k.push(x, 0, z)
  const W = 4.8, D = 2.0, H = 2.3
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('paintBlue', 0.08, H, 0.08, sx * (W / 2 - 0.04), 0, sz * (D / 2 - 0.04))
  for (const sz of [-1, 1]) { k.box('paintBlue', W, 0.08, 0.08, 0, H - 0.08, sz * (D / 2 - 0.04)); k.box('paintBlue', W, 0.08, 0.08, 0, 0.82, sz * (D / 2 - 0.04)) }
  for (const sx of [-1, 1]) k.box('paintBlue', 0.08, 0.08, D, sx * (W / 2 - 0.04), H - 0.08, 0)
  k.box('paintGrey', W - 0.1, 0.72, D - 0.1, 0, 0.1, 0) // lower cabinet panels
  k.box('plasticBlack', W, 0.1, D, 0, 0, 0)
  for (let i = -2; i <= 2; i++) k.box('paintGraphite', 0.004, 0.62, 0.004, i * 0.95, 0.14, side * (D / 2 - 0.048))
  // interior: bottle grouping lanes, collation table, formed case at discharge
  for (let i = 0; i < 5; i++) k.box('stainless', 1.6, 0.06, 0.012, -1.4, 0.95, -0.27 + i * 0.135)
  k.box('stainlessDark', 1.6, 0.04, 0.7, -1.4, 0.9, 0)
  k.box('stainless', 0.9, 0.04, 0.8, 0.3, 0.9, 0)
  k.box('aluminium', 0.06, 0.9, 0.06, 0.3, 1.3, 0.45); k.box('aluminium', 1.3, 0.08, 0.08, 0.3, 2.0, 0); k.box('paintGraphite', 0.4, 0.25, 0.5, 0.3, 1.6, 0) // pusher / folding head
  k.box('cardboardPlain', 0.4, 0.245, 0.27, 1.5, 0.92, 0) // case being closed
  k.box('paintGraphite', 0.25, 0.35, 0.25, 1.5, 1.4, 0.0) // hot-melt glue unit
  // guarding: polycarbonate doors on both long sides, mesh at the ends above the infeed
  guardRun(k, -W / 2 + 0.05, side * (D / 2 - 0.04), W / 2 - 0.05, side * (D / 2 - 0.04), H - 0.08, { base: 0.82, door: 1 })
  guardRun(k, W / 2 - 0.05, -side * (D / 2 - 0.04), -W / 2 + 0.05, -side * (D / 2 - 0.04), H - 0.08, { base: 0.82, door: 2 })
  k.box('paintGrey', W, 0.06, D, 0, H, 0)
  // blank magazine: inclined stack of flat corrugated blanks on the operator side
  k.push(-0.7, 0, side * (D / 2 + 0.55))
  k.box('paintBlue', 1.5, 0.06, 0.9, 0, 0.78, 0)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box('paintBlue', 0.05, 0.78, 0.05, sx * 0.7, 0, sz * 0.4)
  for (let i = 0; i < 26; i++) k.add('cardboardPlain', new T.BoxGeometry(0.012, 0.6, 0.8), -0.6 + i * 0.045, 1.14, 0, 0, 0, 0.18)
  k.pop()
  // integrated control cabinet at the discharge end
  k.box('paintGrey', 0.6, 2.0, D, W / 2 + 0.3, 0, 0); k.box('plasticBlack', 0.6, 0.1, D, W / 2 + 0.3, 0, 0)
  hmiPendant(k, 1.2, 1.25, side * (D / 2 + 0.1), side > 0 ? Math.PI : 0)
  k.contact(W + 0.6, D + 1.0, 0.2, side * 0.3)
  k.pop()
}

function palletizerCell(k, inst, M, x, z) {
  const G = sharedGeometry()
  k.push(x, 0, z)
  // perimeter fence 7 x 7 m with infeed opening and pallet exit with light curtain
  fenceRun(k, -3.5, -3.5, 3.5, -3.5)
  fenceRun(k, -3.5, 3.5, -0.6, 3.5); fenceRun(k, 0.6, 3.5, 3.5, 3.5) // interlocked gate between
  k.box('paintYellow', 1.1, 0.04, 0.04, 0, 1.95, 3.5)
  k.add('wireMesh', new T.PlaneGeometry(1.1, 1.85), 0, 1.0, 3.5)
  k.box('paintYellow', 0.12, 0.18, 0.08, 0.5, 1.1, 3.55) // gate switch
  fenceRun(k, -3.5, -3.5, -3.5, -0.6); fenceRun(k, -3.5, 0.6, -3.5, 3.5)
  fenceRun(k, 3.5, -3.5, 3.5, -3.0); fenceRun(k, 3.5, -1.4, 3.5, 3.5)
  for (const zz of [-3.0, -1.4]) { k.box('paintYellow', 0.08, 1.9, 0.08, 3.5, 0, zz); k.box('plasticBlack', 0.03, 1.6, 0.03, 3.45, 0.2, zz) } // light curtain
  // pick / layer forming conveyor inside the cell
  k.box('paintGrey', 1.4, 0.8, 1.0, -2.6, 0, 0); k.box('stainlessDark', 1.4, 0.05, 1.0, -2.6, 0.8, 0)
  robotArm(k, 0, -0.2, Math.PI * 0.75, { pose: 'park' })
  // pallet build station on a chain conveyor that exits through the light curtain
  k.box('paintGraphite', 6.5, 0.18, 1.1, 2.2, 0, -2.2)
  for (const s of [-1, 1]) k.box('blackSteel', 6.5, 0.06, 0.06, 2.2, 0.18, -2.2 + s * 0.42)
  // empty-pallet dispenser
  k.box('paintGrey', 1.5, 2.1, 0.12, 1.6, 0, 2.1 - 0.5); k.box('paintGrey', 1.5, 2.1, 0.12, 1.6, 0, 2.1 + 0.55)
  for (let i = 0; i < 8; i++) k.inst(inst, 'pallet', G.pallet, M.wood, mat4(1.6, 0.05 + i * 0.145, 2.1, 0))
  controlCabinet(k, -2.6, -4.3, 0, { w: 1.6, hmi: true })
  k.pop()
}

function stretchWrapper(k, x, z) {
  k.push(x, 0, z)
  k.cyl('paintGraphite', 1.0, 0.1, 0, 0, 0, 40); k.cyl('steelZinc', 0.95, 0.04, 0, 0.1, 0, 40)
  k.box('paintGrey', 0.3, 2.9, 0.3, 1.3, 0, -0.9); k.box('paintGraphite', 0.35, 0.4, 0.45, 1.3, 0.9, -0.6); k.cyl('film', 0.09, 0.5, 1.3, 0.85, -0.38, 16)
  k.box('paintGrey', 0.55, 1.4, 0.4, 1.4, 0, 0.3)
  k.contact(2.4, 2.4, 0.3, 0)
  k.pop()
}

function rawMaterialStacks(k, inst, M) {
  const G = sharedGeometry()
  // flat carton blanks and glass bottle pallets awaiting the line (context only)
  for (let i = 0; i < 9; i++) { const x = -29 + i * 1.6; inst.add('pallet', G.pallet, M.wood, mat4(x, 0, 12.4, Math.PI / 2)); k.box(i % 3 === 2 ? 'goodsShrink' : 'cardboardPlain', 0.8, i % 3 === 2 ? 1.7 : 1.2, 1.2, x, 0.144, 12.4) }
  for (let i = 0; i < 6; i++) { const x = -12 + i * 1.6; inst.add('pallet', G.pallet, M.wood, mat4(x, 0, 12.4, Math.PI / 2)); k.box('goodsShrink', 0.8, 1.9, 1.2, x, 0.144, 12.4); for (let j = 1; j < 6; j++) k.box('cardboardPlain', 0.82, 0.01, 1.22, x, 0.144 + j * 0.32, 12.4) }
  floorRect(k, -30, 11.4, -2, 13.4, 'markWhite', 0.06)
}

export function build(viewer) {
  const { M, scene } = viewer
  const G = sharedGeometry()
  const root = new T.Group(); root.name = 'beverage'
  const k = new Kit(M), inst = new Instancer()
  const H = LAYOUT.hall
  hall(k, { ...H, doors: [{ x: -28, w: 4, h: 4.5 }, { x: 28, w: 4, h: 4.5 }], rightDoors: [{ z: 8.5, w: 4, h: 4.5 }] })
  for (const x of [-24, -12, 0, 12, 24]) column(k, x, -7.5, 9)
  const kRoof = new Kit(M); roof(kRoof, H)
  // electrical room (MCC) in the back corner
  k.tbox('wall', 8, 3.4, 0.15, -27.5, 0, -9); k.tbox('wall', 0.15, 3.4, 5, -23.5, 0, -11.5); k.box('paintGraphite', 1.0, 2.1, 0.06, -26, 0, -8.94)
  // floor marking: operator aisle, forklift aisle, service aisles, no-go hatching
  floorLine(k, -31.6, 3.2, 21, 3.2); floorLine(k, -31.6, 5.6, 21, 5.6)
  floorLine(k, -31.6, 6.4, 22.6, 6.4); floorLine(k, -31.6, 10.6, 22.6, 10.6)
  for (let x = -26; x < 20; x += 8) { floorLine(k, x, 8.5, x + 1.4, 8.5, 'markWhite', 0.15); floorLine(k, x + 1.4, 8.5, x + 1.0, 8.2, 'markWhite', 0.12); floorLine(k, x + 1.4, 8.5, x + 1.0, 8.8, 'markWhite', 0.12) }
  floorLine(k, -31.6, -2.9, 12, -2.9, 'markYellow'); floorLine(k, -31.6, -5.0, 12, -5.0, 'markYellow')
  hatch(k, 12.5, 3.55, 19.4, 4.1)
  rawMaterialStacks(k, inst, M)

  // line: infeed, filler, buffers, labeler, case packer, case conveyor, palletizer, wrapper
  bottleConveyor(k, { x0: -31.9, x1: -26.2, z: 0 })
  const stations = [stationGroup(M, 'filler', { x: LAYOUT.stations.filler.x, z: 0 }, (kk) => filler(kk, M, LAYOUT.stations.filler.x, 0))]
  controlCabinet(k, -24.6, -4.0, 0, { w: 2.4, hmi: false }); controlCabinet(k, -21.8, -4.0, 0, { w: 1.2 })
  bottleConveyor(k, { x0: -21.8, x1: -20.2, z: 0 })
  accumulationTable(k, { x0: -20.2, x1: -16.4, z: 0 })
  bottleConveyor(k, { x0: -16.4, x1: -15.1, z: 0 })
  stations.push(stationGroup(M, 'labeler', { x: LAYOUT.stations.labeler.x, z: 0 }, (kk) => labeler(kk, M, LAYOUT.stations.labeler.x, 0)))
  controlCabinet(k, -13.6, -4.0, 0, { w: 1.2 })
  bottleConveyor(k, { x0: -11.0, x1: -10.0, z: 0 })
  accumulationTable(k, { x0: -10.0, x1: -5.2, z: 0 })
  controlCabinet(k, 0.4, -4.0, 0, { w: 1.8, hmi: true })

  // single and parallel case-packer variants share the same buffer upstream
  const kSingle = new Kit(M), kPar = new Kit(M), instSingle = new Instancer(), instPar = new Instancer()
  bottleConveyor(kSingle, { x0: -5.2, x1: -3.6, z: 0 })
  const packerSingle = stationGroup(M, 'case-packer', { x: -1.2, z: 0 }, (kk) => casePacker(kk, M, -1.2, 0, 1)), packersPar = []
  rollerConveyor(kSingle, instSingle, M, { x0: 1.4, x1: 12.6, z: 0, y: 0.85, width: 0.45 })
  for (const s of [-1, 1]) { const zz = s * 1.6; kPar.push(-4.6, 0, 0, -Math.atan2(zz, 1.0)); bottleConveyor(kPar, { x0: 0, x1: Math.hypot(1.0, zz), z: 0 }); kPar.pop(); bottleConveyor(kPar, { x0: -3.6, x1: -3.55, z: zz, rails: false }); packersPar.push(stationGroup(M, 'case-packer', { x: -1.2, z: zz, ry: s < 0 ? Math.PI : 0 }, (kk) => casePacker(kk, M, -1.2, zz, s))); rollerConveyor(kPar, instPar, M, { x0: 1.4, x1: 3.0, z: zz, y: 0.85, width: 0.45 }) }
  kPar.box('stainless', 0.6, 0.25, 0.08, -4.9, 0.95, 0) // lane divider wedge
  for (const s of [-1, 1]) { kPar.push(3.0, 0, s * 1.6, s * Math.atan2(1.6, 1.6)); rollerConveyor(kPar, instPar, M, { x0: 0, x1: Math.hypot(1.6, 1.6), z: 0, y: 0.85, width: 0.45 }); kPar.pop() }
  rollerConveyor(kPar, instPar, M, { x0: 4.7, x1: 12.6, z: 0, y: 0.85, width: 0.45 })
  controlCabinet(kPar, -1.2, -3.0, 0, { w: 0.8 })

  stations.push(stationGroup(M, 'palletizer', { x: LAYOUT.stations.palletizer.x, z: 0 }, (kk, ii) => palletizerCell(kk, ii, M, LAYOUT.stations.palletizer.x, 0)))
  rollerConveyor(k, inst, M, { x0: 20.6, x1: 21.0, z: -2.2, y: 0.18, width: 1.0, pitch: 0.12 })
  stretchWrapper(k, 22.4, -2.2)
  floorRect(k, LAYOUT.staging.x0 - 0.6, LAYOUT.staging.z0 - 0.9, LAYOUT.staging.x0 + LAYOUT.staging.cols * LAYOUT.staging.dx - 0.4, LAYOUT.staging.z0 + LAYOUT.staging.rows * LAYOUT.staging.dz - 0.6, 'markWhite')
  for (let c = 0; c < LAYOUT.staging.cols; c++) for (let r = 0; r < LAYOUT.staging.rows; r++) floorRect(k, LAYOUT.staging.x0 + c * LAYOUT.staging.dx - 0.43, LAYOUT.staging.z0 + r * LAYOUT.staging.dz - 0.63, LAYOUT.staging.x0 + c * LAYOUT.staging.dx + 0.43, LAYOUT.staging.z0 + r * LAYOUT.staging.dz + 0.63, 'markWhite', 0.03)

  root.add(k.build('hall-and-line')); inst.build(root); root.add(...stations)
  const roofGroup = kRoof.build('roof'); root.add(roofGroup)
  viewer.beforeRender = (cam) => { roofGroup.visible = insideRoof(cam, H) }
  const single = new T.Group(); single.name = 'packer-single'; single.add(kSingle.build('packer-single')); instSingle.build(single); single.add(packerSingle)
  const parallel = new T.Group(); parallel.name = 'packer-parallel'; parallel.add(kPar.build('packer-parallel')); instPar.build(parallel); parallel.add(...packersPar)
  root.add(single, parallel)

  /* ---------------------------------------------------- model-bound objects */
  const dyn = new T.Group(); dyn.name = 'model-bound'; root.add(dyn)
  // Accumulation tables: 24 bottles per token, filled from the discharge end.
  function bottleBuffer(id, labelled) {
    const b = LAYOUT.buffers[id], max = b.capacityTokens * BOTTLES_PER_TOKEN, across = 14, pitch = 0.068
    const body = new T.InstancedMesh(G.bottle, M.bottleGlass, max), crown = new T.InstancedMesh(G.crown, M.crown, max)
    const band = labelled ? new T.InstancedMesh(G.labelBand, M.label, max) : null
    for (let i = 0; i < max; i++) {
      const row = Math.floor(i / across), col = i % across
      const m = mat4(b.x1 - 0.05 - row * pitch * 0.87, 1.0, b.z + (col - (across - 1) / 2) * pitch + (row % 2 ? pitch / 2 : 0) - pitch / 4)
      body.setMatrixAt(i, m); crown.setMatrixAt(i, m); band?.setMatrixAt(i, m)
    }
    const meshes = [body, crown, band].filter(Boolean)
    meshes.forEach((m) => { m.count = 0; m.castShadow = true; m.receiveShadow = true; m.userData.bufferId = id; m.frustumCulled = false; dyn.add(m) })
    return { setTokens(n) { const c = Math.min(max, Math.max(0, Math.round(n)) * BOTTLES_PER_TOKEN); meshes.forEach((m) => { m.count = c }) } }
  }
  const buf1 = bottleBuffer('filler-to-labeler', false)
  const buf2 = bottleBuffer('labeler-to-case-packer', true)
  // Case conveyor: one carton per token, accumulating back from the palletizer infeed.
  const cb = LAYOUT.buffers['case-packer-to-palletizer']
  const cartons = new T.InstancedMesh(G.carton, M.cardboard, cb.capacityTokens)
  for (let i = 0; i < cb.capacityTokens; i++) cartons.setMatrixAt(i, mat4(cb.x1 - 0.25 - i * 0.43, 0.85, 0))
  cartons.count = 0; cartons.castShadow = cartons.receiveShadow = true; cartons.userData.bufferId = 'case-packer-to-palletizer'; cartons.frustumCulled = false; dyn.add(cartons)
  // Pallet in build on the palletizer: cumulative good cases modulo 54.
  const px = LAYOUT.stations.palletizer.x + 0.9, pz = -2.2
  const buildPallet = new T.Mesh(G.pallet, M.wood); buildPallet.position.set(px, 0.24, pz); buildPallet.castShadow = true; dyn.add(buildPallet)
  const layerCases = new T.InstancedMesh(G.carton, M.cardboard, CASES_PER_PALLET)
  for (let i = 0; i < CASES_PER_PALLET; i++) { const layer = Math.floor(i / 9), j = i % 9; layerCases.setMatrixAt(i, mat4(px + ((j % 3) - 1) * 0.4, 0.384 + layer * 0.245, pz + (Math.floor(j / 3) - 1) * 0.27)) }
  layerCases.count = 0; layerCases.castShadow = true; layerCases.frustumCulled = false; dyn.add(layerCases)
  // Finished pallets in staging: floor(good / 54), double stacked.
  const st = LAYOUT.staging, slots = st.cols * st.rows * st.high
  const stPallets = new T.InstancedMesh(G.pallet, M.wood, slots), stLoads = new T.InstancedMesh(G.unitBox, M.cardboard, slots), stFilm = new T.InstancedMesh(G.unitBox, M.film, slots)
  for (let i = 0; i < slots; i++) {
    const pos = Math.floor(i / st.high) , lvl = i % st.high, c = pos % st.cols, r = Math.floor(pos / st.cols)
    const x = st.x0 + c * st.dx, z = st.z0 + r * st.dz, y = lvl * 1.63
    stPallets.setMatrixAt(i, mat4(x, y, z, Math.PI / 2))
    stLoads.setMatrixAt(i, new T.Matrix4().compose(new T.Vector3(x, y + 0.144, z), new T.Quaternion(), new T.Vector3(0.81, 1.47, 1.2)))
    stFilm.setMatrixAt(i, new T.Matrix4().compose(new T.Vector3(x, y + 0.14, z), new T.Quaternion(), new T.Vector3(0.83, 1.49, 1.22)))
  }
  for (const m of [stPallets, stLoads, stFilm]) { m.count = 0; m.castShadow = m !== stFilm; m.receiveShadow = true; m.frustumCulled = false; dyn.add(m) }
  stFilm.renderOrder = 5

  // Stack lights carry the state of each physical machine (case packer: one per machine).
  const lights = {}
  const addLight = (key, x, y, z, parent = dyn) => { const l = lampSet(); parent.add(stackLight(M, l, x, y, z)); lights[key] = l }
  addLight('filler', -22.2, 2.72, 1.6); addLight('labeler', -12.8, 2.15, 1.0)
  addLight('case-packer#0', 0.9, 2.36, 0.85, single)
  addLight('case-packer-par#0', 0.9, 2.36, -2.45, parallel); addLight('case-packer-par#1', 0.9, 2.36, 2.45, parallel)
  addLight('palletizer', LAYOUT.stations.palletizer.x - 2.0, 2.0, -3.3)

  /* ---------------------------------------------------------- overlays */
  const overlay = new T.Group(); overlay.name = 'overlays'; root.add(overlay)
  const footprint = {}
  const fpMat = (c) => new T.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.28, depthWrite: false })
  function footprintFor(id, x, z, w, d) {
    const g = new T.Group()
    const fill = new T.Mesh(new T.PlaneGeometry(w + 0.6, d + 0.6), fpMat(0x888888)); fill.rotation.x = -Math.PI / 2; fill.position.y = 0.012; g.add(fill)
    g.position.set(x, 0, z); g.userData.stationId = id; overlay.add(g); return fill
  }
  for (const [id, s] of Object.entries(LAYOUT.stations)) if (id !== 'case-packer') footprint[id] = [footprintFor(id, s.x, s.z, s.w, s.d)]
  footprint['case-packer-single'] = [footprintFor('case-packer', -1.2, 0, 5.4, 2.0)]
  footprint['case-packer-parallel'] = [footprintFor('case-packer', -1.2, -1.6, 5.4, 2.0), footprintFor('case-packer', -1.2, 1.6, 5.4, 2.0)]
  // flow ribbons: one per buffer segment, coloured by what the snapshot says about that segment
  const flow = {}
  function ribbon(id, x0, x1, z, y) {
    const g = new T.Group(); g.userData.bufferId = id
    const m = new T.MeshBasicMaterial({ color: 0x3f9a63, transparent: true, opacity: 0.85, depthWrite: false })
    const L = x1 - x0, n = Math.max(2, Math.floor(L / 0.9))
    for (let i = 0; i < n; i++) { const s = new T.Shape(); s.moveTo(0, -0.22); s.lineTo(0.22, 0); s.lineTo(0, 0.22); s.lineTo(-0.1, 0.22); s.lineTo(0.12, 0); s.lineTo(-0.1, -0.22); const ch = new T.Mesh(new T.ShapeGeometry(s), m); ch.rotation.x = -Math.PI / 2; ch.position.set(x0 + (i + 0.5) * (L / n), y, z); g.add(ch) }
    const stop = new T.Mesh(new T.PlaneGeometry(0.14, 1.2), new T.MeshBasicMaterial({ color: 0xd2493a, transparent: true, opacity: 0.95, depthWrite: false })); stop.rotation.x = -Math.PI / 2; stop.position.set(x0 + 0.1, y + 0.002, z); stop.visible = false; g.add(stop)
    overlay.add(g); flow[id] = { mat: m, stop, group: g }
  }
  ribbon('filler-to-labeler', -21.8, -15.4, 1.0, 1.33)
  ribbon('labeler-to-case-packer', -11.0, -3.8, 1.0, 1.33)
  ribbon('case-packer-to-palletizer', 1.6, 12.4, 0.65, 1.2)
  // bottleneck outline
  const bnMat = new T.MeshBasicMaterial({ color: 0xd2493a, transparent: true, opacity: 0.9, depthWrite: false })
  const bottleneckRing = new T.Group(); overlay.add(bottleneckRing)
  function outline(g, x, z, w, d) { const t = 0.12; for (const [cx, cz, ww, dd] of [[x, z - d / 2, w, t], [x, z + d / 2, w, t], [x - w / 2, z, t, d], [x + w / 2, z, t, d]]) { const segs = Math.max(1, Math.round(Math.max(ww, dd) / 0.6)); for (let i = 0; i < segs; i += 1) { if (i % 2) continue; const m = new T.Mesh(new T.PlaneGeometry(ww > dd ? ww / segs : ww, dd > ww ? dd / segs : dd), bnMat); m.rotation.x = -Math.PI / 2; m.position.set(ww > dd ? cx - ww / 2 + (i + 0.5) * (ww / segs) : cx, 0.016, dd > ww ? cz - dd / 2 + (i + 0.5) * (dd / segs) : cz); g.add(m) } } }

  scene.add(root)
  const box = new T.Box3().setFromCenterAndSize(new T.Vector3(0, 0, 1), new T.Vector3(64, 8, 30)); viewer.fitShadow(box)

  let scenario = 'baseline', overlays = { state: false, flow: false, bottleneck: false }, lastFrame = null, bottleneckId = null
  const labelPos = { filler: [-24, 3.4, 0], labeler: [-13.4, 2.7, 0], 'case-packer': [-1.2, 2.9, 0], palletizer: [16, 3.4, -1], 'filler-to-labeler': [-18.3, 1.6, 0], 'labeler-to-case-packer': [-7.6, 1.6, 0], 'case-packer-to-palletizer': [7, 1.5, 0] }

  function setScenario(id) {
    scenario = id
    const par = id === 'second-case-packer'
    single.visible = !par; parallel.visible = par
    footprint['case-packer-single'][0].parent.visible = !par
    footprint['case-packer-parallel'].forEach((f) => { f.parent.visible = par })
    viewer.invalidate()
  }

  function applyFrame(frame) {
    lastFrame = frame
    const st = frame.stations
    buf1.setTokens(st.labeler?.queue ?? 0)
    buf2.setTokens(st['case-packer']?.queue ?? 0)
    cartons.count = Math.min(cb.capacityTokens, st.palletizer?.queue ?? 0)
    const good = frame.good ?? 0
    const onPallet = good % CASES_PER_PALLET, full = Math.floor(good / CASES_PER_PALLET)
    layerCases.count = onPallet
    const shown = Math.min(slots, full); stPallets.count = stLoads.count = stFilm.count = shown
    const par = scenario === 'second-case-packer'
    for (const id of ['filler', 'labeler', 'palletizer']) setLamps(lights[id], st[id]?.state ?? 'idle', overlays.state)
    const ms = st['case-packer']?.machineStates ?? [st['case-packer']?.state ?? 'idle']
    if (par) { setLamps(lights['case-packer-par#0'], ms[0] ?? 'idle', overlays.state); setLamps(lights['case-packer-par#1'], ms[1] ?? 'idle', overlays.state) }
    else setLamps(lights['case-packer#0'], ms[0] ?? 'idle', overlays.state)
    // overlays
    for (const id of ['filler', 'labeler', 'palletizer']) footprint[id][0].material.color.set(STATE_COLORS[st[id]?.state ?? 'idle'])
    footprint['case-packer-single'][0].material.color.set(STATE_COLORS[ms[0] ?? 'idle'])
    footprint['case-packer-parallel'].forEach((f, i) => f.material.color.set(STATE_COLORS[ms[i] ?? 'idle']))
    const seg = (up, down, q, cap) => { const us = st[up]?.state, ds = st[down]?.state; if (us === 'blocked' || (cap && q >= cap)) return 'blocked'; if (q === 0 && (ds === 'idle' || ds === 'starved')) return 'starved'; return 'flowing' }
    const segs = { 'filler-to-labeler': seg('filler', 'labeler', st.labeler?.queue ?? 0, 30), 'labeler-to-case-packer': seg('labeler', 'case-packer', st['case-packer']?.queue ?? 0, 40), 'case-packer-to-palletizer': seg('case-packer', 'palletizer', st.palletizer?.queue ?? 0, 24) }
    for (const [id, s] of Object.entries(segs)) { flow[id].mat.color.set(s === 'blocked' ? 0xe0a12e : s === 'starved' ? 0x8a949a : 0x3f9a63); flow[id].mat.opacity = s === 'starved' ? 0.45 : 0.9; flow[id].stop.visible = s === 'blocked' }
    updateLabels(frame, segs)
    viewer.invalidate()
    return segs
  }

  const NAMES = { filler: 'Filler', labeler: 'Labeler', 'case-packer': 'Case packer', palletizer: 'Palletizer' }
  const STATE_TXT = { busy: 'running', blocked: 'blocked', idle: 'starved', starved: 'starved', down: 'down' }
  function updateLabels(frame, segs) {
    for (const id of Object.keys(NAMES)) {
      if (!overlays.state) { viewer.removeLabel(id); continue }
      const s = frame.stations[id], ms = s?.machineStates ?? []
      const states = id === 'case-packer' && ms.length > 1 ? ms.map((m, i) => `<span class="dot ${m}"></span>${String.fromCharCode(65 + i)} ${STATE_TXT[m]}`).join(' · ') : `<span class="dot ${s?.state ?? 'idle'}"></span>${STATE_TXT[s?.state ?? 'idle']}`
      viewer.addLabel(id, `<b>${NAMES[id]}</b> ${states}`, labelPos[id], 'state')
    }
    for (const [id, s] of Object.entries(segs || {})) {
      if (!overlays.flow) { viewer.removeLabel(id); continue }
      const cap = LAYOUT.buffers[id].capacityTokens, q = id === 'filler-to-labeler' ? frame.stations.labeler?.queue : id === 'labeler-to-case-packer' ? frame.stations['case-packer']?.queue : frame.stations.palletizer?.queue
      viewer.addLabel(id, `${q ?? 0}/${cap} case-eq. · ${s === 'blocked' ? 'full, flow stopped' : s}`, labelPos[id], `flow ${s}`)
    }
    if (overlays.bottleneck && bottleneckId) viewer.addLabel('bottleneck', `Model bottleneck (whole run): <b>${NAMES[bottleneckId]}</b>`, [labelPos[bottleneckId][0], labelPos[bottleneckId][1] + 0.9, labelPos[bottleneckId][2]], 'bottleneck')
    else viewer.removeLabel('bottleneck')
  }

  function setBottleneck(id) {
    bottleneckId = id
    bottleneckRing.clear()
    if (!id) return
    const par = scenario === 'second-case-packer'
    const s = LAYOUT.stations[id]
    if (id === 'case-packer') outline(bottleneckRing, -1.2, par ? 0 : 0, 6.4, par ? 5.6 : 3.0)
    else outline(bottleneckRing, s.x, s.z, s.w + 1.0, s.d + 1.0)
  }

  function setOverlays(o) {
    overlays = { ...overlays, ...o }
    Object.values(footprint).flat().forEach((f) => { f.visible = overlays.state })
    Object.values(flow).forEach((f) => { f.group.visible = overlays.flow })
    bottleneckRing.visible = overlays.bottleneck
    if (lastFrame) applyFrame(lastFrame); else viewer.invalidate()
  }

  setScenario('baseline'); setOverlays({})
  return { root, cameras: CAMERAS, layout: LAYOUT, setScenario, applyFrame, setOverlays, setBottleneck }
}
