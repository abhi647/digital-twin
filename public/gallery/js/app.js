// Gallery UI. The 3D viewer is optional: model output drives the panel and counters
// whether or not WebGL is present. Viewer code is lazy-loaded on demand.
import { SCENES, hms, clockAt } from './scenes/registry.js'
import { apiAvailable, loadApiRun, runInBrowser, runViaApi, SCENARIOS as PACK } from './adapters/packaging.js'

const $ = (s) => document.querySelector(s)
const params = new URLSearchParams(location.search)
if (params.get('embed') === '1') document.body.classList.add('embed')

const S = { sceneId: null, def: null, data: null, ctrl: null, viewer: null, scene: null, t: 0, playing: false, overlays: { state: false, flow: false, bottleneck: false }, cam: 'overview', want3d: params.get('autoload') === '1', lowspec: params.get('quality') === 'low', api: false, loadSeq: 0 }
window.__gallery = S // read-only hook for the e2e test

let webgl = null
async function hasWebGL() { if (webgl == null) { const { webglAvailable } = await import('./core/webgl.js'); webgl = webglAvailable() } return webgl }

function loadThree() {
  if (globalThis.THREE) return Promise.resolve()
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = '../vendor/three.bundle.js'; s.onload = res; s.onerror = () => rej(new Error('three.js failed to load')); document.head.appendChild(s) })
}

