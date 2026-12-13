import { createViewer } from './core/viewer.js'
import { SCENES } from './scenes/registry.js'

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()))
export async function renderStill(el, params) {
  const def = SCENES[params.get('scene') || 'beverage']
  const viewer = createViewer(el, { quality: params.get('quality') || 'high', preserveDrawingBuffer: true })
  const t0 = performance.now()
  const scene = (await def.module()).build(viewer)
  const data = await def.load()
  const ctrl = def.controller(scene, data)
  ctrl.setScenario(params.get('scenario') || def.defaultScenario)
  const ov = (params.get('overlays') || '').split(',')
  scene.setOverlays({ state: ov.includes('state'), flow: ov.includes('flow'), bottleneck: ov.includes('bottleneck') })
  const frame = ctrl.seek(Number(params.get('t') ?? def.defaultT))
  viewer.setPreset(def.cameras[params.get('cam') || 'overview'])
  await nextFrame(); await nextFrame(); viewer.renderNow()
  return { frame: { t: frame.t, good: frame.good }, stats: viewer.stats(), buildMs: Math.round(performance.now() - t0) }
}
