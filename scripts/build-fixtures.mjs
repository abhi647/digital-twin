#!/usr/bin/env node
// Writes the gallery's saved synthetic runs. Every number comes from the engines in public/engine.
//   node scripts/build-fixtures.mjs          write files
//   node scripts/build-fixtures.mjs --check  exit 1 if the committed files differ from a fresh build
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildFixtures } from '../public/engine/fixtures.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.join(root, 'public/gallery/data')
const check = process.argv.includes('--check')
let stale = 0
for (const [rel, content] of Object.entries(buildFixtures())) {
  const file = path.join(out, rel)
  if (check) { const cur = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null; if (cur !== content) { console.error(`stale: ${rel}`); stale++ } continue }
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); console.log(`${rel}  ${content.length.toLocaleString()} bytes`)
}
if (check) { if (stale) process.exit(1); console.log('fixtures up to date') }
