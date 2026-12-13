const base=process.env.BASE_URL||'http://127.0.0.1:3000'
const created=await fetch(base+'/api/v1/runs',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({fixture:true,seeds:[17]})})
if(created.status!==202)throw new Error(`create ${created.status}`)
const {runId}=await created.json();let status
for(let i=0;i<100;i++){status=await fetch(`${base}/api/v1/runs/${runId}`).then(r=>r.json());if(status.status!=='queued')break;await new Promise(r=>setTimeout(r,20))}
if(status.status!=='completed')throw new Error(JSON.stringify(status))
const json=await fetch(`${base}/api/v1/runs/${runId}/results`).then(r=>r.json())
const csv=await fetch(`${base}/api/v1/runs/${runId}/results?format=csv`).then(r=>r.text())
const events=await fetch(`${base}/api/v1/runs/${runId}/events?seed=17&limit=5`).then(r=>r.json())
if(!csv.includes(String(json.perSeed[0].goodCases))||events.items.length!==5)throw new Error('export or events mismatch')
const lean=await fetch(`${base}/api/v1/runs/${runId}/results?events=none`).then(r=>r.json())
if(lean.perSeed[0].events!==undefined||lean.perSeed[0].goodCases!==json.perSeed[0].goodCases||!Array.isArray(json.perSeed[0].events))throw new Error('events=none contract failed')
const invalid=await fetch(base+'/api/v1/runs',{method:'POST',headers:{'content-type':'application/json'},body:'{"horizonHours":0}'})
const missing=await fetch(base+'/api/v1/runs/not-a-run')
if(invalid.status!==400||missing.status!==404)throw new Error('error contracts failed')
console.log(JSON.stringify({runId,goodCases:json.perSeed[0].goodCases,csvMatched:true,eventCount:events.items.length,invalidStatus:invalid.status,unknownStatus:missing.status}))
