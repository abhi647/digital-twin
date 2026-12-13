// Locally built equipment meshes, real scale (1 unit = 1 m, y up).
// Static parts are merged per material (a machine costs a handful of draw calls);
// repeated parts (rollers, bottles, cartons, pallets, rack beams) are instanced.
const T = globalThis.THREE
const NO_CAST = new Set(['contact', 'markYellow', 'markWhite', 'markGreen', 'markRedWhite', 'jointDark', 'concrete', 'glass', 'film'])

export class Kit {
  constructor(M) { this.M = M; this.parts = new Map(); this.stack = [new T.Matrix4()] }
  get m() { return this.stack[this.stack.length - 1] }
  push(x = 0, y = 0, z = 0, ry = 0) { const m = new T.Matrix4().makeRotationY(ry); m.setPosition(x, y, z); this.stack.push(this.m.clone().multiply(m)); return this }
  pop() { this.stack.pop(); return this }
  add(mat, geom, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const local = new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(1, 1, 1))
    geom.applyMatrix4(this.m.clone().multiply(local))
    const g = geom.index ? geom.toNonIndexed() : geom
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k)
    if (!g.attributes.uv) g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
    if (!g.attributes.normal) g.computeVertexNormals()
    if (!this.parts.has(mat)) this.parts.set(mat, [])
    this.parts.get(mat).push(g)
    return this
  }
  // box with its BOTTOM at y0, centred on x/z
  box(mat, w, h, d, x, y0, z, ry = 0) { return this.add(mat, new T.BoxGeometry(w, h, d), x, y0 + h / 2, z, 0, ry, 0) }
  // UV-scaled box for tiling textures (1 texture unit per metre)
  tbox(mat, w, h, d, x, y0, z) { const g = new T.BoxGeometry(w, h, d); scaleBoxUV(g, w, h, d); return this.add(mat, g, x, y0 + h / 2, z) }
  cyl(mat, r, h, x, y0, z, seg = 20, axis = 'y', r2 = r) {
    const g = new T.CylinderGeometry(r, r2, h, seg)
    const rx = axis === 'z' ? Math.PI / 2 : 0, rz = axis === 'x' ? Math.PI / 2 : 0
    const cy = axis === 'y' ? y0 + h / 2 : y0
    return this.add(mat, g, x, cy, z, rx, 0, rz)
  }
  // instanced part placed in this kit's current local frame
  inst(inst, key, geom, mat, local) { inst.add(key, geom, mat, this.m.clone().multiply(local)); return this }
  plane(mat, w, d, x, y, z, ry = 0) { return this.add(mat, new T.PlaneGeometry(w, d), x, y, z, -Math.PI / 2, 0, ry) }
  contact(w, d, x, z, y = 0.004) { const g = new T.PlaneGeometry(w * 1.25, d * 1.25); return this.add('contact', g, x, y, z, -Math.PI / 2, 0, 0) }
  build(name = 'kit') {
    const group = new T.Group(); group.name = name
    for (const [mat, geoms] of this.parts) {
      const merged = T.BufferGeometryUtils.mergeGeometries(geoms, false)
      const mesh = new T.Mesh(merged, this.M[mat] || mat)
      mesh.name = `${name}:${mat}`
      mesh.castShadow = !NO_CAST.has(mat); mesh.receiveShadow = mat !== 'contact'
      if (mat === 'contact') mesh.renderOrder = 1
      if (mat === 'glass' || mat === 'film') mesh.renderOrder = 5
      group.add(mesh)
    }
    return group
  }
}

function scaleBoxUV(g, w, h, d) {
  const uv = g.attributes.uv, n = g.attributes.normal
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i))
    const [su, sv] = nx > 0.5 ? [d, h] : ny > 0.5 ? [w, d] : [w, h]
    uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv)
  }
}

/* --------------------------------------------------------- station groups */

// One machine = one group named `station:<engine id>` with its floor anchor (footprint centre,
// metres). Customer CAD (glTF/GLB) replaces a station by this name without touching the
// model-bound objects; see js/core/cad.js and assets/stations.json.
export function stationGroup(M, id, anchor, fn) {
  const k = new Kit(M), inst = new Instancer()
  fn(k, inst)
  const g = new T.Group(); g.name = `station:${id}`
  g.userData = { stationId: id, anchor: { x: anchor.x, z: anchor.z, ry: anchor.ry || 0 }, parametric: true }
  if (k.parts.size) g.add(k.build(`station:${id}`))
  inst.build(g)
  return g
}

