// Physically based material library. All textures are generated locally on a canvas
// (no downloaded image assets), capped by the active texture budget.
const T = globalThis.THREE

export const TEXTURE_BUDGET = { high: 1024, medium: 512, low: 256 }

function canvas(size) { const c = document.createElement('canvas'); c.width = c.height = size; return [c, c.getContext('2d')] }
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
function tex(c, { repeat = [1, 1], srgb = false, aniso = 4 } = {}) { const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = aniso; if (srgb) t.colorSpace = T.SRGBColorSpace; return t }

function concreteMaps(size) {
  // Power-floated concrete slab: one tile = one 6 m joint bay, so repetition hides in the saw cuts.
  const [c, g] = canvas(size), r = rng(7)
  g.fillStyle = '#a19f99'; g.fillRect(0, 0, size, size)
  for (let i = 0; i < 180; i++) { const x = r() * size, y = r() * size, rad = (0.05 + r() * 0.2) * size; const gr = g.createRadialGradient(x, y, 0, x, y, rad); const v = 150 + (r() - 0.5) * 40; gr.addColorStop(0, `rgba(${v},${v - 2},${v - 5},0.045)`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2) }
  const img = g.getImageData(0, 0, size, size), d = img.data
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 9; d[i] += n; d[i + 1] += n; d[i + 2] += n }
  g.putImageData(img, 0, 0)
  g.globalAlpha = 0.035; g.strokeStyle = '#000'; g.lineWidth = 2
  for (let i = 0; i < 30; i++) { g.beginPath(); const x = r() * size, y = r() * size; g.arc(x, y, size * (0.15 + r() * 0.35), r() * 6, r() * 6 + 0.7); g.stroke() }
  g.globalAlpha = 1
  const [rc, rg] = canvas(size / 2)
  rg.drawImage(c, 0, 0, size / 2, size / 2); const ri = rg.getImageData(0, 0, size / 2, size / 2), rd = ri.data
  for (let i = 0; i < rd.length; i += 4) { const v = 215 + (rd[i] - 160) * 1.6; rd[i] = rd[i + 1] = rd[i + 2] = Math.max(160, Math.min(255, v)) }
  rg.putImageData(ri, 0, 0)
  return { map: tex(c, { repeat: [1, 1], srgb: true, aniso: 8 }), roughnessMap: tex(rc, { aniso: 8 }) }
}

function brushedRoughness(size) {
  const [c, g] = canvas(size), r = rng(3)
  g.fillStyle = 'rgb(84,84,84)'; g.fillRect(0, 0, size, size)
  for (let i = 0; i < size * 3; i++) { const y = r() * size, v = 70 + r() * 40; g.strokeStyle = `rgba(${v},${v},${v},0.55)`; g.lineWidth = r() * 1.4 + 0.3; g.beginPath(); g.moveTo(0, y); g.lineTo(size, y + (r() - 0.5) * 3); g.stroke() }
  return tex(c, { repeat: [2, 2] })
}

function cardboardMap(size) {
  const [c, g] = canvas(size), r = rng(11)
  g.fillStyle = '#b48a5c'; g.fillRect(0, 0, size, size)
  const img = g.getImageData(0, 0, size, size), d = img.data
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 14; d[i] += n; d[i + 1] += n * 0.9; d[i + 2] += n * 0.7 }
  g.putImageData(img, 0, 0)
  // flute shading and a tape strip across the top seam
  g.globalAlpha = 0.06; g.fillStyle = '#000'; for (let x = 0; x < size; x += size / 64) g.fillRect(x, 0, size / 160, size)
  g.globalAlpha = 0.55; g.fillStyle = '#c9a874'; g.fillRect(0, size * 0.44, size, size * 0.12)
  g.globalAlpha = 0.9; g.fillStyle = '#e9e4da'; g.fillRect(size * 0.08, size * 0.66, size * 0.28, size * 0.14) // shipping label
  g.fillStyle = '#2a2a2a'; for (let i = 0; i < 9; i++) g.fillRect(size * (0.1 + i * 0.025), size * 0.69, size * 0.012, size * 0.08)
  g.globalAlpha = 1
  return tex(c, { srgb: true })
}

