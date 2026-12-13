import { CONFIG, METHODOLOGY_VERSION } from "@/lib/config";
import { all, get, parseJson } from "@/lib/db";

export type DiscoveryCard = {
  id: string;
  narrativeId: string | null;
  title: string;
  description: string | null;
  detectedAt: string;
  firstObservedAt: string;
  stage: string | null;
  status: string;
  classificationStatus: string | null;
  assetCount: number;
  novelty: number | null;
  momentum: number | null;
  breadth: number | null;
  persistence: number | null;
  confidence: number | null;
};

export async function listDiscoveries(sort = "newest"): Promise<DiscoveryCard[]> {
  const order =
    sort === "novelty"
      ? "d.novelty_score DESC"
      : sort === "momentum"
        ? "d.momentum_score DESC"
        : sort === "confidence"
          ? "d.confidence_score DESC"
          : sort === "breadth"
            ? "d.breadth_score DESC"
            : "d.detection_timestamp DESC";
  const rows = await all<{
    id: string;
    narrative_id: string | null;
    title: string;
    description: string | null;
    detection_timestamp: string;
    first_observed_at: string;
    status: string;
    novelty_score: number | null;
    momentum_score: number | null;
    breadth_score: number | null;
    persistence_score: number | null;
    confidence_score: number | null;
    lifecycle_stage: string | null;
    classification_status: string | null;
    asset_count: number | null;
  }>(
    `SELECT d.id, d.narrative_id, d.title, d.description, d.detection_timestamp, d.first_observed_at, d.status,
            d.novelty_score, d.momentum_score, d.breadth_score, d.persistence_score, d.confidence_score,
            n.lifecycle_stage, n.classification_status,
            (SELECT COUNT(*) FROM narrative_assets na WHERE na.narrative_id = d.narrative_id AND na.membership_status = 'active') AS asset_count
     FROM discoveries d
     LEFT JOIN narratives n ON n.id = d.narrative_id
     WHERE d.status = 'active'
     ORDER BY ${order}`,
  );
  return rows.map((row) => ({
    id: row.id,
    narrativeId: row.narrative_id,
    title: row.title,
    description: row.description,
    detectedAt: row.detection_timestamp,
    firstObservedAt: row.first_observed_at,
    stage: row.lifecycle_stage,
    status: row.status,
    classificationStatus: row.classification_status,
    assetCount: row.asset_count ?? 0,
    novelty: row.novelty_score,
    momentum: row.momentum_score,
    breadth: row.breadth_score,
    persistence: row.persistence_score,
    confidence: row.confidence_score,
  }));
}