/* ------------------------------------------------------------ instancing */

export class Instancer {
  constructor() { this.sets = new Map() }
  add(key, geom, mat, matrix) { if (!this.sets.has(key)) this.sets.set(key, { geom, mat, list: [] }); this.sets.get(key).list.push(matrix) }
  build(group, { cast = true } = {}) {
    for (const [key, s] of this.sets) {
      const im = new T.InstancedMesh(s.geom, s.mat, s.list.length)
      s.list.forEach((m, i) => im.setMatrixAt(i, m)); im.instanceMatrix.needsUpdate = true
      im.castShadow = cast; im.receiveShadow = true; im.name = `inst:${key}`
      im.computeBoundingSphere()
      group.add(im)
    }
  }
}
export const mat4 = (x, y, z, ry = 0, rx = 0, rz = 0, s = 1) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(s, s, s))

/* --------------------------------------------------------- shared geometry */

export const GEO = {}
export function sharedGeometry() {
  if (GEO.ready) return GEO
  // 330 ml long-neck bottle, 66 mm diameter, 230 mm tall (lathe profile)
  const p = [[0, 0], [0.031, 0], [0.033, 0.004], [0.033, 0.13], [0.03, 0.155], [0.016, 0.185], [0.0135, 0.215], [0.0145, 0.222], [0.0135, 0.23], [0, 0.23]].map(([x, y]) => new T.Vector2(x, y))
  GEO.bottle = new T.LatheGeometry(p, 10)
  GEO.crown = new T.CylinderGeometry(0.0145, 0.0145, 0.006, 10).translate(0, 0.231, 0)
  GEO.labelBand = new T.CylinderGeometry(0.0335, 0.0335, 0.075, 12, 1, true).translate(0, 0.075, 0)
  // 24 x 330 ml case: 400 x 270 x 245 mm corrugated shipper
  GEO.carton = new T.BoxGeometry(0.4, 0.245, 0.27).translate(0, 0.1225, 0)
  GEO.roller = new T.CylinderGeometry(0.025, 0.025, 1, 12).rotateX(Math.PI / 2) // unit length along z
  GEO.pallet = palletGeometry()
  GEO.unitBox = new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  GEO.ready = true
  return GEO
}

function palletGeometry() {
  // EUR pallet 1200 x 800 x 144 mm (long side along x)
  const parts = []
  const b = (w, h, d, x, y, z) => parts.push(new T.BoxGeometry(w, h, d).translate(x, y + h / 2, z))
  for (const z of [-0.345, -0.2, 0, 0.2, 0.345]) b(1.2, 0.022, z === 0 ? 0.145 : 0.1, 0, 0.122, z)
  for (const z of [-0.35, 0, 0.35]) b(1.2, 0.022, 0.145, 0, 0.1, z)
  for (const x of [-0.525, 0, 0.525]) for (const z of [-0.35, 0, 0.35]) b(x === 0 ? 0.145 : 0.15, 0.078, z === 0 ? 0.145 : 0.1, x, 0.022, z)
  for (const z of [-0.35, 0, 0.35]) b(1.2, 0.022, 0.1, 0, 0, z)
  return T.BufferGeometryUtils.mergeGeometries(parts.map((g) => g.toNonIndexed()))
}

/* ---------------------------------------------------------- equipment */

