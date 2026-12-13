// The roof is drawn only when the camera is inside the hall below eaves height (floor-level
// views); from outside it would hide the line. Visibility only, never model state.
export function insideRoof(cam, H, eaves = 8.5) {
  if (cam.isOrthographicCamera) return false
  const p = cam.position
  return p.y < eaves && p.x > H.x0 && p.x < H.x1 && p.z > H.z0 && p.z < H.z1
}
