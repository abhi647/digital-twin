// Scene registry: joins a geometry module (lazy), camera presets, a data source and a
// controller per scene. The controller and panel functions work without WebGL so the
// no-WebGL fallback shows the same model output.
import { loadSaved, framesFor, frameAt, comparisonInputs, SCENARIOS as PACK } from '../adapters/packaging.js'
import { loadQueueComparison, warehouseState, automotiveState, warehouseSeries, automotiveSeries } from '../adapters/queue-replay.js'
import { CAMERAS } from './cameras.js'

const fmt = (n) => (n == null ? '—' : Number(n).toLocaleString('en-GB'))
const hms = (t) => [Math.floor(t / 3600), Math.floor((t % 3600) / 60), Math.floor(t % 60)].map((v) => String(v).padStart(2, '0')).join(':')
export const clockAt = (start, t) => { const [h, m] = start.split(':').map(Number), s = h * 3600 + m * 60 + t; return `${String(Math.floor(s / 3600) % 24).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}` }
export { hms, fmt }
const NAME = { filler: 'Filler', labeler: 'Labeler', 'case-packer': 'Case packer', palletizer: 'Palletizer' }
const STATE = { busy: 'running', blocked: 'blocked', idle: 'starved', starved: 'starved', down: 'down' }
const dot = (s) => `<span class="dot" style="background:var(--${s === 'starved' ? 'idle' : s})"></span>`