// Live-roller conveyor along +x from x0 to x1 at centre z; top of rollers at height y.
export function rollerConveyor(k, inst, M, { x0, x1, z, y = 0.85, width = 0.6, pitch = 0.1, frame = 'paintGrey', legs = 'paintGrey' }) {
  const L = x1 - x0, cx = (x0 + x1) / 2, G = sharedGeometry()
  for (const s of [-1, 1]) { k.box(frame, L, 0.16, 0.05, cx, y - 0.14, z + s * (width / 2 + 0.035)); k.box(frame, L, 0.02, 0.09, cx, y - 0.0, z + s * (width / 2 + 0.06)) }
  const nLeg = Math.max(2, Math.ceil(L / 1.6) + 1)
  for (let i = 0; i < nLeg; i++) {
    const x = x0 + 0.1 + (i * (L - 0.2)) / (nLeg - 1)
    for (const s of [-1, 1]) { k.box(legs, 0.05, y - 0.16, 0.05, x, 0, z + s * (width / 2 + 0.035)); k.box('plasticBlack', 0.1, 0.03, 0.1, x, 0, z + s * (width / 2 + 0.035)) }
    k.box(legs, 0.04, 0.04, width + 0.07, x, 0.25, z)
    k.box(legs, 0.04, 0.04, width + 0.07, x, y - 0.2, z)
  }
  k.box('plasticBlack', L, 0.1, 0.06, cx, y - 0.32, z - width / 2 - 0.05) // drive cable tray
  for (let x = x0 + pitch / 2; x < x1; x += pitch) k.inst(inst, 'roller', G.roller, M.stainlessDark, new T.Matrix4().compose(new T.Vector3(x, y - 0.025, z), new T.Quaternion(), new T.Vector3(1, 1, width)))
  k.contact(L, width + 0.2, cx, z)
}

// Slat/belt conveyor for bottles (stainless frame, guide rails) along +x.
export function bottleConveyor(k, { x0, x1, z, y = 1.0, width = 0.2, rails = true }) {
  const L = x1 - x0, cx = (x0 + x1) / 2
  k.box('rubber', L, 0.012, width, cx, y - 0.012, z)
  for (const s of [-1, 1]) {
    k.box('stainless', L, 0.11, 0.03, cx, y - 0.12, z + s * (width / 2 + 0.015))
    if (rails) for (const h of [0.07, 0.15]) { k.cyl('stainless', 0.008, L, cx, y + h, z + s * (width / 2 + 0.01), 8, 'x') }
  }
  const nLeg = Math.max(2, Math.ceil(L / 1.8) + 1)
  for (let i = 0; i < nLeg; i++) { const x = x0 + 0.08 + (i * (L - 0.16)) / (nLeg - 1); k.cyl('stainless', 0.025, y - 0.12, x, 0, z, 12); k.cyl('stainless', 0.045, 0.02, x, 0, z, 14); if (rails) for (const s of [-1, 1]) k.box('stainless', 0.02, 0.17, 0.02, x, y - 0.02, z + s * (width / 2 + 0.03)) }
  k.contact(L, width + 0.2, cx, z)
}

// Wide accumulation table: belt mat with stainless side rails, x0..x1, width w.
export function accumulationTable(k, { x0, x1, z, y = 1.0, width = 1.0 }) {
  const L = x1 - x0, cx = (x0 + x1) / 2
  k.box('rubber', L, 0.015, width, cx, y - 0.015, z)
  k.box('stainless', L, 0.14, width + 0.06, cx, y - 0.16, z)
  for (const s of [-1, 1]) { k.box('stainless', L, 0.16, 0.012, cx, y - 0.01, z + s * (width / 2 + 0.02)); k.cyl('stainless', 0.01, L, cx, y + 0.16, z + s * (width / 2 + 0.02), 8, 'x') }
  const nLeg = Math.max(2, Math.ceil(L / 1.5) + 1)
  for (let i = 0; i < nLeg; i++) { const x = x0 + 0.1 + (i * (L - 0.2)) / (nLeg - 1); for (const s of [-1, 1]) { k.cyl('stainless', 0.025, y - 0.16, x, 0, z + s * (width / 2 - 0.05), 12); k.cyl('stainless', 0.045, 0.02, x, 0, z + s * (width / 2 - 0.05), 14) } k.box('stainless', 0.04, 0.04, width - 0.1, x, 0.3, z) }
  k.box('paintGraphite', 0.35, 0.3, 0.25, x0 + 0.3, y - 0.48, z + width / 2 + 0.1) // gear motor
  k.contact(L, width + 0.2, cx, z)
}

