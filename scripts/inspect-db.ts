import { DatabaseSync } from "node:sqlite";

const db = new DatabaseSync("data/narrative-genesis.db");
console.log(
  db
    .prepare(
      `select d.title, d.description, d.novelty_score, d.momentum_score, d.breadth_score, d.persistence_score, d.confidence_score, n.lifecycle_stage, n.classification_status
       from discoveries d left join narratives n on n.id = d.narrative_id`,
    )
    .all(),
);
console.log(
  db
    .prepare(
      `select a.symbol, a.name, na.membership_reason from narrative_assets na join assets a on a.id = na.asset_id`,
    )
    .all(),
);
const coverage = db.prepare(`select coverage from ingestion_runs order by started_at desc limit 1`).get() as {
  coverage: string;
};
const parsed = JSON.parse(coverage.coverage);
console.log({
  anomalies: parsed.anomalies,
  eligible: parsed.eligibleAssets,
  benchmark: parsed.benchmarkReturn24h,
  rejected: parsed.rejected,
});