function table(columns, rows, active, foot = '') {
  return `<table class="cmp"><thead><tr><th></th>${columns.map((c) => `<th class="${c.id === active ? 'active' : ''}">${c.label}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr><td>${r[0]}</td>${r.slice(1).map((v, i) => `<td class="${columns[i].id === active ? 'active' : ''}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table>${foot ? `<p class="note">${foot}</p>` : ''}`
}

export const SCENES = {
  beverage: {
    id: 'beverage', kind: 'Interactive simulation', title: 'Beverage packaging line',
    subtitle: 'Enclosed filler → labeler + vision → guarded case packer → robot palletizer, with finite accumulation buffers. Airsup Factory Skill discrete-event engine (pinned 9fde755).',
    caption: 'Interactive simulation of a synthetic line. One model token is one case-equivalent (24 × 330 ml); accumulation tables show 24 bottles per token in the buffer. Playback holds the last 30 s sample and does not interpolate movement.',
    cameras: CAMERAS.beverage, module: () => import('./beverage.js'), poster: 'stills/beverage-overview.jpg',
    defaultScenario: 'baseline', defaultT: 750, step: 30, clockStart: '06:00', playback: 'Sampled every 30 s',
    load: loadSaved,
    scenarios: () => PACK,
    duration: (d) => Object.values(d.results)[0].simulatedHorizon.value * 3600,
    controller(scene, data) {
      let traces = {}, scenarioId = null
      const build = () => { traces = Object.fromEntries(Object.entries(data.results).map(([id, r]) => [id, framesFor(r, r.replay?.seed ?? r.perSeed.find((p) => p.events)?.seed)])) }
      build()
      return {
        get scenarioId() { return scenarioId }, get trace() { return traces[scenarioId] }, get data() { return data },
        setData(d) { data = d; build(); if (scenarioId) this.setScenario(scenarioId) },
        setScenario(id) { scenarioId = id; scene?.setScenario(id); scene?.setBottleneck(traces[id].perSeed.likelyBottleneck) },
        seek(t) { const f = frameAt(traces[scenarioId], t); scene?.applyFrame(f); return f },
        traces: () => traces,
      }
    },
    panel: {
      replayLabel: (c) => `seed ${c.trace.seed} · one seeded run`,
      replay(f, c) {
        const st = f.stations, tr = c.trace
        const pk = st['case-packer']?.machineStates?.length > 1 ? st['case-packer'].machineStates.map((m, i) => `${dot(m)}${String.fromCharCode(65 + i)} ${STATE[m]}`).join(' ') : `${dot(st['case-packer']?.state ?? 'idle')}${STATE[st['case-packer']?.state ?? 'idle']}`
        return [
          ['Sample shown', f.beforeFirstSample ? 'start (before first sample)' : `${hms(f.t)} model time`],
          ['Good cases so far', fmt(f.good)], ['Good cases at end of run', fmt(tr.finalGood)],
          ['Filler', `${dot(st.filler?.state ?? 'idle')}${STATE[st.filler?.state ?? 'idle']}`],
          ['Filler → labeler buffer', `${st.labeler?.queue ?? 0} / 30 case-eq.`],
          ['Labeler', `${dot(st.labeler?.state ?? 'idle')}${STATE[st.labeler?.state ?? 'idle']}`],
          ['Labeler → packer buffer', `${st['case-packer']?.queue ?? 0} / 40 case-eq.`],
          ['Case packer' + (st['case-packer']?.machineStates?.length > 1 ? 's' : ''), pk],
          ['Packer → palletizer buffer', `${st.palletizer?.queue ?? 0} / 24 cases`],
          ['Palletizer', `${dot(st.palletizer?.state ?? 'idle')}${STATE[st.palletizer?.state ?? 'idle']}`],
          ['Bottleneck (whole run)', NAME[tr.perSeed.likelyBottleneck] ?? tr.perSeed.likelyBottleneck],
        ]
      },
      batchLabel: (c) => `${c.data.results.baseline.seeds.length} seeds`,
      batch(c) {
        const cols = PACK.map((s) => ({ id: s.id, label: s.label })), R = (id) => c.data.results[id]
        const freq = (id) => { const m = {}; for (const p of R(id).perSeed) m[p.likelyBottleneck] = (m[p.likelyBottleneck] || 0) + 1; const [k, v] = Object.entries(m).sort((a, b) => b[1] - a[1])[0]; return `${NAME[k] ?? k} (${v}/${R(id).perSeed.length})` }
        const rows = [
          ['Median good cases', ...cols.map((s) => fmt(R(s.id).summary.medianGoodCases))],
          [`Seeds ≥ target ${fmt(R('baseline').summary.targetGoodCases)}`, ...cols.map((s) => `${R(s.id).summary.observedTargetHits} / ${R(s.id).summary.observedRuns}`)],
          ['P10 · minimum', ...cols.map((s) => `${fmt(R(s.id).summary.observedDownsideRange.p10GoodCases)} · ${fmt(R(s.id).summary.observedDownsideRange.minimumGoodCases)}`)],
          ['Usual bottleneck', ...cols.map((s) => freq(s.id))],
          [`Replay seed ${c.trace.seed} only`, ...cols.map((s) => fmt(c.traces()[s.id].finalGood))],
        ]
        return table(cols, rows, c.scenarioId, 'Batch rows are observed frequencies over the seed set, not guarantees. The last row is the single seeded run shown in 3D.')
      },
      series(c) {
        const target = c.data.results.baseline.summary.targetGoodCases
        return { yLabel: 'Good cases (replay seed)', target, series: PACK.map((s) => ({ id: s.id, label: s.label, points: c.traces()[s.id].frames.map((f) => [f.t, f.good]) })) }
      },
      inputs(c) {
        const ci = comparisonInputs(c.data.results), ov = Object.entries(ci.overrides)
        const r = c.data.results.baseline
        return [
          ['Same inputs across scenarios', ci.consistent ? 'yes' : '<span class="override">NO — not comparable</span>'],
          ['Horizon', `${ci.horizonHours} h`], ['Target', `${fmt(ci.targetGoodCases)} good cases`],
          ['Seeds', `${ci.seeds[0]}–${ci.seeds.at(-1)} (${ci.seeds.length})`], ['Replay seed', String(c.trace.seed)],
          ['Overrides (all scenarios)', ov.length ? `<span class="override">${ov.map(([k, v]) => `${k}: ${Object.entries(v).map(([a, b]) => `${a}=${b}`).join(', ')}`).join('; ')}</span>` : 'none'],
          ['Faster filler', 'filler 4.5 → 3.6 s'], ['Second case packer', 'packers 1 → 2'],
          ['Variability', r.effectiveInputs?.fixture ? 'fixture (none)' : 'CV 0.08, MTBF 3 h, MTTR 4 min, yield 99.9%'],
          ['Source', `${c.data.source === 'saved' ? 'saved synthetic run' : c.data.source === 'api' ? 'results API' : 'this browser'} · ${r.modelVersion}`],
        ]
      },
      downloads(c) {
        if (c.data.source === 'saved') return PACK.map((s) => `${s.label}: <a href="data/beverage/${s.id}.json">JSON</a> · <a href="data/beverage/${s.id}.csv">CSV</a>`).join('<br>')
        if (c.data.source === 'api') return PACK.map((s) => `${s.label}: run <code>${c.data.results[s.id].runId}</code> · <a href="/api/v1/runs/${c.data.results[s.id].runId}/results">JSON</a> · <a href="/api/v1/runs/${c.data.results[s.id].runId}/results?format=csv">CSV</a>`).join('<br>')
        return 'Browser runs are not stored. Use the API (npm start) to keep a run by ID.'
      },
    },
  },

  warehouse: {
    id: 'warehouse', kind: 'Scenario replay', title: 'Fulfilment warehouse packing',
    subtitle: 'Pallet racks with ground-level pick faces, manual pick carts, pack benches and dispatch staging. Small seeded queue model; three vs four pack benches.',
    caption: 'Scenario replay of model-generated events (exact event times). Same synthetic order arrivals and pick/pack time draws for both scenarios. Cart positions along an aisle are display slots; routes are not modelled.',
    cameras: CAMERAS.warehouse, module: () => import('./warehouse.js'), poster: 'stills/warehouse-overview.jpg',
    defaultScenario: 'three-benches', defaultT: 4 * 3600, step: 10, clockStart: '12:00', playback: 'Exact event replay',
    load: () => loadQueueComparison('warehouse'),
    scenarios: (d) => Object.values(d.scenarios).map((s) => ({ id: s.scenarioId, label: s.label, change: `${s.resources.benches} benches, ${d.assumptions.pickers} pickers` })),
    duration: (d) => d.assumptions.endSeconds,
    controller(scene, data) {
      let id = null
      return {
        get scenarioId() { return id }, get data() { return data },
        setScenario(s) { id = s; scene?.setScenario(s, data.scenarios[s].resources.benches) },
        seek(t) { const s = data.scenarios[id]; const st = warehouseState(s.replay.events, t, s.resources.benches); scene?.applyFrame(st, data); return st },
      }
    },
    panel: {
      replayLabel: (c) => `seed ${c.data.replaySeed} · one seeded run`,
      replay(st, c) {
        const a = c.data.assumptions, m = c.data.scenarios[c.scenarioId].replay.metrics
        return [
          ['Clock', `${clockAt('12:00', st.t)} (cutoff ${clockAt('12:00', a.cutoffSeconds)})`],
          ['Orders arrived', fmt(st.arrived)], ['Waiting for a picker', fmt(st.waitingPick)], ['Being picked (carts out)', `${st.picking.size} / ${a.pickers}`],
          ['Packing queue', `${st.packQueue.length} orders`], ['Benches busy', `${st.benches.filter((b) => b != null).length} / ${st.benches.length}`],
          [st.truckGone ? 'Dispatched at cutoff' : 'Staged for cutoff', fmt(st.truckGone ? st.dispatched : st.staged)], ['Packed after cutoff', fmt(st.late)],
          ['This run: dispatched by cutoff', `${fmt(m.ordersDispatchedByCutoff)} of ${fmt(m.ordersArrived)}`], ['This run: mean packing wait', `${m.meanPackingWaitMinutes} min`],
        ]
      },
      batchLabel: (c) => `${c.data.seeds.length} seeds, medians (min–max)`,
      batch(c) {
        const ids = Object.keys(c.data.scenarios), cols = ids.map((id) => ({ id, label: c.data.scenarios[id].label })), B = (id, k) => c.data.scenarios[id].batch[k]
        const mm = (id, k, u = '') => `${fmt(B(id, k).median)}${u} <small>(${fmt(B(id, k).min)}–${fmt(B(id, k).max)})</small>`
        return table(cols, [
          ['Orders arrived', ...ids.map((id) => mm(id, 'ordersArrived'))],
          ['Dispatched by cutoff', ...ids.map((id) => mm(id, 'ordersDispatchedByCutoff'))],
          ['Missed cutoff', ...ids.map((id) => mm(id, 'ordersMissedCutoff'))],
          ['Mean packing wait', ...ids.map((id) => mm(id, 'meanPackingWaitMinutes', ' min'))],
          ['P90 packing wait', ...ids.map((id) => mm(id, 'p90PackingWaitMinutes', ' min'))],
          ['Max packing queue', ...ids.map((id) => mm(id, 'maxPackingQueueOrders'))],
          ['Bench utilisation to cutoff', ...ids.map((id) => `${Math.round(B(id, 'benchUtilisationToCutoff').median * 100)}%`)],
          [`Replay seed ${c.data.replaySeed} dispatched`, ...ids.map((id) => fmt(c.data.scenarios[id].replay.metrics.ordersDispatchedByCutoff))],
        ], c.scenarioId, 'Same seeded arrivals and service draws in both columns (common random numbers). Observed over the seed set; not a forecast.')
      },
      series(c) {
        return { yLabel: 'Orders in packing queue (replay seed)', marker: c.data.assumptions.cutoffSeconds, markerLabel: 'cutoff', series: Object.values(c.data.scenarios).map((s) => ({ id: s.scenarioId, label: s.label, points: warehouseSeries(s.replay.events).packQueue })) }
      },
      inputs(c) {
        const a = c.data.assumptions
        return [['Same arrivals and service draws', 'yes (common random numbers)'], ['Order arrivals', `${a.orderArrivalsPerHour}/h Poisson, 12:00–16:00`], ['Pickers (carts)', `${a.pickers}, pick ${a.pickMeanSeconds / 60} min mean, CV ${a.pickCv}`], ['Pack time', `${a.packMeanSeconds} s mean, CV ${a.packCv}`], ['Carrier cutoff', clockAt('12:00', a.cutoffSeconds)], ['Seeds', `${c.data.seeds[0]}–${c.data.seeds.at(-1)} (${c.data.seeds.length})`], ['Model', `${c.data.engine} ${c.data.modelVersion}`]]
      },
      downloads: () => '<a href="data/warehouse.json">warehouse.json</a> (assumptions, batch, per-seed metrics, replay events)',
    },
  },

  automotive: {
    id: 'automotive', kind: 'Scenario replay', title: 'Automotive components end-of-line test',
    subtitle: 'Guarded assembly cell, roller transfer, end-of-line test bays and outbound queue. Small seeded queue model; one vs two test stations.',
    caption: 'Scenario replay of model-generated queues and completions (exact event times). Same synthetic assembly and test-time draws for both scenarios. Equipment is static; there is no robot motion planning or PLC logic.',
    cameras: CAMERAS.automotive, module: () => import('./automotive.js'), poster: 'stills/automotive-overview.jpg',
    defaultScenario: 'one-test-bay', defaultT: 3 * 3600, step: 10, clockStart: '06:00', playback: 'Exact event replay',
    load: () => loadQueueComparison('automotive'),
    scenarios: (d) => Object.values(d.scenarios).map((s) => ({ id: s.scenarioId, label: s.label, change: `${s.resources.bays} test bay${s.resources.bays > 1 ? 's' : ''}` })),
    duration: (d) => d.assumptions.shiftSeconds,
    controller(scene, data) {
      let id = null
      return {
        get scenarioId() { return id }, get data() { return data },
        setScenario(s) { id = s; scene?.setScenario(s, data.scenarios[s].resources.bays) },
        seek(t) { const s = data.scenarios[id]; const st = automotiveState(s.replay.events, t, s.resources.bays); scene?.applyFrame(st, data); return st },
      }
    },
    panel: {
      replayLabel: (c) => `seed ${c.data.replaySeed} · one seeded run`,
      replay(st, c) {
        const m = c.data.scenarios[c.scenarioId].replay.metrics
        return [
          ['Clock', `${clockAt('06:00', st.t)}`], ['Assembly cell', `${dot(st.cell)}${st.cell === 'blocked' ? 'blocked (transfer full)' : 'running'}`],
          ['Units assembled', fmt(st.assembled)], ['Waiting on roller transfer', `${st.transfer} / ${c.data.assumptions.transferCapacityUnits}`],
          ['Test bays busy', `${st.bays.filter((b) => b != null).length} / ${st.bays.length}`], ['Units cleared (passed)', fmt(st.cleared)], ['In outbound queue', fmt(st.outbound)], ['Failed → repair hold', fmt(st.failed)],
          ['This run: units cleared', fmt(m.unitsCleared)], ['This run: mean wait for test', `${m.meanWaitForTestMinutes} min`],
        ]
      },
      batchLabel: (c) => `${c.data.seeds.length} seeds, medians (min–max)`,
      batch(c) {
        const ids = Object.keys(c.data.scenarios), cols = ids.map((id) => ({ id, label: c.data.scenarios[id].label })), B = (id, k) => c.data.scenarios[id].batch[k]
        const mm = (id, k, u = '') => `${fmt(B(id, k).median)}${u} <small>(${fmt(B(id, k).min)}–${fmt(B(id, k).max)})</small>`
        return table(cols, [
          ['Units cleared', ...ids.map((id) => mm(id, 'unitsCleared'))],
          ['Units assembled', ...ids.map((id) => mm(id, 'unitsAssembled'))],
          ['Mean wait for test', ...ids.map((id) => mm(id, 'meanWaitForTestMinutes', ' min'))],
          ['P90 wait for test', ...ids.map((id) => mm(id, 'p90WaitForTestMinutes', ' min'))],
          ['Assembly cell blocked', ...ids.map((id) => mm(id, 'assemblyCellBlockedMinutes', ' min'))],
          ['Failed to repair hold', ...ids.map((id) => mm(id, 'unitsFailedToRepair'))],
          [`Replay seed ${c.data.replaySeed} cleared`, ...ids.map((id) => fmt(c.data.scenarios[id].replay.metrics.unitsCleared))],
        ], c.scenarioId, 'Same assembly and test-time draws per unit in both columns. When the transfer is full the cell blocks, so later assembly completions shift; that effect is modelled, not hidden.')
      },
      series(c) {
        return { yLabel: 'Units cleared (replay seed)', series: Object.values(c.data.scenarios).map((s) => ({ id: s.scenarioId, label: s.label, points: automotiveSeries(s.replay.events).cleared })) }
      },
      inputs(c) {
        const a = c.data.assumptions
        return [['Same assembly and test draws', 'yes (common random numbers)'], ['Shift', `${a.shiftSeconds / 3600} h from 06:00`], ['Assembly cell', `${a.assemblyMeanSeconds} s mean, CV ${a.assemblyCv}`], ['Roller transfer', `${a.transferCapacityUnits} units`], ['Test time', `${a.testMeanSeconds} s mean, CV ${a.testCv}`], ['First-pass yield', `${a.firstPassYield * 100}%`], ['Outbound collection', `every ${a.outboundCollectEverySeconds / 60} min`], ['Seeds', `${c.data.seeds[0]}–${c.data.seeds.at(-1)} (${c.data.seeds.length})`]]
      },
      downloads: () => '<a href="data/automotive.json">automotive.json</a> (assumptions, batch, per-seed metrics, replay events)',
    },
  },
}
