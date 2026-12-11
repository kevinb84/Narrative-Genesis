import { DatabaseSync } from "node:sqlite";

const db = new DatabaseSync("data/narrative-genesis.db");
const row = db
  .prepare(
    `select id, model, substr(summary, 1, 400) as summary, substr(confidence_explanation, 1, 240) as confidence
     from research_reports where id = ?`,
  )
  .get("51a65ff8-38ff-4335-a759-cf62014a24f0");
console.log(row);