// Machine guard: aluminium extrusion frame with polycarbonate (glass) or wire mesh infill.
// Runs from (x0,z0) to (x1,z1) in local coordinates, height h, panel width <= 1.4 m.
export function guardRun(k, x0, z0, x1, z1, h = 2.0, { infill = 'glass', frame = 'aluminium', base = 0, door = -1 } = {}) {
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 1.4)), ang = Math.atan2(-(z1 - z0), x1 - x0)
  const px = (t) => x0 + (x1 - x0) * t, pz = (t) => z0 + (z1 - z0) * t
  for (let i = 0; i <= n; i++) k.box(frame, 0.045, h - base, 0.045, px(i / n), base, pz(i / n))
  const pw = L / n
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n
    k.push(px(t), 0, pz(t), ang)
    k.box(frame, pw, 0.04, 0.045, 0, h - 0.04, 0); k.box(frame, pw, 0.04, 0.045, 0, base + 0.02, 0)
    if (infill === 'glass') k.add('glass', new T.BoxGeometry(pw - 0.05, h - base - 0.1, 0.008), 0, base + (h - base) / 2, 0)
    else k.add(infill, new T.PlaneGeometry(pw - 0.05, h - base - 0.1), 0, base + (h - base) / 2, 0)
    if (i === door) { k.box('plasticBlack', 0.03, 0.25, 0.05, pw / 2 - 0.12, base + (h - base) * 0.45, 0.04); k.box('paintYellow', 0.08, 0.12, 0.05, pw / 2 - 0.1, base + (h - base) * 0.62, 0.03) }
    k.pop()
  }
}

// Perimeter safety fence: yellow posts, black welded mesh panels 2.0 m.
export function fenceRun(k, x0, z0, x1, z1, { h = 2.0, gap = 0.1 } = {}) {
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 1.5)), ang = Math.atan2(-(z1 - z0), x1 - x0)
  for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; k.box('paintYellow', 0.06, h, 0.06, x, 0, z); k.box('paintYellow', 0.14, 0.01, 0.14, x, 0, z) }
  const pw = L / n
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; k.push(x0 + (x1 - x0) * t, 0, z0 + (z1 - z0) * t, ang); k.add('wireMesh', new T.PlaneGeometry(pw - 0.08, h - gap - 0.05), 0, gap + (h - gap) / 2, 0); k.box('blackSteel', pw - 0.08, 0.025, 0.025, 0, h - 0.04, 0); k.box('blackSteel', pw - 0.08, 0.025, 0.025, 0, gap, 0); k.pop() }
}

// Free-standing control cabinet (RAL 7035) with plinth, door seams, handle, vent, HMI optional.
export function controlCabinet(k, x, z, ry = 0, { w = 1.2, h = 2.0, d = 0.5, hmi = false } = {}) {
  k.push(x, 0, z, ry)
  k.box('plasticBlack', w, 0.1, d, 0, 0, 0)
  k.box('paintGrey', w, h - 0.1, d, 0, 0.1, 0)
  const doors = Math.max(1, Math.round(w / 0.6))
  for (let i = 1; i < doors; i++) k.box('paintGraphite', 0.006, h - 0.16, 0.004, -w / 2 + (i * w) / doors, 0.13, d / 2 + 0.001)
  for (let i = 0; i < doors; i++) { const cx = -w / 2 + (i + 0.5) * (w / doors); k.box('plasticBlack', 0.03, 0.16, 0.035, cx + w / doors / 2 - 0.07, h * 0.5, d / 2); k.box('paintGraphite', 0.22, 0.14, 0.01, cx, h - 0.5, d / 2 + 0.004); k.box('paintWhite', 0.12, 0.06, 0.004, cx, h - 0.25, d / 2 + 0.003) }
  k.box('paintGrey', w + 0.02, 0.04, d + 0.02, 0, h, 0)
  if (hmi) { k.box('paintGraphite', 0.42, 0.32, 0.06, 0, 1.25, d / 2 + 0.03); k.box('screen', 0.36, 0.24, 0.005, 0, 1.29, d / 2 + 0.061); k.box('markRedWhite', 0.04, 0.04, 0.03, 0.16, 1.27, d / 2 + 0.07) }
  k.contact(w, d, 0, 0)
  k.pop()
}