export async function getOverview() {
  const discoveries = await listDiscoveries("newest");
  const narratives = await all<{ lifecycle_stage: string }>(`SELECT lifecycle_stage FROM narratives`);
  const count = (stage: string) => narratives.filter((row) => row.lifecycle_stage === stage).length;
  const latestRun = await get<{
    finished_at: string | null;
    status: string;
    assets_seen: number | null;
    pools_seen: number | null;
    coverage: string | null;
    error: string | null;
  }>(`SELECT finished_at, status, assets_seen, pools_seen, coverage, error FROM ingestion_runs ORDER BY started_at DESC LIMIT 1`);
  const coverage = parseJson<Record<string, unknown>>(latestRun?.coverage, {});
  const features = await all<{
    symbol: string;
    name: string;
    anomaly_json: string | null;
    return_24h: number | null;
    volume_acceleration: number | null;
    liquidity_usd: number | null;
    asset_id: string;
  }>(
    `SELECT a.symbol, a.name, f.anomaly_json, f.return_24h, f.volume_acceleration, o.liquidity_usd, a.id AS asset_id
     FROM asset_features f
     JOIN assets a ON a.id = f.asset_id
     LEFT JOIN market_observations o ON o.id = (
       SELECT id FROM market_observations WHERE asset_id = a.id ORDER BY observed_at DESC LIMIT 1
     )
     WHERE f.calculated_at = (SELECT MAX(calculated_at) FROM asset_features)
     ORDER BY f.volume_acceleration DESC`,
  );
  const snapshots = await all<{ snapshot_at: string; lifecycle_stage: string; breadth: number }>(
    `SELECT snapshot_at, lifecycle_stage, breadth FROM lifecycle_snapshots ORDER BY snapshot_at ASC`,
  );
  const memberRows = await all<{ symbol: string }>(
    `SELECT a.symbol FROM narrative_assets na JOIN assets a ON a.id = na.asset_id WHERE na.membership_status = 'active'`,
  );
  const memberSymbols = new Set(memberRows.map((row) => row.symbol));
  return {
    methodologyVersion: METHODOLOGY_VERSION,
    discoveries,
    newCount: discoveries.filter((item) => Date.now() - Date.parse(item.firstObservedAt) < 24 * 3600 * 1000).length,
    stages: {
      birth: count("birth"),
      emergence: count("emergence"),
      expansion: count("expansion"),
      saturation: count("saturation"),
      decay: count("decay"),
    },
    latestRun,
    coverage,
    stale: latestRun?.finished_at ? Date.now() - Date.parse(latestRun.finished_at) > CONFIG.staleAfterMinutes * 60 * 1000 : true,
    anomalies: features
      .filter((row) => parseJson<{ flag?: boolean }>(row.anomaly_json, {}).flag && !memberSymbols.has(row.symbol))
      .map((row) => ({
        symbol: row.symbol,
        name: row.name,
        return24h: row.return_24h,
        volumeAcceleration: row.volume_acceleration,
        liquidityUsd: row.liquidity_usd,
        reasons: parseJson<{ reasons?: string[] }>(row.anomaly_json, {}).reasons ?? [],
      })),
    activity: features.slice(0, 12).map((row) => ({
      symbol: row.symbol,
      volumeAcceleration: row.volume_acceleration,
      return24h: row.return_24h,
    })),
    snapshots,
    assetCount: (await get<{ n: number }>(`SELECT COUNT(*) AS n FROM assets`))?.n ?? 0,
    poolCount: (await get<{ n: number }>(`SELECT COUNT(*) AS n FROM pools WHERE is_active = TRUE`))?.n ?? 0,
  };
}

