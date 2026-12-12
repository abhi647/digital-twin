// Standalone consumer: fetch a completed run and write an idempotent CSV staging row.
import fs from 'node:fs'
const [base='http://127.0.0.1:3000',runId,out='sample/erp-staging.csv']=process.argv.slice(2)
if(!runId)throw new Error('usage: node scripts/integration-example.mjs [baseUrl] RUN_ID [output.csv]')
const r=await fetch(`${base}/api/v1/runs/${runId}/results`);if(!r.ok)throw new Error(`${r.status} ${await r.text()}`)
const x=await r.json(), rows=x.perSeed.map(s=>[x.runId,x.scenarioId,s.seed,s.goodCases,s.targetGap,x.completedAtUtc].join(','))
const header='source_run_id,scenario_id,seed,good_cases,target_gap,completed_at_utc\n'
fs.mkdirSync(new URL('../sample/',import.meta.url),{recursive:true});fs.writeFileSync(out,header+rows.join('\n')+'\n',{flag:'wx'})
console.log(`wrote ${out}; source_run_id is the idempotency key with seed`)