// Swing-arm HMI pendant beside a machine.
export function hmiPendant(k, x, y, z, ry = 0) {
  k.push(x, 0, z, ry)
  k.box('aluminium', 0.06, 0.06, 0.6, 0, y + 0.55, -0.3)
  k.box('paintGraphite', 0.4, 0.32, 0.08, 0, y + 0.2, -0.6)
  k.box('screen', 0.34, 0.22, 0.005, 0, y + 0.25, -0.6 + 0.042)
  k.box('markRedWhite', 0.04, 0.04, 0.03, 0.15, y + 0.23, -0.6 + 0.05)
  k.pop()
}

// Stack light (andon). Returns a group with per-machine lamp materials; light() sets the state.
export function stackLight(M, lamps, x, y, z) {
  const g = new T.Group(); g.position.set(x, y, z); g.name = 'stack-light'
  const pole = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 0.35, 8), M.aluminium); pole.position.y = 0.175; g.add(pole)
  const seg = new T.CylinderGeometry(0.035, 0.035, 0.075, 16)
  ;['green', 'amber', 'red'].forEach((c, i) => { const m = new T.Mesh(seg, lamps[c]); m.position.y = 0.39 + i * 0.08; g.add(m) })
  const cap = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 0.02, 16), M.plasticBlack); cap.position.y = 0.64; g.add(cap)
  g.traverse((o) => { o.castShadow = true })
  return g
}
export function setLamps(lamps, state, overlay) {
  // Real stack-light convention: green running, amber blocked/starved/waiting, red down.
  const on = { green: state === 'busy', amber: state === 'blocked' || state === 'starved' || state === 'idle', red: state === 'down' }
  const glow = overlay ? 2.4 : 1.2
  for (const c of ['green', 'amber', 'red']) { lamps[c].emissiveIntensity = on[c] ? glow : 0; lamps[c].opacity = on[c] ? 0.98 : 0.55; lamps[c].color.setHex(on[c] ? lamps[c].emissive.getHex() : 0x4a4d4f) }
}

// Static six-axis industrial robot (no motion planning, fixed pose), ~2.6 m reach class.
export function robotArm(k, x, z, ry = 0, { pose = 'park', base = 'paintGraphite', paint = 'paintRobot' } = {}) {
  k.push(x, 0, z, ry)
  k.box(base, 0.9, 0.5, 0.9, 0, 0, 0) // pedestal
  k.cyl(paint, 0.34, 0.25, 0, 0.5, 0, 24)
  k.cyl(paint, 0.3, 0.35, 0, 0.75, 0, 24)
  // shoulder
  k.box(paint, 0.45, 0.5, 0.55, 0.05, 1.0, 0)
  const a1 = pose === 'reach' ? -0.35 : -0.15, a2 = pose === 'reach' ? 1.1 : 1.5
  k.push(0.05, 1.3, 0, 0)
  const L1 = 1.15
  k.add(paint, new T.BoxGeometry(0.26, L1, 0.32), Math.sin(-a1) * L1 / 2, Math.cos(a1) * L1 / 2, 0, 0, 0, a1)
  const ex = Math.sin(-a1) * L1, ey = Math.cos(a1) * L1
  k.cyl('paintGraphite', 0.16, 0.42, ex, ey, 0, 20, 'z')
  const L2 = 1.25, b = a1 + a2
  k.add(paint, new T.BoxGeometry(0.2, L2, 0.24), ex + Math.sin(b) * L2 / 2, ey - Math.cos(b) * L2 / 2 + 0.0, 0, 0, 0, b + Math.PI)
  const wx = ex + Math.sin(b) * L2, wy = ey - Math.cos(b) * L2
  k.cyl('paintGraphite', 0.09, 0.22, wx, wy, 0, 16, 'z')
  // layer gripper (forks + clamp frame), hangs below the wrist
  k.box('aluminium', 0.08, 0.25, 0.08, wx, wy - 0.3, 0)
  k.box('blackSteel', 0.7, 0.06, 0.55, wx, wy - 0.36, 0)
  for (const s of [-1, 1]) k.box('aluminium', 0.04, 0.32, 0.5, wx + s * 0.33, wy - 0.68, 0)
  k.pop()
  k.contact(1.0, 1.0, 0, 0)
  k.pop()
}

// Column with yellow/black protection at the base (structural grid).
export function column(k, x, z, h = 9) {
  k.box('paintGrey', 0.3, h, 0.3, x, 0, z)
  k.box('paintYellow', 0.46, 1.0, 0.46, x, 0, z)
  for (let i = 0; i < 4; i++) k.box('plasticBlack', 0.47, 0.1, 0.47, x, 0.15 + i * 0.22, z)
}