export async function getDiscovery(id: string) {
  const row = await get<{
    id: string;
    narrative_id: string | null;
    title: string;
    description: string | null;
    detection_timestamp: string;
    first_observed_at: string;
    status: string;
    novelty_score: number | null;
    momentum_score: number | null;
    breadth_score: number | null;
    persistence_score: number | null;
    confidence_score: number | null;
    data_quality_score: number | null;
    methodology_version: string;
    evidence: string;
    limitations: string;
    lifecycle_stage: string | null;
    classification_status: string | null;
  }>(
    `SELECT d.*, n.lifecycle_stage, n.classification_status
     FROM discoveries d LEFT JOIN narratives n ON n.id = d.narrative_id WHERE d.id = ?`,
    [id],
  );
  if (!row) return null;
  const assets = row.narrative_id
    ? await all<{
        asset_id: string;
        symbol: string;
        name: string;
        token_address: string;
        image_url: string | null;
        membership_score: number | null;
        membership_reason: string | null;
        price_usd: number | null;
        volume_usd: number | null;
        liquidity_usd: number | null;
        observed_at: string | null;
        return_24h: number | null;
        volume_acceleration: number | null;
        vector_json: unknown;
        pool_metadata: unknown;
      }>(
        `SELECT na.asset_id, a.symbol, a.name, a.token_address, a.image_url, na.membership_score, na.membership_reason,
                o.price_usd, o.volume_usd, o.liquidity_usd, o.observed_at, f.return_24h, f.volume_acceleration, f.vector_json,
                p.metadata AS pool_metadata
         FROM narrative_assets na
         JOIN assets a ON a.id = na.asset_id
         LEFT JOIN market_observations o ON o.id = (
           SELECT id FROM market_observations m WHERE m.asset_id = a.id ORDER BY m.observed_at DESC LIMIT 1
         )
         LEFT JOIN pools p ON p.id = o.pool_id
         LEFT JOIN asset_features f ON f.id = (
           SELECT id FROM asset_features WHERE asset_id = a.id ORDER BY calculated_at DESC LIMIT 1
         )
         WHERE na.narrative_id = ? AND na.membership_status = 'active'
         ORDER BY o.liquidity_usd DESC`,
        [row.narrative_id],
      )
    : [];
  const analogues = await all(
    `SELECT * FROM historical_analogues WHERE discovery_id = ? ORDER BY similarity_score DESC`,
    [id],
  );
  const reports = await all(
    `SELECT id, model, generated_at, summary, content_hash FROM research_reports WHERE discovery_id = ? ORDER BY generated_at DESC`,
    [id],
  );
  const candles = assets[0]
    ? await all<{ candle_at: string; close: number | null; volume_usd: number | null }>(
        `SELECT c.candle_at, c.close, c.volume_usd FROM ohlcv_candles c
         JOIN pools p ON p.id = c.pool_id
         WHERE p.asset_id = ? AND c.timeframe = 'hour'
         ORDER BY c.candle_at ASC`,
        [assets[0].asset_id],
      )
    : [];
  const memberIds = assets.map((asset) => asset.asset_id);
  const memberPlaceholders = memberIds.map(() => "?").join(", ");
  const memberCandles = memberIds.length
    ? await all<{ asset_id: string; candle_at: string; open: number | null; close: number | null; volume_usd: number | null }>(
        `SELECT p.asset_id, c.candle_at, c.open, c.close, c.volume_usd FROM ohlcv_candles c
         JOIN pools p ON p.id = c.pool_id
         WHERE c.timeframe = 'hour' AND p.asset_id IN (${memberPlaceholders})
         ORDER BY c.candle_at ASC`,
        memberIds,
      )
    : [];
  const liquidityTrend = memberIds.length
    ? await all<{ observed_at: string; liquidity_usd: number | null; members: number }>(
        `SELECT observed_at, SUM(liquidity_usd) AS liquidity_usd, COUNT(*) AS members
         FROM market_observations WHERE asset_id IN (${memberPlaceholders})
         GROUP BY observed_at ORDER BY observed_at ASC`,
        memberIds,
      )
    : [];
  const snapshots = row.narrative_id
    ? await all(
        `SELECT snapshot_at, lifecycle_stage, breadth, momentum, volume, liquidity, persistence, confidence, evidence
         FROM lifecycle_snapshots WHERE narrative_id = ? ORDER BY snapshot_at ASC`,
        [row.narrative_id],
      )
    : [];
  return {
    ...row,
    evidence: parseJson<Record<string, unknown>>(row.evidence, {}),
    limitations: parseJson<string[]>(row.limitations, []),
    assets: assets.map(({ vector_json, pool_metadata, ...asset }) => ({
      ...asset,
      pool_created_at: parseJson<{ pool_created_at?: string }>(pool_metadata, {}).pool_created_at ?? null,
      vector: parseJson<Array<number | null>>(vector_json, []).slice(0, 8),
    })),
    analogues,
    reports,
    candles,
    memberCandles,
    liquidityTrend,
    snapshots,
  };
}

export async function listNarratives() {
  return await all<{
    id: string;
    name: string;
    proposed_label: string;
    description: string | null;
    lifecycle_stage: string;
    classification_status: string;
    first_detected_at: string;
    last_detected_at: string;
    current_confidence: number | null;
    current_breadth: number | null;
    current_momentum: number | null;
    current_liquidity: number | null;
    asset_count: number;
  }>(
    `SELECT n.*, (SELECT COUNT(*) FROM narrative_assets na WHERE na.narrative_id = n.id AND na.membership_status = 'active') AS asset_count
     FROM narratives n ORDER BY n.last_detected_at DESC`,
  );
}

