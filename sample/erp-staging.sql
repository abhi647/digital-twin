CREATE TABLE twin_run_result_staging (
  source_run_id TEXT NOT NULL,
  scenario_id TEXT NOT NULL,
  seed INTEGER NOT NULL,
  good_cases INTEGER NOT NULL,
  target_gap INTEGER NOT NULL,
  completed_at_utc TEXT NOT NULL,
  imported_at_utc TEXT,
  PRIMARY KEY (source_run_id, seed)
);
-- Map results.runId -> source_run_id, results.scenarioId -> scenario_id,
-- perSeed[].goodCases -> good_cases, perSeed[].targetGap -> target_gap.
-- SAP should consume this through the customer's approved integration layer.