// Painted floor line from (x0,z0) to (x1,z1), 100 mm wide.
export function floorLine(k, x0, z0, x1, z1, mat = 'markYellow', w = 0.1) {
  const L = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(-(z1 - z0), x1 - x0)
  k.push((x0 + x1) / 2, 0, (z0 + z1) / 2, ang); k.box(mat, L, 0.003, w, 0, 0.001, 0); k.pop()
}
export function floorRect(k, x0, z0, x1, z1, mat = 'markYellow', w = 0.08) { floorLine(k, x0, z0, x1, z0, mat, w); floorLine(k, x1, z0, x1, z1, mat, w); floorLine(k, x1, z1, x0, z1, mat, w); floorLine(k, x0, z1, x0, z0, mat, w) }
export function hatch(k, x0, z0, x1, z1, mat = 'markYellow', step = 0.5) { for (let x = x0; x < x1; x += step) { const xe = Math.min(x1, x + (z1 - z0)); floorLine(k, x, z0, xe, z0 + (xe - x), mat, 0.06) } }

// Floor with saw-cut joints every 6 m and a hall shell: back, left and right walls full height,
// front wall cut low (section view), columns on a 12 m grid, dock doors.
export function hall(k, { x0, x1, z0, z1, wallH = 9, grid = 12, doors = [], rightDoors = [] }) {
  k.tbox('concrete', x1 - x0, 0.1, z1 - z0, (x0 + x1) / 2, -0.1, (z0 + z1) / 2)
  // exterior yard in front of and around the hall, so wide views show ground instead of the void
  k.box('asphalt', x1 - x0 + 60, 0.05, 40, (x0 + x1) / 2, -0.07, z1 + 20.2)
  k.box('paintGrey', x1 - x0 + 0.6, 0.12, 0.3, (x0 + x1) / 2, -0.03, z1 + 0.3)
  for (let x = Math.ceil(x0 / 3) * 3; x < x1; x += 3) k.box('paintWhite', 0.12, 0.003, 4.8, x, -0.02, z1 + 4)
  for (let x = Math.ceil(x0 / 6) * 6; x < x1; x += 6) k.box('jointDark', 0.006, 0.002, z1 - z0, x, 0, (z0 + z1) / 2)
  for (let z = Math.ceil(z0 / 6) * 6; z < z1; z += 6) k.box('jointDark', x1 - x0, 0.002, 0.006, (x0 + x1) / 2, 0, z)
  k.tbox('wall', x1 - x0, wallH, 0.15, (x0 + x1) / 2, 0, z0 - 0.08)
  k.tbox('wall', 0.15, wallH, z1 - z0, x0 - 0.08, 0, (z0 + z1) / 2)
  k.tbox('wall', 0.15, wallH, z1 - z0, x1 + 0.08, 0, (z0 + z1) / 2)
  k.box('paintGrey', x1 - x0 + 0.3, 0.6, 0.18, (x0 + x1) / 2, 0, z1 + 0.06) // front wall, cut at the plinth
  k.box('paintGrey', x1 - x0, 0.6, 0.18, (x0 + x1) / 2, 0, z0 - 0.06)
  k.box('paintGrey', 0.18, 0.6, z1 - z0, x0 - 0.06, 0, (z0 + z1) / 2)
  k.box('paintGrey', 0.18, 0.6, z1 - z0, x1 + 0.06, 0, (z0 + z1) / 2)
  for (const d of doors) { k.box('paintGraphite', d.w + 0.3, d.h + 0.2, 0.08, d.x, 0, z0 + 0.02); k.box('steelZinc', d.w, d.h, 0.06, d.x, 0, z0 + 0.05); for (let y = 0.3; y < d.h; y += 0.3) k.box('paintGraphite', d.w, 0.012, 0.004, d.x, y, z0 + 0.081); k.box('markYellow', d.w + 0.4, 0.003, 0.12, d.x, 0.001, z0 + 0.6) }
  for (const d of rightDoors) { k.box('paintGraphite', 0.08, d.h + 0.2, d.w + 0.3, x1 - 0.02, 0, d.z); k.box('steelZinc', 0.06, d.h, d.w, x1 - 0.05, 0, d.z); for (let y = 0.3; y < d.h; y += 0.3) k.box('paintGraphite', 0.004, 0.012, d.w, x1 - 0.081, y, d.z) }
  for (let x = Math.ceil(x0 / grid) * grid; x <= x1; x += grid) column(k, x, z0 + 0.35, wallH)
}

