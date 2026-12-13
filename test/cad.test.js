import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
await import('../public/vendor/three.bundle.js')
const T = globalThis.THREE
globalThis.createImageBitmap ??= async () => ({ width: 8, height: 8, close() {} }) // Node has no image decoder
const { parseGLTF, parseGLBContainer } = await import('../public/gallery/js/core/glb.js')
const { applyStationModels } = await import('../public/gallery/js/core/cad.js')

const bytes = fs.readFileSync(new URL('../public/gallery/assets/models/sample-case-packer.glb', import.meta.url))
const ab = () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)

test('GLB loader reads the sample customer model at metre scale', async () => {
  const { scene, stats } = await parseGLTF(ab())
  assert.equal(stats.materials, 2); assert.equal(stats.images, 1); assert.ok(stats.triangles > 100)
  assert.ok(scene.getObjectByName('infeed-hood'))
  const size = new T.Box3().setFromObject(scene).getSize(new T.Vector3())
  assert.ok(size.x > 5 && size.x < 6 && Math.abs(size.z - 2) < 0.01, size.toArray().join())
})

test('GLB loader refuses required extensions instead of drawing garbage', async () => {
  const { json } = parseGLBContainer(ab())
  json.extensionsRequired = ['KHR_draco_mesh_compression']
  await assert.rejects(parseGLTF(new TextEncoder().encode(JSON.stringify(json)).buffer), /KHR_draco_mesh_compression/)
})

function fakeScene() {
  const root = new T.Group()
  for (const z of [-1.6, 1.6]) { const g = new T.Group(); g.name = 'station:case-packer'; g.userData = { stationId: 'case-packer', anchor: { x: -1.2, z, ry: 0 }, parametric: true }; g.add(new T.Mesh(new T.BoxGeometry(1, 1, 1))); root.add(g) }
  return root
}
const withFetch = async (fn) => { const f = globalThis.fetch; globalThis.fetch = async () => new Response(bytes); try { return await fn() } finally { globalThis.fetch = f } }

test('station swap places CAD on every anchor and hides the parametric geometry', async () => {
  const root = fakeScene(), warnings = []
  const report = await withFetch(() => applyStationModels(root, 'beverage', { models: [{ scene: 'beverage', stationId: 'case-packer', glb: 'models/x.glb', offset: [0.1, 0, 0] }] }, { baseUrl: 'http://x/assets/', onWarning: (w) => warnings.push(w) }))
  assert.deepEqual(warnings, [])
  assert.equal(report[0].placements, 2)
  const cads = []; root.traverse((o) => { if (o.userData.cad) cads.push(o) })
  assert.equal(cads.length, 2)
  assert.deepEqual(cads.map((c) => [+c.position.x.toFixed(2), c.position.z]), [[-1.1, -1.6], [-1.1, 1.6]])
  for (const g of root.children) assert.equal(g.children.filter((c) => c.visible).length, 1)
})

test('station swap rejects unknown stations and unit mistakes, keeping the parametric model', async () => {
  const root = fakeScene(), warnings = []
  await withFetch(() => applyStationModels(root, 'beverage', { models: [
    { scene: 'beverage', stationId: 'nope', glb: 'a.glb' },
    { scene: 'beverage', stationId: 'case-packer', glb: 'a.glb', units: 'm', scale: 1000 },
    { scene: 'warehouse', stationId: 'case-packer', glb: 'a.glb' },
  ] }, { baseUrl: 'http://x/assets/', onWarning: (w) => warnings.push(w) }))
  assert.equal(warnings.length, 2); assert.match(warnings[0], /no station "nope"/); assert.match(warnings[1], /check "units"/)
  let cad = 0; root.traverse((o) => { if (o.userData.cad) cad++ }); assert.equal(cad, 0)
})
