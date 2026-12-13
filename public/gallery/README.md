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
```

Useful URL parameters: `?scene=beverage|warehouse|automotive`, `&autoload=1` (open the 3D viewer at once), `&t=750` (simulated seconds), `&run=RUN_ID` (open a saved results-API run in A), `&quality=low|medium|high`, `&nowebgl=1` (force the fallback), `&embed=1` (hide header and footer).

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

1. **Layout / CAD.** Each scene module (`js/scenes/*.js`) has a `LAYOUT` (metres) and builds geometry from `js/core/parts.js`. To use customer CAD, export each machine to glTF/GLB (Y up, metres, origin at the floor footprint centre; decimate to below ~150k triangles per scene and keep textures within the budget in `assets/manifest.json`). Load them with three.js `GLTFLoader` in place of the parametric builder and keep the same station/buffer IDs on the nodes (`userData.stationId`, `userData.bufferId`). Keep model-bound content (bottles, cartons, totes, units) as instanced meshes so the counts still come from the model.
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

## Licences

See `../../THIRD_PARTY_NOTICES.md` and `assets/manifest.json`. three.js r185 and the Airsup DES are MIT (notices in `vendor/`). All gallery meshes and textures are generated locally. NVIDIA Omniverse and RTX are not used or required; the NVIDIA industrial-facility page was a visual reference only.

## Limits

- Tested in headless Chromium with SwiftShader (software WebGL), not on physical GPUs or Safari/Firefox.
- A's 3D playback is sampled at 30 s. Exact per-case movement is not shown because the engine adapter does not emit it.
- The queue models in B and C are deliberately small: no route optimisation, robot physics, PLC logic, sensor feeds or SAP integration.
