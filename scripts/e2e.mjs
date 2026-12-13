#!/usr/bin/env node
// End-to-end check of the real local entry point (src/server.js -> /gallery/) in Chromium.
//   node scripts/e2e.mjs            starts a throwaway server, writes review/screenshots and review/asset-sizes.json
// Covers: poster-first lazy load, scene switching, camera presets (metrics unchanged), overlays,
// transport (play/pause/reset/seek), scenario comparison, regression values (seed 101 baseline:
// blocked labeler sample at 750 s, 3,707 good cases in viewer, JSON and CSV), browser runs,
// results-API run opened by ID, no-WebGL fallback, low-spec mode, mobile layout, asset sizes.
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
const require = createRequire(import.meta.url)
const pw = require('playwright'), { devices } = pw
const BROWSER = process.env.BROWSER || 'chromium' // chromium | firefox | webkit
const engine = pw[BROWSER]; if (!engine) throw new Error(`unknown BROWSER ${BROWSER}`)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const shots = path.join(root, BROWSER === 'chromium' ? 'review/screenshots' : `review/screenshots-${BROWSER}`); fs.mkdirSync(shots, { recursive: true })
const port = 3400 + Math.floor(Math.random() * 400), base = `http://127.0.0.1:${port}`
fs.mkdirSync(path.join(root, 'data'), { recursive: true }) // absent in a fresh checkout
const dataDir = fs.mkdtempSync(path.join(root, 'data/e2e-'))
const server = spawn(process.execPath, ['src/server.js'], { cwd: root, env: { ...process.env, PORT: String(port), TWIN_DATA_DIR: dataDir }, stdio: 'ignore' })
await new Promise((r) => setTimeout(r, 900))

