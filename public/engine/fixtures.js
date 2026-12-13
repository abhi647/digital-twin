// Saved synthetic runs for the gallery. Pure function of the pinned engines, so the
// committed files can be regenerated and checked (scripts/build-fixtures.mjs --check).
import { validateInput, runSeed, buildResult, resultsCsv, ENGINE } from './packaging-model.js'
import { runComparison } from './queue-model.js'

export const PACKAGING_SCENARIOS = ['baseline', 'faster-filler', 'second-case-packer']
export const PACKAGING_REPLAY_SEED = 101
export const SAVED_AT = '2026-12-13T00:00:00.000Z' // fixed so the files are reproducible

// One comparison = same horizon, target, seed set and shared overrides for every scenario.
export function packagingComparison(shared = {}, { replaySeed = PACKAGING_REPLAY_SEED, runIdPrefix = 'saved-beverage', inputSource = 'saved-synthetic-fixture', createdAtUtc = SAVED_AT } = {}) {
  const out = {}
  for (const scenarioId of PACKAGING_SCENARIOS) {
    const input = validateInput({ ...shared, scenarioId })
    if (!input.seeds.includes(replaySeed)) throw new Error('replay seed must be in the seed set')
    const perSeed = input.seeds.map((seed) => {
      const r = runSeed(input, seed, seed === replaySeed)
      if (seed !== replaySeed) delete r.events
      return r
    })
    const result = buildResult(input, perSeed, { runId: `${runIdPrefix}-${scenarioId}`, createdAtUtc, completedAtUtc: createdAtUtc, inputSource })
    result.effectiveInputs = input
    result.replay = { seed: replaySeed, playback: 'sampled-snapshots', snapshotIntervalSeconds: ENGINE.snapshotIntervalSeconds, eventsIncludedForSeeds: [replaySeed] }
    result.engine = ENGINE
    result.synthetic = true
    out[scenarioId] = result
  }
  return out
}

export function buildFixtures() {
  const files = {}
  for (const [id, result] of Object.entries(packagingComparison())) {
    files[`beverage/${id}.json`] = JSON.stringify(result) + '\n'
    files[`beverage/${id}.csv`] = resultsCsv(result)
  }
  files['warehouse.json'] = JSON.stringify(runComparison('warehouse')) + '\n'
  files['automotive.json'] = JSON.stringify(runComparison('automotive')) + '\n'
  return files
}
