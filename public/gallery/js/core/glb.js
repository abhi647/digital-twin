// Minimal glTF 2.0 loader for customer equipment models (no third-party code).
// Supports: .glb (binary) and .gltf with embedded/relative buffers; triangle meshes with
// POSITION / NORMAL / TEXCOORD_0 / COLOR_0 and indices; node hierarchy (matrix or TRS);
// pbrMetallicRoughness (factors, base colour, metal-rough, normal, occlusion and emissive
// textures), alphaMode, doubleSided.
// Not supported (rejected with a clear error, never silently mis-drawn): extensionsRequired
// (e.g. KHR_draco_mesh_compression, EXT_meshopt_compression, KHR_texture_basisu), sparse
// accessors, skins and morph targets. Export uncompressed glTF from CAD/DCC tools instead.
const T = () => globalThis.THREE

const COMPONENT = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 }
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }

export function parseGLBContainer(arrayBuffer) {
  const dv = new DataView(arrayBuffer)
  if (dv.getUint32(0, true) !== 0x46546c67) return { json: JSON.parse(new TextDecoder().decode(arrayBuffer)), bin: null }
  if (dv.getUint32(4, true) !== 2) throw new Error(`glTF version ${dv.getUint32(4, true)} is not supported (need 2)`)
  let off = 12, json = null, bin = null
  while (off < dv.byteLength) {
    const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true)
    const chunk = arrayBuffer.slice(off + 8, off + 8 + len)
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(chunk))
    else if (type === 0x004e4942) bin = chunk
    off += 8 + len
  }
  if (!json) throw new Error('GLB has no JSON chunk')
  return { json, bin }
}

function decodeDataUri(uri) {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(uri); if (!m) throw new Error('bad data URI')
  if (!m[2]) return new TextEncoder().encode(decodeURIComponent(m[3])).buffer
  const s = atob(m[3]); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b.buffer
}

export async function loadGLTF(url, { fetchImpl = fetch } = {}) {
  const res = await fetchImpl(url); if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return parseGLTF(await res.arrayBuffer(), { baseUrl: new URL(url, globalThis.location?.href ?? 'http://localhost/').href, fetchImpl })
}