function meshAlpha(size, cells = 24) {
  const [c, g] = canvas(size)
  g.fillStyle = '#000'; g.fillRect(0, 0, size, size); g.strokeStyle = '#fff'; g.lineWidth = Math.max(1.5, size / cells / 7)
  for (let i = 0; i <= cells; i++) { const p = (i / cells) * size; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, size); g.stroke(); g.beginPath(); g.moveTo(0, p); g.lineTo(size, p); g.stroke() }
  return tex(c)
}

function wallPanelMap(size) {
  const [c, g] = canvas(size)
  g.fillStyle = '#dcdedd'; g.fillRect(0, 0, size, size)
  for (let x = 0; x < size; x += size / 8) { g.fillStyle = 'rgba(0,0,0,0.07)'; g.fillRect(x, 0, size / 80, size); g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x + size / 80, 0, size / 120, size) }
  g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, size - 2, size, 2)
  return tex(c, { srgb: true })
}

function labelBandMap(size) {
  const [c, g] = canvas(size)
  g.fillStyle = '#e8e2d2'; g.fillRect(0, 0, size, size)
  g.fillStyle = '#a3262a'; g.fillRect(0, size * 0.18, size, size * 0.3)
  g.fillStyle = '#e8e2d2'; for (let i = 0; i < 4; i++) g.fillRect(size * (0.05 + i * 0.25), size * 0.26, size * 0.12, size * 0.12)
  g.fillStyle = '#23304a'; g.fillRect(0, size * 0.62, size, size * 0.08)
  return tex(c, { srgb: true })
}

function screenMap(size) {
  const [c, g] = canvas(size)
  g.fillStyle = '#16232c'; g.fillRect(0, 0, size, size)
  g.fillStyle = '#2b4c5c'; g.fillRect(size * 0.05, size * 0.06, size * 0.9, size * 0.12)
  g.fillStyle = '#3b6e5a'; for (let i = 0; i < 4; i++) g.fillRect(size * (0.06 + i * 0.23), size * 0.28, size * 0.19, size * 0.3)
  g.fillStyle = '#5e7480'; for (let i = 0; i < 6; i++) g.fillRect(size * 0.06, size * (0.66 + i * 0.05), size * (0.3 + (i % 3) * 0.15), size * 0.02)
  return tex(c, { srgb: true })
}

