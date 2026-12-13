#!/usr/bin/env node
// Renders posters (gallery first view) and full-resolution review stills from the shipped
// scenes through gallery/still.html, the same scene modules the viewer uses.
//   node scripts/render-stills.mjs [--posters-only] [--base http://127.0.0.1:3000]
// Needs Playwright with Chromium. Starts a local server unless --base is given.
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
let base = opt('--base'), server
if (!base) { const port = 3000 + Math.floor(Math.random() * 900) + 50; base = `http://127.0.0.1:${port}`; server = spawn(process.execPath, ['src/server.js'], { cwd: root, env: { ...process.env, PORT: String(port), TWIN_DATA_DIR: path.join(root, 'data/stills-tmp') }, stdio: 'ignore' }); await new Promise((r) => setTimeout(r, 800)) }

export const POSTERS = [
  ['beverage-overview', 'scene=beverage&scenario=baseline&cam=overview&t=750'],
  ['warehouse-overview', 'scene=warehouse&scenario=three-benches&cam=overview&t=14400'],
  ['automotive-overview', 'scene=automotive&scenario=one-test-bay&cam=overview&t=10800'],
]
export const STILLS = [
  ['A-beverage-wide-baseline-t750', 'scene=beverage&scenario=baseline&cam=overview&t=750'],
  ['A-beverage-wide-overlays-t750', 'scene=beverage&scenario=baseline&cam=overview&t=750&overlays=state,flow,bottleneck'],
  ['A-beverage-casepacker-closeup-baseline-t750', 'scene=beverage&scenario=baseline&cam=packer&t=750'],
  ['A-beverage-casepacker-closeup-parallel-t7200', 'scene=beverage&scenario=second-case-packer&cam=packer&t=7200'],
  ['A-beverage-floor-level-t750', 'scene=beverage&scenario=baseline&cam=floor&t=750'],
  ['A-beverage-top-down-parallel-end', 'scene=beverage&scenario=second-case-packer&cam=top&t=28800&overlays=bottleneck'],
  ['B-warehouse-wide-3-benches-1600', 'scene=warehouse&scenario=three-benches&cam=overview&t=14400'],
  ['B-warehouse-pack-benches-4-benches-1600', 'scene=warehouse&scenario=four-benches&cam=packing&t=14400&overlays=state'],
  ['B-warehouse-floor-level-3-benches-1600', 'scene=warehouse&scenario=three-benches&cam=floor&t=14400'],
  ['C-automotive-wide-1-bay-0900', 'scene=automotive&scenario=one-test-bay&cam=overview&t=10800&overlays=state,flow,bottleneck'],
  ['C-automotive-test-bays-2-bays-0900', 'scene=automotive&scenario=two-test-bays&cam=test&t=10800'],
  ['C-automotive-floor-level-1-bay-0900', 'scene=automotive&scenario=one-test-bay&cam=floor&t=10800'],
]

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
async function shot(query, file, w, h, type, quality) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 })
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(`${base}/gallery/still.html?quality=high&${query}`)
  await page.waitForFunction(() => window.__ready || window.__error, null, { timeout: 300000 })
  const info = await page.evaluate(() => window.__still || { error: window.__error })
  await page.screenshot({ path: file, type, quality })
  await page.close()
  console.log(`${path.relative(root, file)}  ${w}x${h}  ${JSON.stringify(info)}${errors.length ? '  ERRORS ' + errors.join(' | ') : ''}`)
  if (errors.length || info.error) process.exitCode = 1
}
try {
  for (const [name, q] of POSTERS) await shot(q, path.join(root, 'public/gallery/stills', `${name}.jpg`), 1600, 900, 'jpeg', 82)
  if (!args.includes('--posters-only')) for (const [name, q] of STILLS) await shot(q, path.join(root, 'review/stills', `${name}.jpg`), 2560, 1440, 'jpeg', 92)
} finally { await browser.close(); server?.kill() }