const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`) }
const CI = !!process.env.CI // CI runners render WebGL in software on slow shared CPUs: 1x pixels, longer waits
const T_OUT = CI ? 180000 : 30000, DSF = CI ? 1 : 2
const browser = await engine.launch(Object.assign({
  chromium: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  firefox: { firefoxUserPrefs: { 'webgl.force-enabled': true, 'webgl.disabled': false } }, // software WebGL when headless without a GPU
  webkit: {},
}[BROWSER], process.env.HEADED ? { headless: false } : {})) // HEADED=1 under xvfb-run: Firefox gets WebGL only when headed on Linux
const MOBILE = { chromium: devices['Pixel 7'], webkit: devices['iPhone 14'], firefox: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 } }[BROWSER]
if (CI) MOBILE.deviceScaleFactor = 1
const MOBILE_NAME = { chromium: 'pixel7', webkit: 'iphone14', firefox: 'narrow390' }[BROWSER]
const shot = (page, name, opts = {}) => page.screenshot({ path: path.join(shots, `${name}.jpg`), type: 'jpeg', quality: 82, ...opts })

async function open(url, ctxOpts = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: DSF }) {
  const ctx = await browser.newContext(ctxOpts), page = await ctx.newPage()
  page.setDefaultTimeout(T_OUT)
  const errors = [], requests = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('requestfinished', (r) => { const u = new URL(r.url()); requests.push(u.pathname + (u.pathname.startsWith('/api/') ? u.search : '')) })
  await page.goto(base + url)
  await page.waitForFunction(() => window.__gallery?.ctrl && document.querySelector('#replay dt'), null, { timeout: 60000 })
  return { ctx, page, errors, requests }
}
const waitViewer = (page) => page.waitForFunction(() => window.__gallery?.viewer && !document.querySelector('#loading:not([hidden])'), null, { timeout: T_OUT * 3 })
const replayText = (page) => page.$eval('#replay', (e) => e.innerText)
const kv = async (page, key) => page.$$eval('#replay dt', (dts, k) => { const i = dts.findIndex((d) => d.textContent === k); return i < 0 ? null : dts[i].nextElementSibling.innerText }, key)
const seek = (page, t) => page.$eval('#seek', (e, v) => { e.value = v; e.dispatchEvent(new Event('input')) }, t)
const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
const gz = (p) => { const b = fs.readFileSync(p); return { raw: b.length, gzip: zlib.gzipSync(b, { level: 9 }).length, brotli: zlib.brotliCompressSync(b).length } }
const fileFor = (u0) => { const u = u0.endsWith('/') ? u0 + 'index.html' : u0; const rel = u.startsWith('/gallery/') || u.startsWith('/vendor/') || u.startsWith('/engine/') ? path.join(root, 'public', u) : null; return rel && fs.existsSync(rel) && fs.statSync(rel).isFile() ? rel : null }
const sizes = {}
function measure(label, requests) { const files = [...new Set(requests)].map(fileFor).filter(Boolean); const per = files.map((f) => ({ file: path.relative(root, f), ...gz(f) })); const tot = per.reduce((a, x) => ({ raw: a.raw + x.raw, gzip: a.gzip + x.gzip, brotli: a.brotli + x.brotli }), { raw: 0, gzip: 0, brotli: 0 }); sizes[label] = { total: tot, files: per }; return tot }

let gl = null
try {
  /* ---------- A: desktop, poster first, lazy viewer ---------- */
  const A = await open('/gallery/?scene=beverage')
  gl = await A.page.evaluate(() => { const c = document.createElement('canvas'); const g = c.getContext('webgl2') || c.getContext('webgl'); return g ? (g.getParameter(g.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? g.RENDERER) || 'webgl') : null })
  check(`WebGL available in ${BROWSER}`, !!gl, gl || 'no WebGL context: 3D checks cannot run in this browser')
  if (!gl) throw new Error(`${BROWSER} exposes no WebGL here; only the no-WebGL fallback could be tested`)
  await A.page.waitForFunction(() => document.querySelector('#poster').complete && document.querySelector('#poster').naturalWidth > 0)
  check('poster shown before viewer', !(await A.page.evaluate(() => !!window.THREE)) && !A.requests.some((r) => r.includes('three.bundle')), 'three.js not requested on first view')
  measure('first-view-poster-only (all scenes share this shell)', A.requests)
  await shot(A.page, 'desktop-1440-A-poster-first')
  const reqBefore = A.requests.length
  await A.page.click('#load3d'); await waitViewer(A.page); await settle(A.page)
  check('viewer lazy-loads on demand', A.requests.slice(reqBefore).some((r) => r.includes('three.bundle')))
  measure('A beverage: first 3D view', A.requests)
  // regression: seed 101 baseline, blocked labeler at 750 s, 3,707 at the end
  await seek(A.page, 750); await settle(A.page)
  const lab750 = await kv(A.page, 'Labeler'), buf750 = await kv(A.page, 'Labeler → packer buffer')
  check('seed 101 baseline: labeler blocked at 750 s (sampled)', /blocked/.test(lab750), `${lab750}; buffer ${buf750}`)
  const frame749 = await A.page.evaluate(() => window.__gallery.ctrl.seek(749).t)
  check('sampled playback holds previous 30 s sample', frame749 === 720, `t=749 shows sample ${frame749}`)
  await seek(A.page, 28800); await settle(A.page)
  const endGood = await kv(A.page, 'Good cases so far')
  const json = await (await fetch(`${base}/gallery/data/beverage/baseline.json`)).json()
  const csv = await (await fetch(`${base}/gallery/data/beverage/baseline.csv`)).text()
  const csvRow = csv.split('\n').find((l) => l.split(',')[3] === '101')
  check('viewer, saved JSON and CSV agree on 3,707 good cases', endGood === '3,707' && json.perSeed.find((p) => p.seed === 101).goodCases === 3707 && csvRow?.split(',')[4] === '3707', `viewer ${endGood}; csv ${csvRow}`)
  const scene3dCount = await A.page.evaluate(() => { const r = window.__gallery.scene.root; return r.getObjectByName('model-bound').children.find((m) => m.isInstancedMesh && m.userData.bufferId === 'labeler-to-case-packer')?.count })
  await seek(A.page, 750); await settle(A.page)
  const bottles750 = await A.page.evaluate(() => window.__gallery.scene.root.getObjectByName('model-bound').children.find((m) => m.isInstancedMesh && m.userData.bufferId === 'labeler-to-case-packer').count)
  check('scene buffer bound to model queue (24 bottles per case-eq.)', bottles750 === 40 * 24, `labeler-to-case-packer instances ${bottles750} at 750 s; ${scene3dCount} at end`)
  // camera presets never change metrics
  const before = { replay: await replayText(A.page), batch: await A.page.$eval('#batch', (e) => e.innerHTML), frame: JSON.stringify(await A.page.evaluate(() => window.__gallery.ctrl.seek(750))) }
  for (const cam of ['floor', 'top', 'packer', 'overview']) { await A.page.click(`.cams button[data-cam=${cam}]`); await settle(A.page); if (cam === 'packer') await shot(A.page, 'desktop-1440-A-casepacker-closeup') }
  const after = { replay: await replayText(A.page), batch: await A.page.$eval('#batch', (e) => e.innerHTML), frame: JSON.stringify(await A.page.evaluate(() => window.__gallery.ctrl.seek(750))) }
  check('camera presets do not change metrics', before.replay === after.replay && before.batch === after.batch && before.frame === after.frame)
  // overlays
  for (const ov of ['state', 'flow', 'bottleneck']) await A.page.check(`[data-ov=${ov}]`)
  await settle(A.page)
  const labels = await A.page.$$eval('.scene-label', (e) => e.map((x) => x.innerText))
  check('overlays show model state, flow and bottleneck', labels.some((l) => /Labeler.*blocked/.test(l)) && labels.some((l) => /40\/40/.test(l)) && labels.some((l) => /bottleneck/i.test(l)), labels.join(' | '))
  await shot(A.page, 'desktop-1440-A-overview-overlays-t750')
  const afterOv = await replayText(A.page)
  check('overlays do not change metrics', afterOv === after.replay)
  // scenario comparison: both packers rendered in the parallel scenario
  await A.page.check('input[name=scenario][value=second-case-packer]'); await seek(A.page, 28800); await settle(A.page)
  const par = await A.page.evaluate(() => ({ par: window.__gallery.scene.root.getObjectByName('packer-parallel').visible, single: window.__gallery.scene.root.getObjectByName('packer-single').visible, packers: window.__gallery.scene.root.getObjectByName('packer-parallel').children[0].children.length }))
  const parGood = await kv(A.page, 'Good cases so far'), parJson = (await (await fetch(`${base}/gallery/data/beverage/second-case-packer.json`)).json()).perSeed.find((p) => p.seed === 101).goodCases
  check('parallel scenario renders two packers and matches its run', par.par && !par.single && parGood === parJson.toLocaleString('en-GB'), `viewer ${parGood}, JSON ${parJson}`)
  const cmp = await A.page.$eval('#batch', (e) => e.innerText)
  check('side-by-side batch table has all three scenarios', /Baseline/.test(cmp) && /Faster filler/.test(cmp) && /Second case packer/.test(cmp))
  await A.page.click('.cams button[data-cam=packer]'); await settle(A.page)
  await shot(A.page, 'desktop-1440-A-parallel-packers')
  await A.page.click('.cams button[data-cam=overview]')
  // transport
  await A.page.check('input[name=scenario][value=baseline]'); await A.page.click('#reset'); await settle(A.page)
  const t0 = await A.page.evaluate(() => window.__gallery.t)
  await A.page.click('#play'); await A.page.waitForTimeout(1500); await A.page.$eval('#play', (b) => b.click())
  const t1 = await A.page.evaluate(() => window.__gallery.t)
  await A.page.click('#reset'); const t2 = await A.page.evaluate(() => window.__gallery.t)
  check('play, pause and reset', t0 === 0 && t1 > 0 && t2 === 0, `t after play ${t1}`)
  // interactive: run in this browser with a visible override, same seed set across scenarios
  await A.page.fill('#r-seeds', '3'); await A.page.fill('#r-b2', '60'); await A.page.click('#r-run')
  await A.page.waitForFunction(() => /Done|Error/.test(document.querySelector('#r-status')?.textContent || ''), null, { timeout: 120000 })
  const status = await A.page.$eval('#r-status', (e) => e.textContent), badge = await A.page.$eval('#badge', (e) => e.innerText), inputs = await A.page.$eval('#inputs', (e) => e.innerText)
  check('browser run with override: visible and comparable', /Done/.test(status) && /Overrides/.test(badge) && /bufferCases=60/.test(inputs) && /Same inputs across scenarios\s+yes/.test(inputs), status)
  await A.page.click('#r-saved'); await A.page.waitForTimeout(300)
  // browser engine equals saved run for seed 101 with default inputs
  const same = await A.page.evaluate(async () => { const { runInBrowser } = await import('./js/adapters/packaging.js'); const r = await runInBrowser({ seeds: [101], replaySeed: 101 }); return r.results.baseline.perSeed[0].goodCases })
  check('in-browser engine reproduces 3,707 for seed 101', same === 3707, String(same))
  measure('A beverage: after interactions', A.requests)
  check('no console errors on A desktop', A.errors.length === 0, A.errors.join(' | '))

  /* ---------- results API: open a saved run by ID ---------- */
  const post = await fetch(`${base}/api/v1/runs`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ scenarioId: 'baseline', seeds: [101, 102] }) })
  const { runId } = await post.json()
  for (let i = 0; i < 100; i++) { const s = await (await fetch(`${base}/api/v1/runs/${runId}`)).json(); if (s.status === 'completed') break; await new Promise((r) => setTimeout(r, 100)) }
  const apiJson = await (await fetch(`${base}/api/v1/runs/${runId}/results`)).json(), apiCsv = await (await fetch(`${base}/api/v1/runs/${runId}/results?format=csv`)).text()
  const R = await open(`/gallery/?scene=beverage&run=${runId}&t=750`)
  const apiReq = R.requests.filter((u) => u.startsWith('/api/v1/runs/'))
  check('API run opened by ID downloads only the replay seed trace', apiReq.filter((u) => u.includes('/results')).every((u) => u.includes('events=none')) && apiReq.filter((u) => u.includes('/events')).length > 0 && apiReq.filter((u) => u.includes('/events')).every((u) => u.includes('seed=101')), `${apiReq.length} API requests`)
  const rLab = await kv(R.page, 'Labeler'); await seek(R.page, 28800); const rGood = await kv(R.page, 'Good cases so far')
  check('API run opened by ID: viewer, JSON and CSV agree', rGood === '3,707' && apiJson.perSeed[0].goodCases === 3707 && apiCsv.includes(`,101,3707,`) && /blocked/.test(rLab), `run ${runId}: viewer ${rGood}, 750 s labeler ${rLab}`)
  const notComparable = await R.page.$eval('#inputs', (e) => e.innerText)
  check('mixed sources flagged as not comparable', /NO — not comparable/.test(notComparable))
  await R.ctx.close()

  /* ---------- B and C: scene switching with the viewer loaded ---------- */
  for (const [id, scen, metric, key] of [['warehouse', 'three-benches', 'ordersDispatchedByCutoff', 'Dispatched at cutoff'], ['automotive', 'one-test-bay', 'unitsCleared', 'Units cleared (passed)']]) {
    const reqStart = A.requests.length
    await A.page.click(`[data-scene=${id}]`)
    await A.page.waitForFunction((s) => window.__gallery.sceneId === s && window.__gallery.viewer, id, { timeout: 180000 }); await settle(A.page)
    measure(`${id === 'warehouse' ? 'B' : 'C'} ${id}: first 3D view after switching`, A.requests.slice(reqStart))
    await shot(A.page, `desktop-1440-${id === 'warehouse' ? 'B' : 'C'}-${id}-overview`)
    const data = await (await fetch(`${base}/gallery/data/${id}.json`)).json()
    for (const s of Object.keys(data.scenarios)) {
      await A.page.check(`input[name=scenario][value=${s}]`); await seek(A.page, Number(await A.page.$eval('#seek', (e) => e.max))); await settle(A.page)
      const v = await kv(A.page, key), m = data.scenarios[s].replay.metrics[metric]
      check(`${id} ${s}: replay end matches model (${metric})`, v === m.toLocaleString('en-GB'), `viewer ${v}, model ${m}`)
    }
    await A.page.check(`input[name=scenario][value=${scen}]`)
  }
  check('no console errors across scene switching', A.errors.length === 0, A.errors.join(' | '))
  await A.ctx.close()

  /* ---------- first-view sizes per scene (fresh contexts) ---------- */
  for (const id of ['warehouse', 'automotive']) { const P = await open(`/gallery/?scene=${id}&autoload=1`); await waitViewer(P.page); await settle(P.page); measure(`${id === 'warehouse' ? 'B' : 'C'} ${id}: first 3D view (fresh load)`, P.requests); await shot(P.page, `desktop-1440-${id === 'warehouse' ? 'B' : 'C'}-${id}-default`); check(`no console errors on ${id} fresh load`, P.errors.length === 0, P.errors.join(' | ')); await P.ctx.close() }

  /* ---------- mobile ---------- */
  for (const id of ['beverage', 'warehouse', 'automotive']) {
    const M = await open(`/gallery/?scene=${id}`, { ...MOBILE })
    await shot(M.page, `mobile-${MOBILE_NAME}-${id}-poster`, { fullPage: true })
    await M.page.click('#load3d'); await waitViewer(M.page); await settle(M.page)
    const q = await M.page.evaluate(() => window.__gallery.viewer.quality)
    const overflow = await M.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    await shot(M.page, `mobile-${MOBILE_NAME}-${id}-3d`, { fullPage: false })
    check(`mobile ${id}: loads 3D (${q} quality), no horizontal overflow, no errors`, overflow <= 1 && M.errors.length === 0, `overflow ${overflow}px ${M.errors.join(' | ')}`)
    await M.ctx.close()
  }

  /* ---------- no-WebGL fallback and low-spec ---------- */
  const N = await open('/gallery/?scene=beverage&nowebgl=1')
  await N.page.waitForSelector('#fallback')
  await seek(N.page, 28800); const nGood = await kv(N.page, 'Good cases so far')
  check('no-WebGL fallback: poster, captions and model results, no 3D download', (await N.page.isVisible('#poster')) && !(await N.page.isVisible('#load3d')) && nGood === '3,707' && !N.requests.some((r) => r.includes('three.bundle')), `good ${nGood}`)
  await seek(N.page, 750); await shot(N.page, 'desktop-1440-A-no-webgl-fallback'); await N.ctx.close()
  const L = await open('/gallery/?scene=beverage&autoload=1&quality=low'); await waitViewer(L.page)
  check('low-spec mode', (await L.page.evaluate(() => window.__gallery.viewer.quality)) === 'low' && !(await L.page.evaluate(() => window.__gallery.viewer.renderer.shadowMap.enabled)))
  await shot(L.page, 'desktop-1440-A-low-spec')
  /* ---------- GPU context loss falls back to the poster with results intact ---------- */
  const panelBefore = await replayText(L.page)
  await L.page.evaluate(() => window.__gallery.viewer.renderer.forceContextLoss())
  await L.page.waitForFunction(() => !window.__gallery.viewer && !document.querySelector('#poster').hidden, null, { timeout: 30000 })
  check('WebGL context loss: poster and note shown, results unchanged', (await replayText(L.page)) === panelBefore && /context was lost/.test(await L.page.$eval('#poster-note', (e) => e.textContent)))
  await L.ctx.close()

  /* ---------- customer CAD swap (sample GLB) changes geometry only ---------- */
  const plain = await open('/gallery/?scene=beverage&autoload=1&quality=low&t=750'); await waitViewer(plain.page)
  const C = await open('/gallery/?scene=beverage&autoload=1&quality=medium&t=750&stations=assets/stations.sample.json'); await waitViewer(C.page)
  for (const pg of [plain.page, C.page]) { await pg.check('input[name=scenario][value=second-case-packer]'); await seek(pg, 750); await settle(pg) }
  const cad = await C.page.evaluate(() => ({ report: window.__gallery.cad, meshes: (() => { let n = 0; window.__gallery.scene.root.traverse((o) => { if (o.userData.cad) n++ }); return n })(), hiddenParametric: (() => { let n = 0; window.__gallery.scene.root.traverse((o) => { if (o.name === 'station:case-packer' && o.children.filter((c) => !c.userData.cad).every((c) => !c.visible)) n++ }); return n })() }))
  const sameNumbers = (await replayText(plain.page)) === (await replayText(C.page)) && (await plain.page.$eval('#batch', (e) => e.innerHTML)) === (await C.page.$eval('#batch', (e) => e.innerHTML))
  check('customer GLB replaces every case-packer placement; metrics identical', cad.report?.[0]?.placements === 3 && cad.meshes === 3 && cad.hiddenParametric === 3 && sameNumbers && /Customer CAD: case-packer/.test(await C.page.$eval('#badge', (e) => e.innerText)), JSON.stringify(cad.report))
  await C.page.click('.cams button[data-cam=packer]'); await settle(C.page); await shot(C.page, 'desktop-1440-A-customer-cad-sample')
  const bad = await open('/gallery/?scene=beverage&autoload=1&quality=low&stations=assets/does-not-exist.json'); await waitViewer(bad.page)
  const badErrors = bad.errors.filter((e) => !/status of 404/.test(e)) // the browser logs the deliberate 404 itself
  check('missing station manifest keeps parametric stations, no errors', badErrors.length === 0 && (await bad.page.evaluate(() => window.__gallery.cad.length)) === 0, badErrors.join(' | '))
  check('no console errors with customer CAD', C.errors.length === 0 && plain.errors.length === 0, C.errors.concat(plain.errors).join(' | '))
  for (const x of [plain, C, bad]) await x.ctx.close()

  /* ---------- still renderer (posters) runs under the gallery CSP ---------- */
  const SC = await browser.newContext({ viewport: { width: 800, height: 450 } }), sp = await SC.newPage(), sErr = []
  sp.on('pageerror', (e) => sErr.push(e.message)); sp.on('console', (m) => { if (m.type() === 'error') sErr.push(m.text()) })
  await sp.goto(`${base}/gallery/still.html?quality=low&scene=beverage&t=750`)
  await sp.waitForFunction(() => window.__ready || window.__error, null, { timeout: 120000 })
  const st = await sp.evaluate(() => window.__still)
  check('still renderer works under the CSP and shows the model frame', st?.frame?.good === 101 && sErr.length === 0, sErr.join(' | '))
  await SC.close()
} catch (e) { check('e2e run completed', false, e.stack) }
finally {
  await browser.close(); server.kill(); fs.rmSync(dataDir, { recursive: true, force: true })
  fs.writeFileSync(path.join(root, BROWSER === 'chromium' ? 'review/asset-sizes.json' : `review/asset-sizes-${BROWSER}.json`), JSON.stringify(sizes, null, 2) + '\n')
  fs.writeFileSync(path.join(root, BROWSER === 'chromium' ? 'review/e2e-results.json' : `review/e2e-results-${BROWSER}.json`), JSON.stringify({ browser: `${BROWSER} ${browser.version()} (Playwright, headless${BROWSER === 'chromium' ? ', SwiftShader WebGL' : ''})`, viewports: [`1440x900 @${DSF}x`, MOBILE_NAME], webgl: gl, results }, null, 2) + '\n')
  for (const [k, v] of Object.entries(sizes)) console.log(`${k}: ${(v.total.gzip / 1024).toFixed(0)} KiB gzip, ${(v.total.brotli / 1024).toFixed(0)} KiB brotli, ${(v.total.raw / 1024).toFixed(0)} KiB raw`)
  const failed = results.filter((r) => !r.ok).length; console.log(`\n${results.length - failed}/${results.length} checks passed`); process.exit(failed ? 1 : 0)
}
