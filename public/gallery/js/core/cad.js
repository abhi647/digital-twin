// Replace parametric stations with customer CAD (glTF/GLB) listed in a station-model manifest.
// Only the static machine geometry changes. Model-bound objects (bottles, cartons, totes, units,
// stack lights, overlays) and every number in the panel still come from the simulation, so a
// swapped model can never change results.
//
// Manifest (default assets/stations.json, or ?stations=<same-origin path>):
//   { "models": [ { "scene": "beverage", "stationId": "case-packer", "glb": "models/x.glb",
//       "offset": [0, 0, 0], "rotationYDeg": 0, "scale": 1, "units": "m" } ] }
// The GLB origin is placed on the station anchor (footprint centre on the floor, metres, Y up).
import { loadGLTF } from './glb.js'

const UNIT = { m: 1, cm: 0.01, mm: 0.001, in: 0.0254, ft: 0.3048 }

export async function loadStationManifest(url) {
  const r = await fetch(url, { cache: 'no-cache' })
  if (r.status === 404) return { models: [] }
  if (!r.ok) throw new Error(`station manifest ${url}: HTTP ${r.status}`)
  const m = await r.json()
  if (!Array.isArray(m.models)) throw new Error('station manifest: "models" must be an array')
  return m
}

export function stationGroups(root, stationId) {
  const out = []; root.traverse((o) => { if (o.name === `station:${stationId}` && o.userData.parametric) out.push(o) }); return out
}

export async function applyStationModels(root, sceneId, manifest, { baseUrl, onWarning = () => {} } = {}) {
  const THREE = globalThis.THREE, report = []
  for (const e of manifest.models.filter((m) => m.scene === sceneId)) {
    try {
      if (!e.stationId || !e.glb) throw new Error('entry needs stationId and glb')
      const groups = stationGroups(root, e.stationId)
      if (!groups.length) throw new Error(`no station "${e.stationId}" in scene ${sceneId}`)
      const { scene: model, stats } = await loadGLTF(new URL(e.glb, baseUrl).href)
      const s = (e.scale ?? 1) * (UNIT[e.units || 'm'] ?? NaN)
      if (!Number.isFinite(s) || s <= 0) throw new Error(`bad scale/units for ${e.stationId}`)
      const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).multiplyScalar(s)
      const longest = Math.max(size.x, size.y, size.z)
      if (!(longest > 0.05 && longest < 60)) throw new Error(`${e.glb} measures ${longest.toFixed(3)} m after scaling; check "units" (glTF is metres)`)
      for (const g of groups) {
        const a = g.userData.anchor, o = e.offset || [0, 0, 0], inst = model.clone(true)
        inst.name = `cad:${e.stationId}`; inst.userData = { stationId: e.stationId, source: e.glb, cad: true }
        inst.scale.setScalar(s)
        inst.rotation.y = a.ry + ((e.rotationYDeg || 0) * Math.PI) / 180
        inst.position.set(a.x + o[0], o[1], a.z + o[2])
        for (const c of g.children) c.visible = false
        g.add(inst)
        g.userData.replacedBy = e.glb
      }
      report.push({ stationId: e.stationId, glb: e.glb, placements: groups.length, triangles: stats.triangles, sizeMetres: size.toArray().map((v) => +v.toFixed(3)) })
    } catch (err) { onWarning(`Customer model for ${e.stationId || '?'} not used (${err.message}); showing the parametric station.`) }
  }
  return report
}

// Same-origin, relative paths only: the manifest URL comes from the page address.
export function manifestUrl(galleryBase, param) {
  const u = new URL(param || 'assets/stations.json', galleryBase)
  if (u.origin !== new URL(galleryBase).origin) throw new Error('station manifest must be same-origin')
  return u.href
}