async function selectScene(id, { keepTime = false } = {}) {
  const seq = ++S.loadSeq
  stop()
  S.sceneId = id; S.def = SCENES[id]
  document.querySelectorAll('[data-scene]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.scene === id)))
  const u = new URL(location.href); u.searchParams.set('scene', id); history.replaceState(null, '', u)
  disposeViewer()
  $('#poster-note').textContent = 'Still rendered from the shipped scene. The viewer loads on demand.'
  $('#poster').src = S.def.poster; $('#poster').alt = `Still rendered from the shipped ${S.def.title} scene`; $('#poster').hidden = false
  $('#kind').textContent = S.def.kind; $('#title').textContent = S.def.title; $('#subtitle').textContent = S.def.subtitle; $('#caption').textContent = S.def.caption
  $('#clock-note').textContent = S.def.playback
  renderCams()
  S.data = await S.def.load()
  if (seq !== S.loadSeq) return
  if (id === 'beverage' && params.get('run')) await openRunById(params.get('run'), true)
  S.ctrl = S.def.controller(null, S.data)
  renderScenarios(); S.ctrl.setScenario(S.def.defaultScenario)
  const dur = S.def.duration(S.data); const seek = $('#seek'); seek.max = dur; seek.step = S.def.step
  S.t = keepTime ? Math.min(S.t, dur) : Number(params.get('t') ?? S.def.defaultT)
  renderStatic()
  $('#run-panel').hidden = id !== 'beverage'
  if (id === 'beverage') renderRunForm()
  await setupStageMode()
  if (S.want3d && (await hasWebGL())) await load3D()
  update()
}

async function setupStageMode() {
  const ok = await hasWebGL()
  $('#poster-cta').hidden = !ok
  document.querySelector('.fallback-note')?.remove()
  if (!ok) {
    const n = document.createElement('div'); n.className = 'fallback-note'; n.id = 'fallback'
    n.innerHTML = `<b>3D needs WebGL, which this browser has not made available.</b> The image is a still rendered from the shipped scene. The replay counters, scenario results and captions alongside come from the same model output.`
    $('#stage').appendChild(n)
    document.querySelectorAll('.cams button,.ovs input').forEach((e) => { e.disabled = true })
  }
}

async function load3D() {
  if (S.viewer) return
  const seq = S.loadSeq
  $('#load3d').disabled = true; $('#loading').hidden = false
  let viewer = null
  try {
    await loadThree()
    const [{ createViewer, defaultQuality }, mod] = await Promise.all([import('./core/viewer.js'), S.def.module()])
    if (seq !== S.loadSeq) return
    viewer = createViewer($('#stage'), { quality: S.lowspec ? 'low' : defaultQuality(), onContextLost })
    const scene = mod.build(viewer)
    const cad = await import('./core/cad.js'), warnings = []
    const manifest = await cad.loadStationManifest(cad.manifestUrl(new URL('./', location.href).href, params.get('stations'))).catch((e) => { warnings.push(e.message); return { models: [] } })
    S.cad = await cad.applyStationModels(scene.root, S.sceneId, manifest, { baseUrl: new URL('assets/', location.href).href, onWarning: (w) => { console.warn(w); warnings.push(w) } })
    if (seq !== S.loadSeq) { viewer.dispose(); return }
    S.cadWarnings = warnings
    S.viewer = viewer; S.scene = scene; S.want3d = true
    S.ctrl = S.def.controller(scene, S.data)
    S.ctrl.setScenario(currentScenario())
    scene.setOverlays(S.overlays)
    viewer.setPreset(S.def.cameras[S.cam] || S.def.cameras.overview)
    $('#poster').hidden = true; $('#poster-cta').hidden = true
    document.querySelectorAll('.cams button,.ovs input').forEach((e) => { e.disabled = false })
    renderStatic(); update()
  } catch (e) {
    console.error(e); viewer?.dispose(); S.viewer = null; S.scene = null; S.ctrl = S.def.controller(null, S.data); S.ctrl.setScenario(currentScenario())
    $('#poster').hidden = false; $('#poster-cta').hidden = false
    $('#poster-note').textContent = `3D viewer failed to load (${e.message}). The still and all results are unaffected; try again or use Low-spec.`
  }
  finally { $('#loading').hidden = true; $('#load3d').disabled = false }
}

function onContextLost() {
  disposeViewer(); S.ctrl = S.def.controller(null, S.data); S.ctrl.setScenario(currentScenario()); update()
  $('#poster').hidden = false; $('#poster-note').textContent = 'The graphics context was lost (GPU reset or memory pressure). Results are unaffected; load the 3D viewer again, or switch on Low-spec.'
}

function disposeViewer() { S.cad = null; S.cadWarnings = null; if (S.viewer) { S.viewer.dispose(); S.viewer = null; S.scene = null } $('#poster-cta').hidden = false }

function currentScenario() { return document.querySelector('input[name=scenario]:checked')?.value || S.def.defaultScenario }

function renderCams() {
  const box = document.querySelector('.cams'); box.innerHTML = ''
  if (!S.def.cameras[S.cam]) S.cam = 'overview'
  for (const [id, c] of Object.entries(S.def.cameras)) {
    const b = document.createElement('button'); b.textContent = c.label; b.dataset.cam = id; b.setAttribute('aria-pressed', String(id === S.cam))
    b.onclick = async () => { S.cam = id; document.querySelectorAll('.cams button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.cam === id))); if (!S.viewer) await load3D(); S.viewer?.setPreset(c) }
    box.appendChild(b)
  }
}

function renderScenarios() {
  const box = $('#scenarios'); box.innerHTML = ''
  for (const s of S.def.scenarios(S.data)) {
    const l = document.createElement('label')
    l.innerHTML = `<input type="radio" name="scenario" value="${s.id}" ${s.id === S.def.defaultScenario ? 'checked' : ''}> <span>${s.label}<br><small>${s.change}</small></span>`
    l.querySelector('input').onchange = () => { S.ctrl.setScenario(s.id); renderStatic(); update() }
    box.appendChild(l)
  }
}

function renderStatic() {
  const p = S.def.panel, c = S.ctrl
  $('#batch-label').textContent = p.batchLabel(c)
  $('#batch').innerHTML = p.batch(c)
  $('#inputs').innerHTML = p.inputs(c).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')
  $('#downloads').innerHTML = p.downloads(c)
  $('#replay-label').textContent = p.replayLabel(c)
  const badges = [`<span>${S.def.kind}</span>`, '<span>Synthetic data</span>', `<span>${S.def.playback}</span>`]
  if (S.sceneId === 'beverage') { const ov = Object.keys(S.data.results.baseline.effectiveInputs?.overrides ?? {}); if (ov.length) badges.push(`<span class="warn">Overrides: ${ov.join(', ')}</span>`); if (S.data.source !== 'saved') badges.push(`<span>${S.data.source === 'api' ? 'Results API runs' : 'Run in this browser'}</span>`) }
  const esc = (x) => String(x).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)
  if (S.viewer && S.cad?.length) badges.push(`<span class="cad" title="${esc(S.cad.map((c) => `${c.stationId}: ${c.glb}`).join('; '))}">Customer CAD: ${esc(S.cad.map((c) => c.stationId).join(', '))}</span>`)
  if (S.viewer && S.cadWarnings?.length) badges.push(`<span class="warn" title="${esc(S.cadWarnings.join(' '))}">CAD not applied: ${S.cadWarnings.length}</span>`)
  $('#badge').innerHTML = badges.join('')
}

function chartSvg(spec, t, dur) {
  const W = 340, H = 150, L = 34, B = 18, all = spec.series.flatMap((s) => s.points.map((p) => p[1])).concat(spec.target ?? 0)
  const ymax = Math.max(1, ...all) * 1.05, x = (v) => L + (v / dur) * (W - L - 6), y = (v) => H - B - (v / ymax) * (H - B - 8)
  const colors = ['#1f5f8b', '#c0761a', '#3f9a63']
  const step = (pts) => { let d = ''; let prev = null; for (const [tt, v] of pts) { if (tt > dur) break; d += prev == null ? `M${x(tt)},${y(v)}` : `H${x(tt)}V${y(v)}`; prev = v } return d + `H${x(dur)}` }
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => `<text x="${x(f * dur)}" y="${H - 4}" font-size="9" text-anchor="middle" fill="#5f6a71">${Math.round((f * dur) / 3600)}h</text>`).join('')
  const yt = [0, 0.5, 1].map((f) => `<text x="${L - 4}" y="${y(f * ymax / 1.05) + 3}" font-size="9" text-anchor="end" fill="#5f6a71">${Math.round((f * ymax) / 1.05).toLocaleString('en-GB')}</text><line x1="${L}" x2="${W - 6}" y1="${y(f * ymax / 1.05)}" y2="${y(f * ymax / 1.05)}" stroke="#e3e7e9"/>`).join('')
  const tgt = spec.target ? `<line x1="${L}" x2="${W - 6}" y1="${y(spec.target)}" y2="${y(spec.target)}" stroke="#d2493a" stroke-dasharray="4 3"/><text x="${W - 8}" y="${y(spec.target) - 3}" font-size="9" text-anchor="end" fill="#d2493a">target</text>` : ''
  const mk = spec.marker ? `<line x1="${x(spec.marker)}" x2="${x(spec.marker)}" y1="8" y2="${H - B}" stroke="#d2493a" stroke-dasharray="4 3"/><text x="${x(spec.marker) + 3}" y="16" font-size="9" fill="#d2493a">${spec.markerLabel}</text>` : ''
  const lines = spec.series.map((s, i) => `<path d="${step(s.points)}" fill="none" stroke="${colors[i]}" stroke-width="${s.id === S.ctrl.scenarioId ? 2.4 : 1.3}" opacity="${s.id === S.ctrl.scenarioId ? 1 : 0.75}"/>`).join('')
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${spec.yLabel}">${yt}${ticks}${tgt}${mk}${lines}<line x1="${x(t)}" x2="${x(t)}" y1="6" y2="${H - B}" stroke="#1c2226"/></svg><div class="legend">${spec.series.map((s, i) => `<span><i style="background:${colors[i]}"></i>${s.label}</span>`).join('')}<span>${spec.yLabel}</span></div>`
}

function update() {
  if (!S.ctrl) return
  const frame = S.ctrl.seek(S.t)
  $('#seek').value = S.t
  $('#clock').textContent = hms(S.t)
  $('#clock-note').textContent = `${clockAt(S.def.clockStart, S.t)} · ${S.def.playback}`
  $('#replay').innerHTML = S.def.panel.replay(frame, S.ctrl).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')
  $('#chart').innerHTML = chartSvg(S.def.panel.series(S.ctrl), S.t, S.def.duration(S.data))
}

/* ------------------------------------------------------------ transport */
let raf = 0, last = 0
function play() { if (S.playing) return stop(); if (S.t >= Number($('#seek').max)) S.t = 0; S.playing = true; $('#play').textContent = '❚❚'; $('#play').setAttribute('aria-label', 'Pause'); last = performance.now(); raf = requestAnimationFrame(tick) }
function stop() { S.playing = false; cancelAnimationFrame(raf); $('#play').textContent = '▶'; $('#play').setAttribute('aria-label', 'Play') }
function tick(now) {
  const dt = Math.min(0.25, (now - last) / 1000); last = now
  const max = Number($('#seek').max), step = S.def.step
  const next = Math.min(max, S.t + dt * Number($('#speed').value))
  const snapped = Math.floor(next / step) * step
  S.t = next >= max ? max : snapped === Math.floor(S.t / step) * step ? next : snapped
  update()
  if (S.t >= max) return stop()
  raf = requestAnimationFrame(tick)
}
$('#play').onclick = play
$('#reset').onclick = () => { stop(); S.t = 0; update() }
$('#seek').oninput = (e) => { S.t = Number(e.target.value); update() }
document.querySelectorAll('[data-scene]').forEach((b) => { b.onclick = () => selectScene(b.dataset.scene) })
document.querySelectorAll('[data-ov]').forEach((i) => { i.onchange = async () => { S.overlays[i.dataset.ov] = i.checked; if (!S.viewer) await load3D(); S.scene?.setOverlays(S.overlays); update() } })
$('#load3d').onclick = () => { S.want3d = true; load3D() }
$('#lowspec').checked = S.lowspec
$('#lowspec').onchange = async () => { S.lowspec = $('#lowspec').checked; if (S.viewer) { disposeViewer(); await load3D() } }

/* --------------------------------------------------------- interactive A */
function renderRunForm() {
  const r = S.data.results.baseline, ov = r.effectiveInputs?.overrides ?? {}
  const f = $('#run-form')
  f.innerHTML = `<p class="small muted">Runs all three scenarios with the same horizon, target, seed set and shared overrides. Scenario changes (filler 3.6 s; two packers) stay fixed.</p>
  <div class="run-grid">
    <label>Shift hours<input id="r-hours" type="number" min="1" max="24" step="1" value="${r.simulatedHorizon.value}"></label>
    <label>Target good cases<input id="r-target" type="number" min="1" max="20000" value="${r.summary.targetGoodCases}"></label>
    <label>Seeds (from 101)<input id="r-seeds" type="number" min="1" max="30" value="${r.seeds.length}"></label>
    <label>Replay seed<input id="r-replay" type="number" min="101" max="130" value="${S.ctrl.trace?.seed ?? 101}"></label>
    <label>Filler→labeler buffer<input id="r-b1" type="number" min="1" max="500" placeholder="30" value="${ov.labeler?.bufferCases ?? ''}"></label>
    <label>Labeler→packer buffer<input id="r-b2" type="number" min="1" max="500" placeholder="40" value="${ov['case-packer']?.bufferCases ?? ''}"></label>
    <label>Packer→palletizer buffer<input id="r-b3" type="number" min="1" max="500" placeholder="24" value="${ov.palletizer?.bufferCases ?? ''}"></label>
    <label>Labeler s/case-eq.<input id="r-lct" type="number" min="0.5" max="60" step="0.1" placeholder="5.0" value="${ov.labeler?.cycleTimeSeconds ?? ''}"></label>
  </div>
  <div class="run-actions"><button class="primary" id="r-run">Run in this browser</button><button class="secondary" id="r-api" ${S.api ? '' : 'hidden'}>Run via results API</button><button class="secondary" id="r-saved">Reset to saved runs</button></div>
  <div class="run-actions" ${S.api ? '' : 'hidden'}><input id="r-id" placeholder="Open an API run by ID" style="flex:1;padding:6px;border:1px solid #bfc6ca;border-radius:4px"><button class="secondary" id="r-open">Open</button></div>
  <p id="r-status" class="small muted" role="status"></p>`
  $('#r-run').onclick = () => rerun('browser')
  $('#r-api') && ($('#r-api').onclick = () => rerun('api'))
  $('#r-saved').onclick = async () => { S.data = await SCENES.beverage.load(); applyData() }
  $('#r-open') && ($('#r-open').onclick = () => openRunById($('#r-id').value.trim()))
}

function sharedInputs() {
  const n = (id) => ($(id).value === '' ? null : Number($(id).value))
  const overrides = {}
  const set = (st, k, v) => { if (v != null) (overrides[st] ||= {})[k] = v }
  set('labeler', 'bufferCases', n('#r-b1')); set('case-packer', 'bufferCases', n('#r-b2')); set('palletizer', 'bufferCases', n('#r-b3')); set('labeler', 'cycleTimeSeconds', n('#r-lct'))
  const seeds = Array.from({ length: Math.max(1, Math.min(30, n('#r-seeds') ?? 30)) }, (_, i) => 101 + i)
  return { horizonHours: n('#r-hours'), targetGoodCases: n('#r-target'), seeds, overrides, replaySeed: Math.min(seeds.at(-1), Math.max(101, n('#r-replay') ?? 101)) }
}

async function rerun(where) {
  const status = (m) => { $('#r-status').textContent = m }
  try {
    const shared = sharedInputs(); status('Running…')
    if (where === 'api') { const { replaySeed, ...input } = shared; S.data = await runViaApi(input, status, replaySeed); for (const r of Object.values(S.data.results)) r.effectiveInputs = { ...input, overrides: input.overrides } }
    else S.data = await runInBrowser(shared, status)
    applyData(); status(`Done: ${Object.values(S.data.results).map((r) => `${r.scenarioId} median ${r.summary.medianGoodCases}`).join(' · ')}`)
  } catch (e) { status(`Error: ${e.message}`) }
}

async function openRunById(id, initial = false) {
  try {
    const r = await loadApiRun(id, { replaySeed: 101 })
    S.data = { ...S.data, source: 'api', results: { ...S.data.results, [r.scenarioId]: r } }
    if (!initial) { applyData(); document.querySelector(`input[name=scenario][value="${r.scenarioId}"]`).checked = true; S.ctrl.setScenario(r.scenarioId); renderStatic(); update() }
    S.openedRun = id
  } catch (e) { const st = $('#r-status'); if (st) st.textContent = `Could not open run ${id}: ${e.message}`; else console.error(e) }
}

function applyData() {
  const sc = currentScenario()
  S.ctrl = S.def.controller(S.scene, S.data); S.ctrl.setScenario(sc)
  S.t = Math.min(S.t, S.def.duration(S.data)); $('#seek').max = S.def.duration(S.data)
  renderStatic(); renderRunForm(); update()
}

S.api = await apiAvailable()
selectScene(SCENES[params.get('scene')] ? params.get('scene') : 'beverage')
