// WebGL capability check with no three.js dependency, so the gallery can decide between
// the 3D viewer and the poster fallback before downloading any 3D code.
export function webglAvailable() {
  if (new URLSearchParams(location.search).get('nowebgl') === '1') return false
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')) } catch { return false }
}
