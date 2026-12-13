#!/usr/bin/env node
// Writes public/gallery/assets/models/sample-case-packer.glb: a stand-in for a customer CAD
// export (glTF 2.0 binary, metres, Y up, origin at the footprint centre on the floor).
// It exercises the gallery loader: node hierarchy with TRS, two PBR materials, uint16 indices,
// normals, UVs and an embedded PNG base-colour texture. Built from code here; no third-party data.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = process.argv[2] || path.join(root, 'public/gallery/assets/models/sample-case-packer.glb')

function box(w, h, d, cx = 0, y0 = 0, cz = 0) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y1 = y0 + h, z0 = cz - d / 2, z1 = cz + d / 2
  const faces = [ // [normal, 4 corners counter-clockwise seen from outside]
    [[1, 0, 0], [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]], [[-1, 0, 0], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]],
    [[0, 1, 0], [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]], [[0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]],
    [[0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]], [[0, 0, -1], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]],
  ]
  const p = [], n = [], uv = [], idx = []
  faces.forEach(([nn, cs], f) => { cs.forEach((c) => { p.push(...c); n.push(...nn) }); uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(f * 4, f * 4 + 1, f * 4 + 2, f * 4, f * 4 + 2, f * 4 + 3) })
  return { p, n, uv, idx }
}
function merge(...bs) { const o = { p: [], n: [], uv: [], idx: [] }; for (const b of bs) { const base = o.p.length / 3; o.p.push(...b.p); o.n.push(...b.n); o.uv.push(...b.uv); o.idx.push(...b.idx.map((i) => i + base)) } return o }

function png(w, h, rgb) {
  const crc = (buf) => { let c = ~0; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)) } return ~c >>> 0 }
  const chunk = (type, data) => { const t = Buffer.from(type), len = Buffer.alloc(4), c = Buffer.alloc(4); len.writeUInt32BE(data.length); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, c]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rgb(x, y).forEach((v, i) => { raw[y * (w * 3 + 1) + 1 + x * 3 + i] = v })
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

// 5.4 x 2.0 m footprint, 2.3 m tall: painted frame and plinth, guard panels, infeed hood.
const frame = merge(box(5.4, 0.12, 2.0, 0, 0, 0), box(5.2, 0.6, 1.8, 0, 0.12, 0), ...[-2.6, 2.6].flatMap((x) => [-0.9, 0.9].map((z) => box(0.1, 1.6, 0.1, x, 0.72, z))), box(5.4, 0.1, 2.0, 0, 2.2, 0))
const guards = merge(box(5.0, 1.4, 0.02, 0, 0.75, 0.95), box(5.0, 1.4, 0.02, 0, 0.75, -0.95))
const hood = box(1.0, 0.5, 0.8, 0, 0, 0)

const bin = []; let byteLength = 0; const bufferViews = [], accessors = []
function addView(buf, target) { const pad = (4 - (byteLength % 4)) % 4; if (pad) { bin.push(Buffer.alloc(pad)); byteLength += pad } bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: buf.length, ...(target ? { target } : {}) }); bin.push(buf); byteLength += buf.length; return bufferViews.length - 1 }
function addAccessor(arr, type, componentType, target, minmax) { const view = addView(Buffer.from(arr.buffer), target); const a = { bufferView: view, componentType, count: arr.length / { VEC3: 3, VEC2: 2, SCALAR: 1 }[type], type }; if (minmax) Object.assign(a, minmax); accessors.push(a); return accessors.length - 1 }
function mesh(g, material) {
  const P = new Float32Array(g.p), min = [0, 1, 2].map((i) => Math.min(...g.p.filter((_, j) => j % 3 === i))), max = [0, 1, 2].map((i) => Math.max(...g.p.filter((_, j) => j % 3 === i)))
  return { primitives: [{ attributes: { POSITION: addAccessor(P, 'VEC3', 5126, 34962, { min, max }), NORMAL: addAccessor(new Float32Array(g.n), 'VEC3', 5126, 34962), TEXCOORD_0: addAccessor(new Float32Array(g.uv), 'VEC2', 5126, 34962) }, indices: addAccessor(new Uint16Array(g.idx), 'SCALAR', 5123, 34963), material }] }
}
const texPng = png(8, 8, (x, y) => ((x + y) % 2 ? [40, 110, 70] : [52, 128, 84]))
const imageView = addView(texPng)
const json = {
  asset: { version: '2.0', generator: 'seven-billion make-sample-glb' },
  scene: 0, scenes: [{ nodes: [0] }],
  nodes: [{ name: 'sample-case-packer', children: [1, 2, 3] }, { name: 'frame', mesh: 0 }, { name: 'guards', mesh: 1 }, { name: 'infeed-hood', mesh: 2, translation: [-2.2, 1.4, 0], rotation: [0, Math.sin(Math.PI / 8), 0, Math.cos(Math.PI / 8)] }],
  meshes: [mesh(frame, 0), mesh(guards, 1), mesh(hood, 0)],
  materials: [
    { name: 'painted-green', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], baseColorTexture: { index: 0 }, metallicFactor: 0.2, roughnessFactor: 0.55 } },
    { name: 'polycarbonate', pbrMetallicRoughness: { baseColorFactor: [0.85, 0.9, 0.95, 0.3], metallicFactor: 0, roughnessFactor: 0.1 }, alphaMode: 'BLEND', doubleSided: true },
  ],
  textures: [{ source: 0, sampler: 0 }], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
  images: [{ bufferView: imageView, mimeType: 'image/png' }],
  bufferViews, accessors, buffers: [{ byteLength }],
}
const binBuf = Buffer.concat(bin); const binPad = Buffer.concat([binBuf, Buffer.alloc((4 - (binBuf.length % 4)) % 4)])
json.buffers[0].byteLength = binPad.length
let jsonBuf = Buffer.from(JSON.stringify(json)); jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc((4 - (jsonBuf.length % 4)) % 4, 0x20)])
const header = Buffer.alloc(12); header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + binPad.length, 8)
const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b }
fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, Buffer.concat([header, ch(jsonBuf.length, 0x4e4f534a), jsonBuf, ch(binPad.length, 0x004e4942), binPad]))
console.log(`${path.relative(root, out)}  ${fs.statSync(out).size} bytes`)
