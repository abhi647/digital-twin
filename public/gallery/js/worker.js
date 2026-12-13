// Runs the identical packaging engine file the server uses (public/engine/packaging-model.js)
// off the main thread, producing the same result schema as the API.
import { packagingComparison } from '../../engine/fixtures.js'

self.onmessage = (e) => {
  try {
    self.postMessage({ status: 'Running 3 scenarios in this browser…' })
    const { replaySeed = 101, ...shared } = e.data.shared
    const now = new Date().toISOString()
    const results = packagingComparison(shared, { runIdPrefix: `browser-${Date.now().toString(36)}`, inputSource: 'browser-worker', createdAtUtc: now, replaySeed })
    self.postMessage({ results })
  } catch (err) { self.postMessage({ error: err.message }) }
}
