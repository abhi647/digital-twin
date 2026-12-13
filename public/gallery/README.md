# Industrial digital twin review gallery

Three synthetic demonstrations for the Seven Billion Analytics *Digital Twin & Simulation* service page:

| | Scene | Label | Model | Playback |
|---|---|---|---|---|
| A | Beverage packaging: enclosed filler → labeler → guarded case packer → palletizer, finite buffers | **Interactive simulation** | Airsup Factory Skill DES (`public/engine/airsup-des.js`, pinned `9fde755`) behind `public/engine/packaging-model.js` | **Sampled** 30 s snapshots of the seed-101 run |
| B | Fulfilment warehouse: racks, pick faces, aisles, manual pick carts, pack benches, dispatch staging, 3 vs 4 benches | **Scenario replay** | Seeded FIFO queue model (`public/engine/queue-model.js`) | Exact model events of seed 101 |
| C | Automotive components: guarded assembly cell, roller transfer, end-of-line test bays, outbound queue, 1 vs 2 test bays | **Scenario replay** | Same queue model | Exact model events of seed 101 |

All data is synthetic. None of the scenes is a live customer twin and no figure is a measured outcome. B and C use our own small queue model, not the Airsup engine.

## Run it locally

Requires Node 22.5+. No install step, sign-in, paid service or credentials.

```sh
npm start                      # http://127.0.0.1:3000/gallery/
npm test                       # model, regression and fixture tests (node --test)
node scripts/build-fixtures.mjs --check   # saved runs equal a fresh engine run
node scripts/e2e.mjs           # Chromium end-to-end check; writes review/screenshots, review/asset-sizes.json
node scripts/render-stills.mjs # posters (public/gallery/stills) and 2560x1440 review stills (review/stills)
BROWSER=firefox node scripts/e2e.mjs   # same suite in firefox or webkit (needs those Playwright browsers)
node scripts/make-sample-glb.mjs       # regenerate the sample customer-CAD stand-in
```

Useful URL parameters: `?scene=beverage|warehouse|automotive`, `&stations=assets/stations.sample.json` (station CAD manifest), `&autoload=1` (open the 3D viewer at once), `&t=750` (simulated seconds), `&run=RUN_ID` (open a saved results-API run in A), `&quality=low|medium|high`, `&nowebgl=1` (force the fallback), `&embed=1` (hide header and footer).

The gallery is static files plus ES modules. Without the Node server it still works from any static host (for example the existing Vercel project) using the saved runs; only *Run via results API* and `?run=` need `src/server.js`.

## What is bound to the model

- **One token is one case-equivalent.** In A, a buffer holding *n* case-equivalents draws *n* × 24 bottles on the bottle conveyors and *n* cartons on the carton conveyor. Staged pallets are `floor(good cases / 54)`.
- Stations, buffers and scene objects share the engine IDs: `filler`, `labeler`, `case-packer`, `palletizer`, and `filler-to-labeler`, `labeler-to-case-packer`, `case-packer-to-palletizer`.
- A plays the engine's 30 s snapshots. Between snapshots the scene holds the last sample; nothing is interpolated. The clock note says "sampled". Blocked segments show a stopped (amber) flow ribbon only when the overlay is on and the sample says blocked.
- Counters, charts, stack lights, queue contents and the bottleneck label are computed from the run being shown. There is no separate animation loop and there are no hard-coded totals. Camera presets and overlays only change the view; `scripts/e2e.mjs` checks that the panel and frame data are identical before and after.
- **Replay vs batch.** The upper panel is one seeded replay (seed 101). The comparison table is batch statistics (median, min–max) over seeds 101–130 with identical inputs, horizon and seeds per scenario. Any override you make in A's run form is listed in the inputs table and flagged with a badge.
- Regression for the saved A fixture: baseline seed 101 first samples the labeler as blocked at 750 s and ends with 3,707 good cases in the viewer, `data/beverage/baseline.json` and `data/beverage/baseline.csv`.

## Embedding on the service page

This checkout does not contain the marketing site, so the service page (36-scenario library, pilot copy and enquiry flow) was not edited. To add the gallery there without touching that copy, publish `public/gallery`, `public/engine` and `public/vendor/three.bundle.js` with the same relative layout and embed:

```html
<iframe src="/gallery/index.html?scene=beverage&embed=1"
        title="Synthetic beverage packaging simulation"
        loading="lazy" style="width:100%;aspect-ratio:16/10;border:0"></iframe>
```

Use `scene=warehouse` or `scene=automotive` for the replays. The iframe shows the poster first and downloads three.js only when the visitor presses *Load interactive 3D viewer*. Keep the page's existing enquiry call to action outside the iframe.

## Substituting a customer layout and operating data

