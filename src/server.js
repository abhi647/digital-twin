import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import zlib from 'node:zlib'
import { validateInput, runSeed, buildResult, resultsCsv, DEFAULT_SEEDS, STATIONS, TWIN_ID, MODEL_VERSION, FIXTURE_VERSION } from './model.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dataDir = process.env.TWIN_DATA_DIR || path.join(root, 'data')
fs.mkdirSync(dataDir, { recursive: true })
const db = new DatabaseSync(path.join(dataDir, 'runs.sqlite'))
db.exec(`CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, status TEXT NOT NULL, created_at TEXT NOT NULL, completed_at TEXT, input_json TEXT NOT NULL, result_json TEXT, error TEXT)`)
const insert = db.prepare('INSERT INTO runs VALUES (?, ?, ?, NULL, ?, NULL, NULL)')
const get = db.prepare('SELECT * FROM runs WHERE id = ?')
const finish = db.prepare('UPDATE runs SET status=?, completed_at=?, result_json=?, error=? WHERE id=?')

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost')
    if (req.method === 'GET' && url.pathname === '/api/v1/twins/packaging-line') return json(res, 200, twinMetadata())
    if (req.method === 'POST' && url.pathname === '/api/v1/runs') {
      const input = validateInput(await body(req)); const id = randomUUID(); const now = new Date().toISOString()
      insert.run(id, 'queued', now, JSON.stringify(input)); json(res, 202, { runId: id, status: 'queued', statusUrl: `/api/v1/runs/${id}` })
      setImmediate(() => execute(id, input)); return
    }
    const m = url.pathname.match(/^\/api\/v1\/runs\/([^/]+)(?:\/(results|events))?$/)
    if (req.method === 'GET' && m) {
      const row = get.get(m[1]); if (!row) return problem(res, 404, 'Unknown run', `No run exists with ID ${m[1]}`)
      if (!m[2]) return json(res, 200, status(row))
      if (row.status !== 'completed') return problem(res, 409, 'Run not completed', `Run status is ${row.status}`)
      const result = JSON.parse(row.result_json)
      if (m[2] === 'results') {
        if (url.searchParams.get('format') === 'csv' || (req.headers.accept || '').includes('text/csv')) return csv(res, result)
        // events=none (opt-in) omits per-seed traces; read them per seed from /events. Default unchanged.
        if (url.searchParams.get('events') === 'none') return json(res, 200, { ...result, perSeed: result.perSeed.map(({ events, ...rest }) => rest) }, req)
        return json(res, 200, result, req)
      }
      const seed = Number(url.searchParams.get('seed') ?? result.perSeed[0].seed); const found = result.perSeed.find((x) => x.seed === seed)
      if (!found) return problem(res, 400, 'Invalid seed', 'seed must be one requested for this run')
      const cursor = Math.max(0, Number(url.searchParams.get('cursor') || 0)); const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit') || 200)))
      const items = found.events.slice(cursor, cursor + limit); return json(res, 200, { runId: m[1], seed, cursor, nextCursor: cursor + items.length < found.events.length ? cursor + items.length : null, items }, req)
    }
    if (req.method === 'GET' || req.method === 'HEAD') return staticFile(res, url.pathname)
    problem(res, 404, 'Not found', 'No matching resource')
  } catch (e) { problem(res, e.status || 500, e.status ? 'Invalid request' : 'Internal error', e.message) }
})

function execute(id, input) {
  try {
    const perSeed = input.seeds.map((seed) => runSeed(input, seed, true))
    const created = get.get(id).created_at; const completed = new Date().toISOString()
    const result = buildResult(input, perSeed, { runId: id, createdAtUtc: created, completedAtUtc: completed })
    finish.run('completed', completed, JSON.stringify(result), null, id)
  } catch (e) { finish.run('failed', new Date().toISOString(), null, e.stack || e.message, id) }
}

function status(r) { const input = JSON.parse(r.input_json); return { runId: r.id, status: r.status, createdAtUtc: r.created_at, completedAtUtc: r.completed_at, effectiveInputs: input, modelVersion: MODEL_VERSION, fixtureVersion: input.fixture ? FIXTURE_VERSION : null, requestedSeeds: input.seeds, warnings: ['Synthetic assumptions; not validated against a customer line.'], error: r.error } }
function twinMetadata() { return { schemaVersion: '1.0.0', twinId: TWIN_ID, modelVersion: MODEL_VERSION, fixtureVersion: FIXTURE_VERSION, stationIds: STATIONS.map((x) => x.id), dataDictionary: { goodCases: 'Cases exiting palletizer', endWipCases: 'Tokens remaining in machines and finite buffers', observedHitRate: 'Observed share of requested seeds meeting target; not a guarantee' }, supportedInputs: { horizonHours: { min: 1, max: 24, default: 8, unit: 'hours' }, targetGoodCases: { min: 1, max: 20000, default: 4600, unit: 'cases' }, seeds: { minItems: 1, maxItems: 100, default: DEFAULT_SEEDS }, fixture: { default: false }, overrides: { cycleTimeSeconds: [0.5, 60], machines: [1, 4], bufferCases: [1, 500] } } } }
async function body(req) { let s = ''; for await (const c of req) { s += c; if (s.length > 1e6) throw Object.assign(new Error('Body too large'), { status: 413 }) } try { return s ? JSON.parse(s) : {} } catch { throw Object.assign(new Error('Malformed JSON'), { status: 400 }) } }
function json(res, code, obj, req) {
  const body = JSON.stringify(obj); const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', vary: 'accept-encoding' }
  if (req && body.length > 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) { res.writeHead(code, { ...headers, 'content-encoding': 'gzip' }); return res.end(zlib.gzipSync(body)) }
  res.writeHead(code, headers); res.end(body)
}
function problem(res, code, title, detail) { json(res, code, { type: 'about:blank', title, status: code, detail }) }
function csv(res, result) { res.writeHead(200, { 'content-type': 'text/csv', 'content-disposition': `attachment; filename="${result.runId}.csv"` }); res.end(resultsCsv(result)) }
const GALLERY_CSP = "default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'" // keep in step with vercel.json
function staticFile(res, pathname) { const rel = pathname === '/' ? 'public/index.html' : pathname.endsWith('/') ? `public${pathname}index.html` : pathname === '/openapi.json' ? 'openapi.json' : `public${pathname}`; const file = path.resolve(root, rel); if (!(file.startsWith(path.join(root, 'public') + path.sep) || file === path.join(root, 'openapi.json')) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return problem(res, 404, 'Not found', 'No matching resource'); const ext = path.extname(file); res.writeHead(200, { 'content-type': ({ '.html':'text/html', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.json':'application/json', '.csv':'text/csv', '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.svg':'image/svg+xml', '.glb':'model/gltf-binary', '.txt':'text/plain', '.md':'text/markdown' })[ext] || 'application/octet-stream', 'cache-control':'no-store', 'x-content-type-options':'nosniff', ...(pathname.startsWith('/gallery/') ? { 'content-security-policy': GALLERY_CSP } : {}) }); fs.createReadStream(file).pipe(res) }

const port = Number(process.env.PORT || 3000); const host = process.env.HOST || '127.0.0.1'
server.listen(port, host, () => console.log(`Packaging twin listening on http://${host}:${port}`))