export async function getNarrative(id: string) {
  const narrative = await get(`SELECT * FROM narratives WHERE id = ?`, [id]);
  if (!narrative) return null;
  const assets = await all(
    `SELECT na.*, a.symbol, a.name, a.token_address, o.price_usd, o.volume_usd, o.liquidity_usd, o.observed_at
     FROM narrative_assets na JOIN assets a ON a.id = na.asset_id
     LEFT JOIN market_observations o ON o.id = (SELECT id FROM market_observations m WHERE m.asset_id = a.id ORDER BY observed_at DESC LIMIT 1)
     WHERE na.narrative_id = ? ORDER BY na.membership_status, o.liquidity_usd DESC`,
    [id],
  );
  const snapshots = await all(`SELECT * FROM lifecycle_snapshots WHERE narrative_id = ? ORDER BY snapshot_at ASC`, [id]);
  const discovery = await get<{ id: string }>(
    `SELECT id FROM discoveries WHERE narrative_id = ? ORDER BY detection_timestamp DESC LIMIT 1`,
    [id],
  );
  return { narrative, assets, snapshots, discoveryId: discovery?.id ?? null };
}

export async function listReports() {
  return await all<{
    id: string;
    discovery_id: string;
    model: string;
    generated_at: string;
    summary: string;
    content_hash: string;
    title: string | null;
  }>(
    `SELECT r.id, r.discovery_id, r.model, r.generated_at, r.summary, r.content_hash, d.title
     FROM research_reports r LEFT JOIN discoveries d ON d.id = r.discovery_id
     ORDER BY r.generated_at DESC`,
  );
}

export async function getReport(id: string) {
  const report = await get<{
    id: string;
    discovery_id: string;
    narrative_id: string | null;
    generated_at: string;
    model: string;
    prompt_version: string;
    summary: string;
    supporting_evidence: string;
    contradictory_evidence: string;
    historical_context: string;
    invalidation_conditions: string;
    confidence_explanation: string;
    full_report: string;
    content_hash: string;
    title: string | null;
    methodology_version: string | null;
  }>(
    `SELECT r.*, d.title, d.methodology_version FROM research_reports r
     LEFT JOIN discoveries d ON d.id = r.discovery_id WHERE r.id = ?`,
    [id],
  );
  if (!report) return null;
  const receipt = await get(
    `SELECT * FROM solana_receipts WHERE report_id = ? ORDER BY created_at DESC LIMIT 1`,
    [id],
  );
  const storedAnalogues = await all(
    `SELECT similarity_score, outcome, observed_duration, supporting_features, limitations, comparison_method
     FROM historical_analogues WHERE discovery_id = ? ORDER BY similarity_score DESC`,
    [report.discovery_id],
  );
  return {
    ...report,
    storedAnalogues,
    supporting_evidence: parseJson(report.supporting_evidence, []),
    contradictory_evidence: parseJson(report.contradictory_evidence, []),
    historical_context: parseJson(report.historical_context, []),
    invalidation_conditions: parseJson<string[]>(report.invalidation_conditions, []),
    full_report: parseJson<Record<string, unknown>>(report.full_report, {}),
    receipt,
  };
}

export async function getRotationInputs() {
  const narratives = await all<{
    id: string;
    proposed_label: string;
    lifecycle_stage: string;
    classification_status: string;
  }>(`SELECT id, proposed_label, lifecycle_stage, classification_status FROM narratives ORDER BY last_detected_at DESC`);
  const snapshots = await all<{
    narrative_id: string;
    snapshot_at: string;
    volume: number | null;
    liquidity: number | null;
    breadth: number | null;
    evidence: unknown;
  }>(`SELECT narrative_id, snapshot_at, volume, liquidity, breadth, evidence FROM lifecycle_snapshots ORDER BY snapshot_at ASC`);
  const members = await all<{
    narrative_id: string;
    symbol: string;
    liquidity_usd: number | null;
    market_cap_usd: number | null;
  }>(
    `SELECT na.narrative_id, a.symbol, o.liquidity_usd, o.market_cap_usd
     FROM narrative_assets na
     JOIN assets a ON a.id = na.asset_id
     LEFT JOIN market_observations o ON o.id = (
       SELECT id FROM market_observations m WHERE m.asset_id = na.asset_id ORDER BY m.observed_at DESC LIMIT 1
     )
     WHERE na.membership_status = 'active'`,
  );
  return { narratives, snapshots, members };
}