1. **Equipment CAD (built in).** Every machine is a group named `station:<id>` with a floor anchor. Station IDs: beverage `filler`, `labeler`, `case-packer` (one or two placements), `palletizer`; warehouse `pack-bench-1` … `pack-bench-4`; automotive `assembly-cell`, `test-bay-1`, `test-bay-2`. To swap in customer CAD:
   - Export each machine as **uncompressed glTF 2.0 / GLB**: Y up, origin at the footprint centre on the floor, ideally in metres. Set `"units": "mm"` (or `cm`, `in`, `ft`) if the export is not in metres. Decimate to about 150k triangles per scene and keep textures within the budget in `assets/manifest.json`. Draco or meshopt compression, KTX2 textures, skins and morph targets are refused with a clear message.
   - Put the files in `assets/models/` and list them in `assets/stations.json`, for example `{ "scene": "beverage", "stationId": "case-packer", "glb": "models/packer.glb", "offset": [0, 0, 0], "rotationYDeg": 0, "units": "mm" }`. Every placement of that station is replaced, including both packers in the parallel scenario.
   - Try a manifest without editing the default with `?stations=assets/your-manifest.json`. `assets/stations.sample.json` uses a generated stand-in (`scripts/make-sample-glb.mjs`).
   - Only geometry changes. Bottles, cartons, totes, units, stack lights, overlays and every number still come from the model; `scripts/e2e.mjs` checks that the panel is identical with and without a swap.
   - A model that fails to load, names an unknown station or measures outside 5 cm–60 m after scaling is skipped. The parametric station stays, and the page shows a "CAD not applied" badge.
   - Re-render the posters afterwards (`npm run stills`); stills use the same manifest.
   The hall, aisles and conveyors are still parametric (`LAYOUT` in each scene module, in metres). Moving them to a customer floor plan means editing those constants or adding a new scene module.
2. **Line specification.** For A, replace `STATIONS` and the defaults in `public/engine/packaging-model.js` with measured cycle-time distributions, failure and repair histories, yields, buffer capacities and shift calendars. Check the result with the Factory Skill's headless check before any rendering change.
3. **Operating data.** For B and C, replace `WAREHOUSE.assumptions` / `AUTOMOTIVE.assumptions` in `public/engine/queue-model.js`, or swap `warehouseOrders` / `automotiveUnits` for real order or unit arrival logs.
4. Regenerate the saved runs with `node scripts/build-fixtures.mjs`, then re-render posters with `node scripts/render-stills.mjs`.
5. Validate against measured line output before showing results as anything other than synthetic.

## Performance

- Poster first. The viewer, `three.bundle.js` and the scene module load lazily. Machines are merged per material; bottles, cartons, rollers, rack beams, totes and pallets are instanced; rendering happens on demand.
- Quality tiers: high (DPR 2, 4096 px shadow map, GTAO), medium (DPR 1.5, 2048 shadows, default on phones and narrow screens) and low-spec (DPR 1, no shadows, no post-processing; the *Low-spec* toggle). Canvas texture sizes follow the same tiers.
- Measured first-view transfer per scene (every file the browser requested, compressed with gzip -9 / brotli; target ≤ 8 MB). The shared shell includes the poster and the three saved beverage runs:

  | View | gzip | brotli | raw |
  |---|---|---|---|
  | Poster only, before the viewer loads (A) | 244 KiB | 209 KiB | 2.8 MiB |
  | A beverage, first 3D view | 501 KiB | 424 KiB | 3.7 MiB |
  | B warehouse, first 3D view (fresh load) | 606 KiB | 548 KiB | 1.5 MiB |
  | C automotive, first 3D view (fresh load) | 531 KiB | 479 KiB | 1.4 MiB |

  three.js itself is 236 KiB gzip. No 3D asset files are downloaded: geometry and textures are generated in the browser. Per-file detail is in `review/asset-sizes.json`, written by `scripts/e2e.mjs`.

## Production checklist

Done in this repository:
- Static gallery with no server dependency. It sends a strict Content-Security-Policy (`vercel.json` and `src/server.js`: scripts, workers and data from the same origin only) and `nosniff`.
- Graceful degradation: no-WebGL poster, 3D load failure and GPU context loss all fall back to the poster. Results are unaffected.
- API runs opened in the gallery download one replay seed's events, paged through `/events`, plus `results?events=none`. JSON responses are gzip-compressed. A 10-seed run went from 8.6 MB to about 37 KB.
- CI (`.github/workflows/ci.yml`): unit and regression tests, fixture freshness, sample-GLB reproducibility, API smoke test, and the end-to-end suite in Chromium, Firefox and WebKit.

Needs a decision or resources outside this repository:
- **Real devices.** CI renders with software WebGL. Check frame rate and memory on the target phones and laptops before launch.
- **Hosting the results API publicly.** Not needed for the gallery. If it is exposed, put it behind authentication, rate limits and TLS (see the main README's security boundary). The marketing embed should use the saved runs.
- **`frame-ancestors`.** Add the marketing domain to the gallery CSP once it is known, so only that site can frame it.
- **Customer twins.** Measured cycle times, failures and yields; a calibrated and validated model; CAD exports; and the customer's agreement before any result is presented as theirs.

## Licences

See `../../THIRD_PARTY_NOTICES.md` and `assets/manifest.json`. three.js r185 and the Airsup DES are MIT (notices in `vendor/`). All gallery meshes and textures are generated locally. NVIDIA Omniverse and RTX are not used or required; the NVIDIA industrial-facility page was a visual reference only.

## Limits

- Tested locally in headless Chromium with SwiftShader (software WebGL). CI adds Firefox and WebKit, also with software rendering. Not yet measured on physical GPUs or real phones.
- A's 3D playback is sampled at 30 s. Exact per-case movement is not shown because the engine adapter does not emit it.
- The queue models in B and C are deliberately small: no route optimisation, robot physics, PLC logic, sensor feeds or SAP integration.
