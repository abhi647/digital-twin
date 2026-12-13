import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import crypto from 'node:crypto'
import { validateInput, runSeed, buildResult, resultsCsv, ENGINE } from '../public/engine/packaging-model.js'
import { buildFixtures, packagingComparison } from '../public/engine/fixtures.js'
import { warehouseOrders, simulateWarehouse, automotiveUnits, simulateAutomotive, runComparison } from '../public/engine/queue-model.js'

const read = (p) => fs.readFileSync(new URL(p, import.meta.url))

test('vendored Airsup DES is byte-identical to the pinned upstream file', () => {
  assert.equal(crypto.createHash('sha256').update(read('../public/engine/airsup-des.js')).digest('hex'), ENGINE.sha256)
})

test('regression: baseline seed 101 samples a blocked labeler at 750 s and finishes with 3,707 good cases', () => {
  const r = runSeed(validateInput({ seeds: [101] }), 101, true)
  assert.equal(r.goodCases, 3707)
  const first = r.events.find((e) => e.eventType === 'snapshot' && e.stationId === 'labeler' && e.state === 'blocked')
  assert.equal(first.modelTimeSeconds, 750)
  const csv = resultsCsv(buildResult(validateInput({ seeds: [101] }), [r], { runId: 'x', createdAtUtc: 'a', completedAtUtc: 'b' }))
  assert.match(csv, /,baseline,101,3707,/)
})

test('saved gallery fixtures are up to date with the engines', () => {
  for (const [rel, content] of Object.entries(buildFixtures())) assert.equal(read(`../public/gallery/data/${rel}`).toString(), content, rel)
  const base = JSON.parse(read('../public/gallery/data/beverage/baseline.json'))
  assert.equal(base.perSeed.find((p) => p.seed === 101).goodCases, 3707)
  assert.equal(base.synthetic, true)
})

test('packaging comparison uses identical inputs, horizon and seeds for every scenario', () => {
  const c = packagingComparison({ seeds: [101, 102] })
  const runs = Object.values(c)
  for (const r of runs) {
    assert.deepEqual(r.perSeed.map((p) => p.seed), [101, 102])
    assert.equal(r.effectiveInputs.horizonHours, runs[0].effectiveInputs.horizonHours)
    assert.equal(r.effectiveInputs.targetGoodCases, runs[0].effectiveInputs.targetGoodCases)
  }
  assert.equal(c.baseline.perSeed[0].goodCases, 3707)
})

test('queue models are seeded and use common random numbers across scenarios', () => {
  assert.deepEqual(warehouseOrders(101), warehouseOrders(101))
  assert.notDeepEqual(warehouseOrders(101), warehouseOrders(102))
  const o = warehouseOrders(101)
  const three = simulateWarehouse(o, 3), four = simulateWarehouse(o, 4)
  assert.equal(three.events.filter((e) => e.type === 'arrive').length, four.events.filter((e) => e.type === 'arrive').length)
  assert.ok(four.metrics.ordersDispatchedByCutoff >= three.metrics.ordersDispatchedByCutoff)
  const u = automotiveUnits(101)
  assert.ok(simulateAutomotive(u, 2).metrics.unitsCleared > simulateAutomotive(u, 1).metrics.unitsCleared)
})

test('saved queue replays equal a fresh model run', () => {
  for (const kind of ['warehouse', 'automotive']) {
    const saved = JSON.parse(read(`../public/gallery/data/${kind}.json`))
    assert.deepEqual(saved.scenarios, runComparison(kind).scenarios, kind)
  }
})
