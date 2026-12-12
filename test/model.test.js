import test from 'node:test'
import assert from 'node:assert/strict'
import { validateInput, runSeed } from '../src/model.js'

test('seeded runs reproduce exactly', () => {
  const i = validateInput({ fixture:false, seeds:[42] })
  assert.deepEqual(runSeed(i,42), runSeed(i,42))
})

test('trace sampling does not change model results', () => {
  const i = validateInput({ seeds:[51] })
  const a=runSeed(i,51,true), b=runSeed(i,51,false)
  delete a.events; delete b.events
  assert.deepEqual(a,b)
})

test('deterministic fixture preserves the 4000-case packer constraint', () => {
  const base=runSeed(validateInput({fixture:true,seeds:[1]}),1,false)
  const filler=runSeed(validateInput({fixture:true,scenarioId:'faster-filler',seeds:[1]}),1,false)
  const parallel=runSeed(validateInput({fixture:true,scenarioId:'second-case-packer',seeds:[1]}),1,false)
  assert.ok(base.goodCases >= 3990 && base.goodCases <= 4000, `${base.goodCases}`)
  assert.ok(filler.goodCases <= 4000)
  assert.ok(parallel.goodCases > 5000)
  assert.equal(base.likelyBottleneck,'case-packer')
  assert.notEqual(parallel.likelyBottleneck,'case-packer')
  assert.equal(base.materialAccountingDelta,0)
})

test('rejects unsupported and malformed overrides', () => {
  assert.throws(()=>validateInput({surprise:true}),/Unsupported field/)
  assert.throws(()=>validateInput({overrides:{labeler:{magic:1}}}),/Unsupported override/)
  assert.throws(()=>validateInput({horizonHours:0}),/between/)
})