export async function parseGLTF(arrayBuffer, { baseUrl = 'http://localhost/', fetchImpl = fetch } = {}) {
  const THREE = T()
  const { json, bin } = parseGLBContainer(arrayBuffer)
  if (!/^2\./.test(json.asset?.version || '')) throw new Error(`asset.version ${json.asset?.version} is not glTF 2.x`)
  if (json.extensionsRequired?.length) throw new Error(`required glTF extensions are not supported: ${json.extensionsRequired.join(', ')}. Re-export without compression.`)

  const buffers = await Promise.all((json.buffers || []).map(async (b, i) => {
    if (b.uri === undefined) { if (i !== 0 || !bin) throw new Error(`buffer ${i} has no data`); return bin }
    if (b.uri.startsWith('data:')) return decodeDataUri(b.uri)
    const r = await fetchImpl(new URL(b.uri, baseUrl)); if (!r.ok) throw new Error(`buffer ${b.uri}: HTTP ${r.status}`); return r.arrayBuffer()
  }))
  const viewBytes = (i) => { const v = json.bufferViews[i]; return { bytes: new Uint8Array(buffers[v.buffer], v.byteOffset || 0, v.byteLength), stride: v.byteStride || 0 } }

  function accessor(i) {
    const a = json.accessors[i]
    if (a.sparse) throw new Error(`accessor ${i}: sparse accessors are not supported`)
    const C = COMPONENT[a.componentType], n = SIZE[a.type]; if (!C || !n) throw new Error(`accessor ${i}: unsupported type ${a.type}/${a.componentType}`)
    const out = new C(a.count * n)
    if (a.bufferView !== undefined) {
      const { bytes, stride } = viewBytes(a.bufferView), elem = C.BYTES_PER_ELEMENT * n, step = stride || elem
      const base = bytes.byteOffset + (a.byteOffset || 0)
      if (step === elem && base % C.BYTES_PER_ELEMENT === 0) out.set(new C(bytes.buffer, base, a.count * n))
      else { const dv = new DataView(bytes.buffer); const get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType]
        for (let e = 0; e < a.count; e++) for (let c = 0; c < n; c++) out[e * n + c] = dv[get](base + e * step + c * C.BYTES_PER_ELEMENT, true) }
    }
    return { array: out, itemSize: n, normalized: !!a.normalized, componentType: a.componentType }
  }
  const asFloat = ({ array, itemSize, normalized, componentType }) => {
    if (array instanceof Float32Array) return new THREE.BufferAttribute(array, itemSize)
    if (normalized) { const f = new Float32Array(array.length), d = NORM[componentType]; for (let i = 0; i < f.length; i++) f[i] = Math.max(array[i] / d, -1); return new THREE.BufferAttribute(f, itemSize) }
    return new THREE.BufferAttribute(Float32Array.from(array), itemSize)
  }

  const imageCache = new Map()
  async function image(i) {
    if (imageCache.has(i)) return imageCache.get(i)
    const p = (async () => {
      const im = json.images[i]; let blob
      if (im.bufferView !== undefined) { const { bytes } = viewBytes(im.bufferView); blob = new Blob([bytes.slice()], { type: im.mimeType || 'image/png' }) }
      else if (im.uri.startsWith('data:')) blob = new Blob([decodeDataUri(im.uri)], { type: im.uri.slice(5, im.uri.indexOf(';')) })
      else { const r = await fetchImpl(new URL(im.uri, baseUrl)); if (!r.ok) throw new Error(`image ${im.uri}: HTTP ${r.status}`); blob = await r.blob() }
      return createImageBitmap(blob, { imageOrientation: 'none' })
    })()
    imageCache.set(i, p); return p
  }
  async function texture(ref, srgb) {
    if (!ref) return null
    const t = json.textures[ref.index]; if (t.source === undefined) return null
    const tex = new THREE.Texture(await image(t.source)); tex.flipY = false; tex.needsUpdate = true
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace
    const s = json.samplers?.[t.sampler]; const wrap = { 33071: THREE.ClampToEdgeWrapping, 33648: THREE.MirroredRepeatWrapping, 10497: THREE.RepeatWrapping }
    tex.wrapS = wrap[s?.wrapS] ?? THREE.RepeatWrapping; tex.wrapT = wrap[s?.wrapT] ?? THREE.RepeatWrapping
    if (ref.texCoord) throw new Error('only TEXCOORD_0 is supported')
    return tex
  }
  const materials = await Promise.all((json.materials || []).map(async (m) => {
    const pbr = m.pbrMetallicRoughness || {}, c = pbr.baseColorFactor || [1, 1, 1, 1]
    const mat = new THREE.MeshStandardMaterial({
      name: m.name || '', color: new THREE.Color().setRGB(c[0], c[1], c[2], THREE.LinearSRGBColorSpace), opacity: c[3],
      metalness: pbr.metallicFactor ?? 1, roughness: pbr.roughnessFactor ?? 1,
      map: await texture(pbr.baseColorTexture, true), metalnessMap: await texture(pbr.metallicRoughnessTexture, false),
      normalMap: await texture(m.normalTexture, false), aoMap: await texture(m.occlusionTexture, false),
      emissiveMap: await texture(m.emissiveTexture, true), side: m.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    })
    mat.roughnessMap = mat.metalnessMap
    if (m.emissiveFactor) mat.emissive.setRGB(...m.emissiveFactor, THREE.LinearSRGBColorSpace)
    if (m.normalTexture?.scale !== undefined) mat.normalScale.set(m.normalTexture.scale, m.normalTexture.scale)
    if (m.alphaMode === 'BLEND') { mat.transparent = true; mat.depthWrite = false } else mat.opacity = 1
    if (m.alphaMode === 'MASK') mat.alphaTest = m.alphaCutoff ?? 0.5
    return mat
  }))
  const defaultMat = new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 0, roughness: 0.6 })

  let triangles = 0, skipped = 0
  const meshes = (json.meshes || []).map((m) => m.primitives.map((p) => {
    if ((p.mode ?? 4) !== 4) { skipped++; return null }
    if (p.targets?.length) throw new Error('morph targets are not supported')
    const g = new THREE.BufferGeometry()
    if (p.attributes.POSITION === undefined) throw new Error('primitive without POSITION')
    g.setAttribute('position', asFloat(accessor(p.attributes.POSITION)))
    if (p.attributes.NORMAL !== undefined) g.setAttribute('normal', asFloat(accessor(p.attributes.NORMAL)))
    if (p.attributes.TEXCOORD_0 !== undefined) g.setAttribute('uv', asFloat(accessor(p.attributes.TEXCOORD_0)))
    if (p.attributes.COLOR_0 !== undefined) g.setAttribute('color', asFloat(accessor(p.attributes.COLOR_0)))
    if (p.indices !== undefined) { const a = accessor(p.indices); g.setIndex(new THREE.BufferAttribute(a.array instanceof Uint8Array ? Uint16Array.from(a.array) : a.array, 1)) }
    if (!g.attributes.normal) g.computeVertexNormals()
    triangles += (g.index ? g.index.count : g.attributes.position.count) / 3
    let mat = p.material !== undefined ? materials[p.material] : defaultMat
    if (g.attributes.color) { mat = mat.clone(); mat.vertexColors = true }
    if (g.attributes.uv && mat.aoMap) g.setAttribute('uv1', g.attributes.uv)
    return { g, mat }
  }).filter(Boolean))
  if (json.nodes?.some((n) => n.skin !== undefined)) throw new Error('skinned meshes are not supported')

  function node(i) {
    const n = json.nodes[i], o = new THREE.Group(); o.name = n.name || `node${i}`
    if (n.matrix) { o.matrix.fromArray(n.matrix); o.matrix.decompose(o.position, o.quaternion, o.scale) }
    else { if (n.translation) o.position.fromArray(n.translation); if (n.rotation) o.quaternion.fromArray(n.rotation); if (n.scale) o.scale.fromArray(n.scale) }
    if (n.mesh !== undefined) for (const { g, mat } of meshes[n.mesh]) { const mesh = new THREE.Mesh(g, mat); mesh.castShadow = mesh.receiveShadow = true; o.add(mesh) }
    for (const c of n.children || []) o.add(node(c))
    return o
  }
  const root = new THREE.Group(); root.name = 'gltf'
  const sc = json.scenes?.[json.scene ?? 0]
  for (const i of sc ? sc.nodes : (json.nodes || []).map((_, i) => i)) root.add(node(i))
  root.updateMatrixWorld(true)
  return { scene: root, stats: { triangles, skippedPrimitives: skipped, materials: materials.length, images: (json.images || []).length, generator: json.asset?.generator || null } }
}