// Roof structure seen only from inside: trusses, purlins, deck and LED high-bays.
export function roof(k, { x0, x1, z0, z1, h = 9, grid = 12 }) {
  k.box('paintWhite', x1 - x0, 0.05, z1 - z0, (x0 + x1) / 2, h + 0.9, (z0 + z1) / 2)
  for (let x = Math.ceil(x0 / grid) * grid; x <= x1; x += grid) { k.box('paintGrey', 0.25, 0.9, z1 - z0, x, h, (z0 + z1) / 2) }
  for (let z = z0 + 1.5; z < z1; z += 3) k.box('paintGrey', x1 - x0, 0.18, 0.12, (x0 + x1) / 2, h + 0.7, z)
  for (let x = x0 + 3; x < x1; x += 6) for (let z = z0 + 3; z < z1; z += 6) { k.box('aluminium', 0.5, 0.08, 0.5, x, h - 0.6, z); k.box('lampPanel', 0.42, 0.01, 0.42, x, h - 0.61, z); k.box('aluminium', 0.01, 0.6, 0.01, x, h - 0.55, z) }
}

// Selective pallet racking bay run along x: uprights every 2.8 m, beam levels, depth 1.1 m.
export function rackRun(k, inst, M, { x0, bays, z, levels = [0, 1.6, 3.2, 4.8], depth = 1.1, bayW = 2.8, loads = true, seed = 1, pickFace = false }) {
  const G = sharedGeometry()
  let s = seed
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  for (let b = 0; b <= bays; b++) { const x = x0 + b * bayW; for (const dz of [-depth / 2, depth / 2]) { k.box('paintOrange', 0.09, 6.2, 0.07, x, 0, z + dz); k.box('steelZinc', 0.16, 0.01, 0.12, x, 0, z + dz) } for (let y = 0.3; y < 6; y += 0.9) k.box('steelZinc', 0.04, 0.04, depth, x, y, z) ; k.box('paintYellow', 0.2, 0.4, 0.2, x, 0, z + depth / 2 + 0.12) }
  for (let b = 0; b < bays; b++) {
    const cx = x0 + (b + 0.5) * bayW
    for (const y of levels) {
      if (y > 0) for (const dz of [-depth / 2, depth / 2]) k.box('paintOrange', bayW - 0.09, 0.12, 0.05, cx, y - 0.12, z + dz)
      if (!loads) continue
      for (const off of [-0.65, 0.65]) {
        if (pickFace && y === 0) continue
        if (rnd() < 0.12) continue
        k.inst(inst, 'pallet', G.pallet, M.wood, mat4(cx + off, y, z, Math.PI / 2))
        const h = 0.8 + rnd() * 0.5
        const shrink = rnd() < 0.5; k.inst(inst, shrink ? 'loadShrink' : 'loadCarton', G.unitBox, shrink ? M.goodsShrink : M.cardboardPlain, new T.Matrix4().compose(new T.Vector3(cx + off, y + 0.144, z), new T.Quaternion(), new T.Vector3(0.78, h, 1.08)))
      }
    }
    if (pickFace) { // ground-level carton-flow pick face with labelled lanes
      k.box('steelZinc', bayW - 0.2, 0.05, depth, cx, 0.85, z); k.box('steelZinc', bayW - 0.2, 0.05, depth, cx, 1.35, z)
      for (const y of [0.9, 1.4]) for (let i = 0; i < 6; i++) { const x = cx - bayW / 2 + 0.35 + i * 0.42; k.box(i % 2 ? 'cardboardPlain' : 'toteBlue', 0.36, 0.26, depth - 0.1, x, y, z) }
      k.box('paintWhite', bayW - 0.3, 0.06, 0.01, cx, 0.78, z + depth / 2 + 0.01)
    }
  }
}