export function createMaterials(quality = 'high') {
  const S = TEXTURE_BUDGET[quality] || 512
  const std = (o) => new T.MeshStandardMaterial(o)
  const concrete = concreteMaps(S)
  const brushed = brushedRoughness(Math.min(S, 512))
  const box = cardboardMap(Math.min(S, 256))
  const meshA = meshAlpha(Math.min(S, 256))
  const M = {
    concrete: std({ color: 0xcfcdc7, map: concrete.map, roughnessMap: concrete.roughnessMap, roughness: 0.92, metalness: 0 }),
    jointDark: std({ color: 0x4a4946, roughness: 0.95 }),
    asphalt: std({ color: 0x6d7073, roughness: 0.97 }),
    markYellow: std({ color: 0xd9a400, roughness: 0.55 }),
    markWhite: std({ color: 0xe9e8e2, roughness: 0.55 }),
    markGreen: std({ color: 0x3f8a55, roughness: 0.6 }),
    markRedWhite: std({ color: 0xb8322d, roughness: 0.55 }),
    stainless: std({ color: 0xc9ccce, metalness: 1, roughness: 0.32, roughnessMap: brushed }),
    stainlessDark: std({ color: 0x9da2a6, metalness: 1, roughness: 0.42, roughnessMap: brushed }),
    aluminium: std({ color: 0xbfc4c8, metalness: 0.9, roughness: 0.38 }),
    paintGrey: std({ color: 0xc4c5c0, roughness: 0.5 }), // RAL 7035
    paintBlue: std({ color: 0x24507c, roughness: 0.42 }), // machine frame blue
    paintGraphite: std({ color: 0x3a3e42, roughness: 0.5 }),
    paintWhite: std({ color: 0xe8e8e4, roughness: 0.45 }),
    paintYellow: std({ color: 0xe3ad0c, roughness: 0.45 }), // RAL 1003 guard posts
    paintOrange: std({ color: 0xd66a1f, roughness: 0.45 }), // racking uprights
    paintRobot: std({ color: 0xd9822b, roughness: 0.4 }),
    paintGreenGrey: std({ color: 0x5f6b63, roughness: 0.55 }),
    rubber: std({ color: 0x1c1e20, roughness: 0.88 }),
    plasticBlack: std({ color: 0x232527, roughness: 0.55 }),
    plasticBlue: std({ color: 0x2c5d8f, roughness: 0.5 }),
    plasticGrey: std({ color: 0x8d9296, roughness: 0.55 }),
    cardboard: std({ color: 0xffffff, map: box, roughness: 0.9 }),
    cardboardPlain: std({ color: 0xb48a5c, roughness: 0.92 }),
    wood: std({ color: 0xb59266, roughness: 0.88 }),
    film: new T.MeshStandardMaterial({ color: 0xe9eef0, roughness: 0.25, transparent: true, opacity: 0.35, depthWrite: false }),
    glass: new T.MeshPhysicalMaterial({ color: 0xe4eef2, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.14, depthWrite: false, side: T.DoubleSide, envMapIntensity: 1.6, clearcoat: 1, clearcoatRoughness: 0.05 }),
    wireMesh: std({ color: 0x2c2e30, roughness: 0.5, metalness: 0.4, alphaMap: meshA, alphaTest: 0.5, side: T.DoubleSide }),
    wireMeshYellow: std({ color: 0xd8a611, roughness: 0.5, alphaMap: meshA, alphaTest: 0.5, side: T.DoubleSide }),
    bottleGlass: new T.MeshPhysicalMaterial({ color: 0x2f5b3b, roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.4 }),
    crown: std({ color: 0xb9babb, metalness: 0.9, roughness: 0.3 }),
    label: std({ color: 0xffffff, map: labelBandMap(Math.min(S, 256)), roughness: 0.6 }),
    wall: std({ color: 0xc9cccc, map: wallPanelMap(Math.min(S, 512)), roughness: 0.8 }),
    screen: new T.MeshStandardMaterial({ color: 0xffffff, map: screenMap(Math.min(S, 256)), emissive: 0xffffff, emissiveMap: null, emissiveIntensity: 0.0, roughness: 0.25 }),
    contact: new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false, map: contactShadowMap(128) }),
    lensOff: std({ color: 0x55585a, roughness: 0.3 }),
    steelZinc: std({ color: 0xa8adb0, metalness: 0.8, roughness: 0.45 }),
    blackSteel: std({ color: 0x26282a, metalness: 0.3, roughness: 0.55 }),
    tyre: std({ color: 0x18191a, roughness: 0.8 }),
    toteBlue: std({ color: 0x2f6aa3, roughness: 0.55 }),
    toteGrey: std({ color: 0x6c7378, roughness: 0.55 }),
    goodsWhite: std({ color: 0xe6e3dc, roughness: 0.8 }),
    goodsShrink: std({ color: 0xd9dde0, roughness: 0.35, transparent: true, opacity: 0.85 }),
    casting: std({ color: 0x8e9396, metalness: 0.85, roughness: 0.5 }),
    lampPanel: new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6e8, emissiveIntensity: 1.6, roughness: 0.4 }),
    copper: std({ color: 0xb06a3c, metalness: 1, roughness: 0.35 }),
  }
  M.screen.emissiveMap = M.screen.map; M.screen.emissiveIntensity = 0.55
  M.concrete.map.repeat.set(1 / 6, 1 / 6); M.concrete.roughnessMap.repeat.set(1 / 6, 1 / 6)
  return M
}

function contactShadowMap(size) {
  const [c, g] = canvas(size)
  const gr = g.createRadialGradient(size / 2, size / 2, size * 0.1, size / 2, size / 2, size / 2)
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = gr; g.fillRect(0, 0, size, size)
  const t = new T.CanvasTexture(c); return t
}

// State lamp materials are per machine so one machine's state never leaks to another.
export function lampSet() {
  const mk = (c) => new T.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0, roughness: 0.3, transparent: true, opacity: 0.92 })
  return { red: mk(0xd23a2c), amber: mk(0xf0a020), green: mk(0x2fb35b) }
}
export const STATE_COLORS = { busy: '#3f9a63', blocked: '#e0a12e', starved: '#8a949a', idle: '#8a949a', down: '#d2493a' }
