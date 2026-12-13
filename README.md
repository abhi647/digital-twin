# Packaging Line Digital Twin

A standalone, synthetic operations workbench for the decision: can a fictional beverage line produce 4,600 good cases in an eight-hour shift, and is a faster filler or second case packer the better intervention?

## Works today

- Airsup discrete-event engine pinned at `9fde7554e6a30e77ea1008dec08f2ba8d8d37f27`, behind a thin trace adapter.
- Baseline, faster-filler, and parallel-case-packer presets; 30 matching default seeds; deterministic fixture.
- Local SQLite persistence with immutable input snapshots and restart-safe results.
- Versioned JSON/CSV API, polling, paginated events, strict input bounds, and OpenAPI.
- Detailed Airsup 3D packaging hall with enclosed filler, vision labeler, guarded case packer, fenced palletizing robot, operators, conveyors, cases, safety infrastructure, three camera presets, and trace playback. A 2D fallback remains available when WebGL is unavailable.
- Standalone HTTP-to-CSV integration example and ERP staging schema.
- **Review gallery** at `/gallery/` with three synthetic scenes for the Digital Twin & Simulation service page: A beverage packaging (interactive simulation on the same Airsup engine and results API), B fulfilment warehouse and C automotive components (scenario replays from a small seeded queue model). See [`public/gallery/README.md`](public/gallery/README.md) for run commands, the embed path, licences and how to substitute customer layouts and data.

This is a synthetic engineering demonstrator, not a validated customer twin. Customer use requires measured cycle-time distributions, failure/repair histories, yields, buffer definitions, shift calendars, material-accounting reconciliation, site acceptance criteria, and security/integration review.

## Run

Requires Node 22.5+ (uses built-in SQLite).

```sh
npm test
npm start
node scripts/e2e.mjs        # browser end-to-end check of the gallery (Playwright + Chromium)
```

Open `http://127.0.0.1:3000` for the workbench or `http://127.0.0.1:3000/gallery/` for the review gallery. Data is stored in `data/runs.sqlite`. Override with `TWIN_DATA_DIR`; bind externally only deliberately with `HOST=0.0.0.0`.

## API quick start

```sh
curl http://127.0.0.1:3000/api/v1/twins/packaging-line
curl -i -X POST http://127.0.0.1:3000/api/v1/runs -H 'content-type: application/json' -d '{"scenarioId":"baseline","horizonHours":8,"targetGoodCases":4600,"seeds":[101,102,103]}'
curl http://127.0.0.1:3000/api/v1/runs/RUN_ID
curl http://127.0.0.1:3000/api/v1/runs/RUN_ID/results
curl 'http://127.0.0.1:3000/api/v1/runs/RUN_ID/results?events=none'   # optional: metrics without per-seed traces
curl -o run.csv 'http://127.0.0.1:3000/api/v1/runs/RUN_ID/results?format=csv'
curl 'http://127.0.0.1:3000/api/v1/runs/RUN_ID/events?seed=101&cursor=0&limit=200'
```

`events=none` is an optional, additive parameter; without it the results document is unchanged. JSON responses are gzip-compressed when the client sends `Accept-Encoding: gzip`. Do not import a completed run twice: use `(runId, seed)` as the consumer idempotency key. A 409 means results are unfinished. Missing metrics are represented as JSON `null` (never an empty string); this model currently emits all documented metrics.

## Security boundary

The server binds to loopback by default and has no authentication. Before any non-development exposure, place it behind TLS, OIDC/service authentication, per-twin authorization, request/rate limits, audit logging, secret management, input-size enforcement at the edge, and a reviewed data-retention policy. It has no PLC, SAP, external database, webhook, or production write-back connector.

## Model conventions

One token is one case-equivalent. Feed is ample and buffers start empty. Good cases count only at palletizer exit. State shares use the same requested horizon and a per-machine denominator. Simulated seconds are separate from UTC run timestamps. The fixture removes CV, scrap, failures, and repair. The nominal original packer rate is `28,800 / 7.2 = 4,000` cases before startup effects; reported output is computed by the model.
