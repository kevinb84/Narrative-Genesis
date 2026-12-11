import { DatabaseSync } from "node:sqlite";

const db = new DatabaseSync("data/narrative-genesis.db");
console.log("candles", db.prepare("select count(*) as n from ohlcv_candles").get());
console.log(
  "with description",
  db.prepare("select count(*) as n from assets where description is not null and length(description) > 0").get(),
);
console.log(
  "with categories",
  db.prepare("select count(*) as n from assets where category_metadata is not null").get(),
);
console.log(
  db
    .prepare(
      `select d.title, n.lifecycle_stage, n.classification_status, d.confidence_score
       from discoveries d left join narratives n on n.id = d.narrative_id`,
    )
    .all(),
);
