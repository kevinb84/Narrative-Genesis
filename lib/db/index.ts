import fs from "node:fs";
import path from "node:path";
import pg from "pg";

export type JsonParam = { readonly __json: string };
export type SqlValue = string | number | null | JsonParam;

export function asJson(value: unknown): JsonParam {
  return { __json: JSON.stringify(value ?? null) };
}

function isJsonParam(value: SqlValue | undefined): value is JsonParam {
  return typeof value === "object" && value !== null && "__json" in value;
}

function loadLocalEnv() {
  const file = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const index = trimmed.indexOf("=");
    const key = trimmed.slice(0, index);
    if (process.env[key]) continue;
    let value = trimmed.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

pg.types.setTypeParser(20, (value) => Number(value));

let pool: pg.Pool | null = null;

function databaseUrl(): string {
  loadLocalEnv();
  return process.env.DATABASE_URL?.trim() ?? "";
}

export function databaseDriver(): "postgres" | "sqlite" {
  return databaseUrl().startsWith("postgres") ? "postgres" : "sqlite";
}

function postgresPool(): pg.Pool {
  if (pool) return pool;
  const connectionString = databaseUrl();
  const pooled = connectionString.includes("pooler.supabase.com");
  pool = new pg.Pool({
    connectionString,
    max: pooled ? 1 : 3,
    idleTimeoutMillis: pooled ? 5_000 : 10_000,
    connectionTimeoutMillis: 15000,
    ssl: connectionString.includes("supabase") ? { rejectUnauthorized: false } : undefined,
  });
  return pool;
}

type SqliteStatement = {
  all(...params: Array<string | number | null>): unknown[];
  run(...params: Array<string | number | null>): unknown;
};

type SqliteDatabase = {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
};

let database: SqliteDatabase | null = null;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY,
  network TEXT NOT NULL,
  token_address TEXT NOT NULL,
  coingecko_coin_id TEXT,
  name TEXT NOT NULL,
  symbol TEXT NOT NULL,
  description TEXT,
  image_url TEXT,
  website_url TEXT,
  category_metadata TEXT,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  metadata_updated_at TEXT,
  UNIQUE(network, token_address)
);
CREATE TABLE IF NOT EXISTS pools (
  id TEXT PRIMARY KEY,
  network TEXT NOT NULL,
  asset_id TEXT NOT NULL,
  pool_address TEXT NOT NULL,
  dex_name TEXT,
  base_token_address TEXT,
  quote_token_address TEXT,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  metadata TEXT,
  UNIQUE(network, pool_address)
);
CREATE TABLE IF NOT EXISTS market_observations (
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL,
  pool_id TEXT,
  observed_at TEXT NOT NULL,
  retrieved_at TEXT NOT NULL,
  price_usd REAL,
  volume_usd REAL,
  liquidity_usd REAL,
  market_cap_usd REAL,
  fully_diluted_valuation_usd REAL,
  buys REAL,
  sells REAL,
  transactions REAL,
  source TEXT NOT NULL,
  raw_payload TEXT
);
CREATE INDEX IF NOT EXISTS idx_obs_asset ON market_observations(asset_id, observed_at);
CREATE INDEX IF NOT EXISTS idx_obs_pool ON market_observations(pool_id, observed_at);
CREATE INDEX IF NOT EXISTS idx_obs_time ON market_observations(observed_at);
CREATE TABLE IF NOT EXISTS ohlcv_candles (
  id TEXT PRIMARY KEY,
  pool_id TEXT NOT NULL,
  timeframe TEXT NOT NULL,
  candle_at TEXT NOT NULL,
  open REAL,
  high REAL,
  low REAL,
  close REAL,
  volume_usd REAL,
  retrieved_at TEXT NOT NULL,
  UNIQUE(pool_id, timeframe, candle_at)
);
CREATE TABLE IF NOT EXISTS asset_features (
  id TEXT PRIMARY KEY,
  asset_id TEXT NOT NULL,
  calculated_at TEXT NOT NULL,
  return_1h REAL,
  return_4h REAL,
  return_24h REAL,
  return_7d REAL,
  volume_change_24h REAL,
  volume_acceleration REAL,
  liquidity_change_24h REAL,
  volatility_24h REAL,
  relative_strength REAL,
  activity_score REAL,
  data_quality_score REAL NOT NULL,
  feature_version TEXT NOT NULL,
  vector_json TEXT NOT NULL,
  anomaly_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_features_asset ON asset_features(asset_id, calculated_at);
CREATE TABLE IF NOT EXISTS narratives (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  proposed_label TEXT NOT NULL,
  description TEXT,
  lifecycle_stage TEXT NOT NULL,
  classification_status TEXT NOT NULL,
  first_detected_at TEXT NOT NULL,
  last_detected_at TEXT NOT NULL,
  current_confidence REAL,
  current_breadth REAL,
  current_momentum REAL,
  current_liquidity REAL,
  metadata TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS discoveries (
  id TEXT PRIMARY KEY,
  narrative_id TEXT,
  title TEXT NOT NULL,
  description TEXT,
  detection_timestamp TEXT NOT NULL,
  first_observed_at TEXT NOT NULL,
  status TEXT NOT NULL,
  novelty_score REAL,
  momentum_score REAL,
  breadth_score REAL,
  persistence_score REAL,
  confidence_score REAL,
  data_quality_score REAL,
  methodology_version TEXT NOT NULL,
  evidence TEXT NOT NULL,
  limitations TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS narrative_assets (
  id TEXT PRIMARY KEY,
  narrative_id TEXT NOT NULL,
  asset_id TEXT NOT NULL,
  membership_score REAL,
  membership_reason TEXT,
  first_associated_at TEXT NOT NULL,
  last_associated_at TEXT NOT NULL,
  membership_status TEXT NOT NULL,
  UNIQUE(narrative_id, asset_id)
);
CREATE TABLE IF NOT EXISTS lifecycle_snapshots (
  id TEXT PRIMARY KEY,
  narrative_id TEXT NOT NULL,
  snapshot_at TEXT NOT NULL,
  lifecycle_stage TEXT NOT NULL,
  breadth REAL,
  momentum REAL,
  volume REAL,
  liquidity REAL,
  persistence REAL,
  confidence REAL,
  evidence TEXT
);
CREATE TABLE IF NOT EXISTS historical_analogues (
  id TEXT PRIMARY KEY,
  discovery_id TEXT NOT NULL,
  historical_narrative_id TEXT,
  similarity_score REAL,
  comparison_method TEXT NOT NULL,
  outcome TEXT NOT NULL,
  observed_duration TEXT,
  supporting_features TEXT,
  limitations TEXT
);
CREATE TABLE IF NOT EXISTS research_reports (
  id TEXT PRIMARY KEY,
  discovery_id TEXT NOT NULL,
  narrative_id TEXT,
  generated_at TEXT NOT NULL,
  model TEXT NOT NULL,
  prompt_version TEXT NOT NULL,
  summary TEXT NOT NULL,
  supporting_evidence TEXT NOT NULL,
  contradictory_evidence TEXT NOT NULL,
  historical_context TEXT NOT NULL,
  invalidation_conditions TEXT NOT NULL,
  confidence_explanation TEXT NOT NULL,
  full_report TEXT NOT NULL,
  content_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS solana_receipts (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  transaction_signature TEXT,
  network TEXT NOT NULL,
  wallet_address TEXT,
  explorer_url TEXT,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ingestion_runs (
  id TEXT PRIMARY KEY,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL,
  source TEXT NOT NULL,
  assets_seen INTEGER,
  pools_seen INTEGER,
  error TEXT,
  coverage TEXT
);
`;

async function sqliteDb(): Promise<SqliteDatabase> {
  if (database) return database;
  const { DatabaseSync } = (await import("node:sqlite")) as {
    DatabaseSync: new (filename: string) => SqliteDatabase;
  };
  const directory = path.join(process.cwd(), "data");
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, "narrative-genesis.db");
  const opened = new DatabaseSync(file);
  opened.exec("PRAGMA journal_mode = WAL;");
  opened.exec("PRAGMA foreign_keys = ON;");
  opened.exec(SCHEMA);
  database = opened;
  return opened;
}

function compile(sql: string, params: SqlValue[], postgres: boolean): { text: string; values: Array<string | number | null> } {
  let out = "";
  const values: Array<string | number | null> = [];
  for (let i = 0; i < sql.length; i += 1) {
    const char = sql[i];
    if (char === "'") {
      out += char;
      i += 1;
      while (i < sql.length) {
        out += sql[i];
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            out += sql[i + 1];
            i += 2;
            continue;
          }
          break;
        }
        i += 1;
      }
      continue;
    }
    if (char !== "?") {
      out += char;
      continue;
    }
    const castMatch = /^::([a-z_][a-z0-9_]*)/i.exec(sql.slice(i + 1));
    if (castMatch) i += castMatch[0].length;
    const param = params[values.length];
    const json = isJsonParam(param);
    values.push(json ? param.__json : (param ?? null));
    const cast = postgres ? (json ? "::jsonb" : castMatch ? `::${castMatch[1] === "json" ? "jsonb" : castMatch[1]}` : "") : "";
    out += postgres ? `$${values.length}${cast}` : "?";
  }
  return { text: out, values };
}

function normalize<T>(row: Record<string, unknown>): T {
  const copy: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    copy[key] = value instanceof Date ? value.toISOString() : value;
  }
  return copy as T;
}

export async function all<T>(sql: string, params: SqlValue[] = []): Promise<T[]> {
  if (databaseDriver() === "postgres") {
    const compiled = compile(sql, params, true);
    const result = await postgresPool().query(compiled.text, compiled.values);
    return result.rows.map((row) => normalize<T>(row as Record<string, unknown>));
  }
  const compiled = compile(sql, params, false);
  const rows = (await sqliteDb()).prepare(compiled.text).all(...compiled.values);
  return rows as T[];
}

export async function get<T>(sql: string, params: SqlValue[] = []): Promise<T | undefined> {
  const rows = await all<T>(sql, params);
  return rows[0];
}

export async function run(sql: string, params: SqlValue[] = []): Promise<void> {
  if (databaseDriver() === "postgres") {
    const compiled = compile(sql, params, true);
    await postgresPool().query(compiled.text, compiled.values);
    return;
  }
  const compiled = compile(sql, params, false);
  (await sqliteDb()).prepare(compiled.text).run(...compiled.values);
}

export function parseJson<T>(value: unknown, fallback: T): T {
  if (value == null || value === "") return fallback;
  if (typeof value === "object") return value as T;
  if (typeof value !== "string") return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}
