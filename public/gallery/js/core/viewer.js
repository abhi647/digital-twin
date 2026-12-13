// Renderer, lighting, cameras and on-demand rendering. Knows nothing about any
// simulation: scenes hand it meshes, camera presets and labels. Camera changes only
// change pixels, never model state (the gallery e2e test asserts this).
import { createMaterials } from './materials.js'

const T = globalThis.THREE

export const QUALITY = {
  high: { dpr: 2, shadows: 4096, ao: true, antialias: true },
  medium: { dpr: 1.5, shadows: 2048, ao: false, antialias: true },
  low: { dpr: 1, shadows: 0, ao: false, antialias: false },
}

export function defaultQuality() {
  const q = new URLSearchParams(location.search).get('quality')
  if (q && QUALITY[q]) return q
  const coarse = matchMedia('(pointer: coarse)').matches || innerWidth < 820
  return coarse ? 'medium' : 'high'
}

export { webglAvailable } from './webgl.js'

export function createViewer(container, { quality = defaultQuality(), preserveDrawingBuffer = false, onContextLost = null } = {}) {
  const Q = QUALITY[quality]
  const renderer = new T.WebGLRenderer({ antialias: Q.antialias, preserveDrawingBuffer, powerPreference: 'high-performance' })
  // A lost GPU context (driver reset, tab backgrounded on mobile, memory pressure) hands control back to the page.
  renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!disposed) onContextLost?.() }) // dispose() also loses the context: ignore that one
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Q.dpr))
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.toneMapping = T.NeutralToneMapping
  renderer.toneMappingExposure = 0.92
  renderer.shadowMap.enabled = Q.shadows > 0
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.domElement.className = 'viewer-canvas'
  renderer.info.autoReset = false
  container.appendChild(renderer.domElement)

  const scene = new T.Scene()
  scene.background = new T.Color(0xd4d8db)
  const pmrem = new T.PMREMGenerator(renderer)
  const envRT = pmrem.fromScene(new T.RoomEnvironment(), 0.04)
  scene.environment = envRT.texture
  scene.environmentIntensity = 0.4

  // Restrained, overcast-skylight look: soft key from the roof lights plus sky fill.
  const hemi = new T.HemisphereLight(0xeef2f5, 0x5d5b57, 0.45)
  scene.add(hemi)
  const key = new T.DirectionalLight(0xfff6ea, 2.3)
  key.position.set(-18, 30, 14)
  key.castShadow = Q.shadows > 0
  if (Q.shadows) { key.shadow.mapSize.set(Q.shadows, Q.shadows); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.025; key.shadow.radius = 3 }
  scene.add(key, key.target)
  const fill = new T.DirectionalLight(0xdfe8f0, 0.45); fill.position.set(20, 14, -12); scene.add(fill)

  const M = createMaterials(quality)
  const persp = new T.PerspectiveCamera(38, 1, 0.1, 400)
  const ortho = new T.OrthographicCamera(-10, 10, 10, -10, 0.1, 400)
  let camera = persp
  let controls = makeControls(camera)
  let composer = null
  const labels = new Map()
  const labelLayer = document.createElement('div'); labelLayer.className = 'label-layer'; container.appendChild(labelLayer)
  let beforeRender = null, lastInfo = { calls: 0, triangles: 0 }, dirty = true, disposed = false, raf = 0, orthoSpan = 40, onRender = null

  function makeControls(cam) {
    const c = new T.OrbitControls(cam, renderer.domElement)
    c.enableDamping = false; c.maxPolarAngle = Math.PI * 0.495; c.minDistance = 2; c.maxDistance = 140; c.screenSpacePanning = true
    c.addEventListener('change', invalidate)
    return c
  }
  function setupComposer() {
    if (!Q.ao) return
    const size = renderer.getDrawingBufferSize(new T.Vector2())
    const rt = new T.WebGLRenderTarget(size.x, size.y, { type: T.HalfFloatType, samples: 4 })
    composer = new T.EffectComposer(renderer, rt)
    composer.addPass(new T.RenderPass(scene, camera))
    const ao = new T.GTAOPass(scene, camera, size.x, size.y)
    ao.output = T.GTAOPass.OUTPUT.Default
    ao.blendIntensity = 0.85
    ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 12 })
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 })
    composer.addPass(ao)
    composer.addPass(new T.OutputPass())
  }
  function resize() {
    const w = Math.max(1, container.clientWidth), h = Math.max(1, container.clientHeight)
    renderer.setSize(w, h, false)
    persp.aspect = w / h; persp.updateProjectionMatrix()
    const half = orthoSpan / 2; ortho.left = -half; ortho.right = half; ortho.top = half * (h / w); ortho.bottom = -half * (h / w); ortho.updateProjectionMatrix()
    if (composer) { composer.dispose?.(); composer = null }
    setupComposer()
    invalidate()
  }
  const ro = new ResizeObserver(resize); ro.observe(container)

  function setPreset(p) {
    if (p.type === 'ortho') {
      orthoSpan = p.span; camera = ortho
      ortho.position.set(p.center[0], 80, p.center[1] + 0.001); ortho.up.set(0, 0, -1); ortho.lookAt(p.center[0], 0, p.center[1])
    } else {
      camera = persp; persp.up.set(0, 1, 0); persp.fov = p.fov || 38
      persp.position.set(...p.position)
    }
    controls.dispose(); controls = makeControls(camera)
    controls.enableRotate = p.type !== 'ortho'
    controls.target.set(...(p.type === 'ortho' ? [p.center[0], 0, p.center[1]] : p.target))
    controls.update()
    resize()
  }

  function addLabel(id, html, pos, cls = '') {
    let el = labels.get(id)?.el
    if (!el) { el = document.createElement('div'); labelLayer.appendChild(el) }
    el.className = `scene-label ${cls}`; el.innerHTML = html
    labels.set(id, { el, pos: new T.Vector3(...pos) }); invalidate()
    return el
  }
  function removeLabel(id) { const l = labels.get(id); if (l) { l.el.remove(); labels.delete(id) } }
  function placeLabels() {
    const w = container.clientWidth, h = container.clientHeight, v = new T.Vector3()
    for (const { el, pos } of labels.values()) {
      if (el.hidden) continue
      v.copy(pos).project(camera)
      const vis = v.z < 1 && v.x > -1.05 && v.x < 1.05 && v.y > -1.05 && v.y < 1.05
      el.style.visibility = vis ? 'visible' : 'hidden'
      el.style.transform = `translate(-50%,-100%) translate(${((v.x + 1) / 2) * w}px,${((1 - v.y) / 2) * h}px)`
    }
  }

  function invalidate() { dirty = true; if (!raf && !disposed) raf = requestAnimationFrame(frame) }
  function frame() {
    raf = 0
    if (!dirty || disposed) return
    dirty = false
    renderer.info.reset()
    beforeRender?.(camera)
    if (composer) { composer.passes[0].camera = camera; composer.passes[1].camera = camera; composer.render() } else renderer.render(scene, camera)
    lastInfo = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }
    placeLabels()
    onRender?.()
  }
  function renderNow() { dirty = true; if (raf) { cancelAnimationFrame(raf); raf = 0 } frame() }

  function fitShadow(box) {
    const c = box.getCenter(new T.Vector3()), s = box.getSize(new T.Vector3())
    const r = Math.max(s.x, s.z) * 0.6
    const cam = key.shadow.camera; cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r; cam.near = 1; cam.far = 120; cam.updateProjectionMatrix()
    key.target.position.copy(c); key.position.copy(c).add(new T.Vector3(-18, 30, 14))
  }

  function dispose() {
    disposed = true; cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); composer?.dispose?.()
    scene.traverse((o) => { o.geometry?.dispose?.() })
    Object.values(M).forEach((m) => { m.map?.dispose?.(); m.roughnessMap?.dispose?.(); m.alphaMap?.dispose?.(); m.dispose?.() })
    envRT.dispose(); pmrem.dispose(); renderer.dispose(); renderer.forceContextLoss?.()
    renderer.domElement.remove(); labelLayer.remove()
  }

  return {
    T, scene, M, renderer, quality,
    get camera() { return camera }, get controls() { return controls },
    setPreset, addLabel, removeLabel, labels, invalidate, renderNow, fitShadow, dispose,
    set onRender(fn) { onRender = fn }, set beforeRender(fn) { beforeRender = fn },
    stats() { const i = renderer.info; return { ...lastInfo, geometries: i.memory.geometries, textures: i.memory.textures } },
  }
}
