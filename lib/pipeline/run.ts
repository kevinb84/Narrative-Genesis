import { CONFIG, FEATURE_VERSION, METHODOLOGY_VERSION } from "@/lib/config";
import { coinGeckoGet } from "@/lib/coingecko/client";
import { dedupePools, parseOhlcv, parsePoolList, parseTokenInfo, type ParsedPool } from "@/lib/coingecko/parse";
import { all, get, run } from "@/lib/db";
import { classifyCluster } from "@/lib/engine/classify";
import {
  clampScore,
  clip,
  closeVolatility,
  dataQualityScore,
  formClusters,
  herfindahl,
  jaccard,
  liquidityChange,
  mean,
  median,
  nextLifecycle,
  percentToReturn,
  priceReturn,
  returnOverBars,
  robustZ,
  scoreCluster,
  volumeAcceleration,
  type LifecyclePoint,
} from "@/lib/engine/math";
import { log } from "@/lib/log";
import { buildDeterministicReport } from "@/lib/research/brief";

type FeatureRow = {
  assetId: string;
  address: string;
  symbol: string;
  name: string;
  poolId: string;
  poolAddress: string;
  poolCreatedAt: string | null;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volume24h: number | null;
  return1h: number | null;
  return4h: number | null;
  return6h: number | null;
  return24h: number | null;
  return7d: number | null;
  volumeAcceleration: number | null;
  liquidityChange: number | null;
  volatility: number | null;
  activity: number | null;
  vector: Array<number | null>;
  anomalous: boolean;
  anomalyReasons: string[];
  dataQuality: number;
  categories: string[];
  description: string | null;
  honeypot: boolean | null;
};

export type PipelineResult = {
  status: "completed" | "skipped" | "failed";
  runId: string;
  assets: number;
  pools: number;
  discoveries: number;
  rejected: number;
  message: string;
};

let inflight: Promise<PipelineResult> | null = null;

export function runPipeline(force = false): Promise<PipelineResult> {
  if (inflight) return inflight;
  inflight = execute(force).finally(() => {
    inflight = null;
  });
  return inflight;
}

async function execute(force: boolean): Promise<PipelineResult> {
  const runId = crypto.randomUUID();
  const startedAt = new Date().toISOString();
  const recent = get<{ finished_at: string; status: string }>(
    `SELECT finished_at, status FROM ingestion_runs WHERE status = 'completed' ORDER BY finished_at DESC LIMIT 1`,
  );
  if (!force && recent?.finished_at && Date.now() - Date.parse(recent.finished_at) < CONFIG.pipelineCooldownMs) {
    return {
      status: "skipped",
      runId,
      assets: 0,
      pools: 0,
      discoveries: 0,
      rejected: 0,
      message: "A completed ingestion already ran within the cooldown window.",
    };
  }

  run(
    `INSERT INTO ingestion_runs (id, started_at, status, source) VALUES (?, ?, 'running', 'coingecko')`,
    [runId, startedAt],
  );

  try {
    const trending = await coinGeckoGet(
      "/onchain/networks/solana/trending_pools?include=base_token,quote_token,dex&page=1",
      0,
    );
    const fresh = await coinGeckoGet("/onchain/networks/solana/new_pools?include=base_token,quote_token,dex&page=1", 0);
    const eligible = dedupePools([...parsePoolList(trending), ...parsePoolList(fresh)]);
    const retrievedAt = new Date().toISOString();
    const prepared = eligible.map((pool) => prepareAsset(pool, retrievedAt));
    const universeReturns = prepared
      .map((row) => row.return24h)
      .filter((value): value is number => value !== null);
    const benchmark = median(universeReturns);

    const withRelative: FeatureRow[] = prepared.map((row) => {
      const relative = row.return24h === null || benchmark === null ? null : row.return24h - benchmark;
      return { ...row, vector: buildRawVector(row, relative) };
    });

    const normalized = normalize(withRelative);
    const calculatedAt = new Date().toISOString();
    for (const row of normalized) {
      run(
        `INSERT INTO asset_features (
          id, asset_id, calculated_at, return_1h, return_4h, return_24h, return_7d,
          volume_change_24h, volume_acceleration, liquidity_change_24h, volatility_24h,
          relative_strength, activity_score, data_quality_score, feature_version, vector_json, anomaly_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          row.assetId,
          calculatedAt,
          row.return1h,
          row.return4h,
          row.return24h,
          row.return7d,
          null,
          row.volumeAcceleration,
          row.liquidityChange,
          row.volatility,
          row.vector[7],
          row.activity,
          row.dataQuality,
          FEATURE_VERSION,
          JSON.stringify(row.vector),
          JSON.stringify({ flag: row.anomalous, reasons: row.anomalyReasons, names: CONFIG.featureNames }),
        ],
      );
    }

    const { accepted, rejected } = formClusters(
      normalized.map((row) => ({
        id: row.assetId,
        liquidityUsd: row.liquidityUsd,
        vector: row.vector.map((value, index) => (index >= 8 ? null : value)),
        anomalous: row.anomalous,
      })),
      normalized.length,
    );

    const infoTargets = unique(
      accepted.flatMap((cluster) => cluster.memberIds).concat(normalized.filter((row) => row.anomalous).map((row) => row.assetId)),
    ).slice(0, CONFIG.maxTokenInfoPerRun);
    for (const assetId of infoTargets) {
      const row = normalized.find((item) => item.assetId === assetId);
      if (!row) continue;
      try {
        const payload = await coinGeckoGet(`/onchain/networks/solana/tokens/${row.address}/info`, 0);
        const info = parseTokenInfo(payload);
        if (!info) continue;
        row.categories = info.categories;
        row.description = info.description;
        row.honeypot = info.isHoneypot;
        run(
          `UPDATE assets SET description = ?, image_url = COALESCE(?, image_url), website_url = ?,
           coingecko_coin_id = COALESCE(?, coingecko_coin_id), category_metadata = ?, metadata_updated_at = ?
           WHERE id = ?`,
          [
            info.description,
            info.imageUrl,
            info.websiteUrl,
            info.coingeckoCoinId,
            JSON.stringify({ categories: info.categories, holders: info.holders, gt_score: info.gtScore, is_honeypot: info.isHoneypot }),
            retrievedAt,
            assetId,
          ],
        );
      } catch (error) {
        log("warn", "Token info unavailable", {
          asset: row.symbol,
          error: error instanceof Error ? error.message : "unknown",
        });
      }
    }

    const candleTargets = accepted.flatMap((cluster) => cluster.memberIds).slice(0, CONFIG.maxOhlcvPerRun);
    for (const assetId of candleTargets) {
      const row = normalized.find((item) => item.assetId === assetId);
      if (!row) continue;
      try {
        const payload = await coinGeckoGet(
          `/onchain/networks/solana/pools/${row.poolAddress}/ohlcv/hour?aggregate=1&limit=48`,
          0,
        );
        const candles = parseOhlcv(payload).sort((a, b) => Date.parse(b.candleAt) - Date.parse(a.candleAt));
        for (const candle of candles) {
          run(
            `INSERT INTO ohlcv_candles (id, pool_id, timeframe, candle_at, open, high, low, close, volume_usd, retrieved_at)
             VALUES (?, ?, 'hour', ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(pool_id, timeframe, candle_at) DO UPDATE SET
               close = excluded.close, volume_usd = excluded.volume_usd, retrieved_at = excluded.retrieved_at`,
            [
              crypto.randomUUID(),
              row.poolId,
              candle.candleAt,
              candle.open,
              candle.high,
              candle.low,
              candle.close,
              candle.volumeUsd,
              retrievedAt,
            ],
          );
        }
        const closes = candles.map((candle) => candle.close).filter((close): close is number => close !== null && close > 0);
        row.volatility = closeVolatility([...closes].reverse());
        row.return4h = returnOverBars(closes, 4);
        run(
          `UPDATE asset_features SET volatility_24h = ?, return_4h = ? WHERE asset_id = ? AND calculated_at = ?`,
          [row.volatility, row.return4h, row.assetId, calculatedAt],
        );
        const daily = closes.length > 24 ? returnOverBars(closes, 24) : null;
        if (daily !== null) row.return24h = row.return24h ?? daily;
      } catch (error) {
        log("warn", "OHLCV unavailable", {
          pool: row.poolAddress,
          error: error instanceof Error ? error.message : "unknown",
        });
      }
    }

    let discoveryCount = 0;
    for (const cluster of accepted) {
      const members = cluster.memberIds
        .map((id) => normalized.find((row) => row.assetId === id))
        .filter((row): row is FeatureRow => Boolean(row));
      if (members.length < CONFIG.minClusterSize) continue;
      const stored = persistCluster(members, cluster.edges, cluster.meanCosine, calculatedAt);
      if (stored) discoveryCount += 1;
    }

    const coverage = {
      network: "solana",
      universe: "CoinGecko Solana trending pools page 1 and new pools page 1",
      eligibleAssets: normalized.length,
      rawPools: parsePoolList(trending).length + parsePoolList(fresh).length,
      anomalyThreshold: CONFIG.anomalyZ,
      anomalies: normalized.filter((row) => row.anomalous).length,
      acceptedClusters: accepted.length,
      rejected,
      benchmarkReturn24h: benchmark,
      historicalNote:
        "Historical cluster comparison uses only clusters stored by Narrative Genesis. Provider OHLCV for new pools is often shorter than 7 days.",
      limitations: [
        process.env.COINGECKO_API_KEY
          ? "Reads use the CoinGecko Analyst plan on pro-api.coingecko.com. The universe is still page 1 of Solana trending pools plus page 1 of new pools after quality filters, not every Solana asset."
          : "Public onchain calls are rate limited. Without an API key, pool, token, and candle reads use the GeckoTerminal v2 mirror of CoinGecko on-chain data. This run does not cover the full Solana token universe.",
        process.env.COINGECKO_API_KEY
          ? "Network list and megafilter are available on this plan and were verified. Discovery still uses trending and new pools so the universe stays defined."
          : "/onchain/networks and /onchain/pools/megafilter returned 401 without an API key and were not used.",
        "4-hour and 7-day returns stay empty unless hourly candles cover those windows.",
        "Anomaly scores are relative to this eligible universe, not the entire crypto market.",
      ],
    };

    run(
      `UPDATE ingestion_runs SET finished_at = ?, status = 'completed', assets_seen = ?, pools_seen = ?, coverage = ? WHERE id = ?`,
      [new Date().toISOString(), normalized.length, eligible.length, JSON.stringify(coverage), runId],
    );

    return {
      status: "completed",
      runId,
      assets: normalized.length,
      pools: eligible.length,
      discoveries: discoveryCount,
      rejected: rejected.length,
      message: `Stored ${normalized.length} Solana assets and ${discoveryCount} active clusters.`,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Ingestion failed";
    log("error", "Pipeline failed", { error: message });
    run(`UPDATE ingestion_runs SET finished_at = ?, status = 'failed', error = ? WHERE id = ?`, [
      new Date().toISOString(),
      message,
      runId,
    ]);
    return { status: "failed", runId, assets: 0, pools: 0, discoveries: 0, rejected: 0, message };
  }
}

function prepareAsset(pool: ParsedPool, retrievedAt: string): FeatureRow {
  const existingAsset = get<{ id: string }>(
    `SELECT id FROM assets WHERE network = 'solana' AND token_address = ?`,
    [pool.asset.address],
  );
  const assetId = existingAsset?.id ?? crypto.randomUUID();
  if (!existingAsset) {
    run(
      `INSERT INTO assets (
        id, network, token_address, coingecko_coin_id, name, symbol, image_url, first_seen_at, last_seen_at
      ) VALUES (?, 'solana', ?, ?, ?, ?, ?, ?, ?)`,
      [assetId, pool.asset.address, pool.asset.coingeckoCoinId, pool.asset.name, pool.asset.symbol, pool.asset.imageUrl, retrievedAt, retrievedAt],
    );
  } else {
    run(
      `UPDATE assets SET name = ?, symbol = ?, image_url = COALESCE(?, image_url),
       coingecko_coin_id = COALESCE(?, coingecko_coin_id), last_seen_at = ? WHERE id = ?`,
      [pool.asset.name, pool.asset.symbol, pool.asset.imageUrl, pool.asset.coingeckoCoinId, retrievedAt, assetId],
    );
  }

  const existingPool = get<{ id: string }>(
    `SELECT id FROM pools WHERE network = 'solana' AND pool_address = ?`,
    [pool.poolAddress],
  );
  const poolId = existingPool?.id ?? crypto.randomUUID();
  if (!existingPool) {
    run(
      `INSERT INTO pools (
        id, network, asset_id, pool_address, dex_name, base_token_address, quote_token_address,
        first_seen_at, last_seen_at, is_active, metadata
      ) VALUES (?, 'solana', ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        poolId,
        assetId,
        pool.poolAddress,
        pool.dexName,
        pool.asset.address,
        pool.quote?.address ?? null,
        retrievedAt,
        retrievedAt,
        JSON.stringify({ name: pool.name, pool_created_at: pool.poolCreatedAt }),
      ],
    );
  } else {
    run(`UPDATE pools SET last_seen_at = ?, is_active = 1, dex_name = ?, metadata = ? WHERE id = ?`, [
      retrievedAt,
      pool.dexName,
      JSON.stringify({ name: pool.name, pool_created_at: pool.poolCreatedAt }),
      poolId,
    ]);
  }

  const previous = get<{ liquidity_usd: number | null; volume_usd: number | null; observed_at: string }>(
    `SELECT liquidity_usd, volume_usd, observed_at FROM market_observations
     WHERE asset_id = ? AND source = 'coingecko_pool_snapshot' ORDER BY observed_at DESC LIMIT 1`,
    [assetId],
  );

  run(
    `INSERT INTO market_observations (
      id, asset_id, pool_id, observed_at, retrieved_at, price_usd, volume_usd, liquidity_usd,
      market_cap_usd, fully_diluted_valuation_usd, buys, sells, transactions, source, raw_payload
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'coingecko_pool_snapshot', ?)`,
    [
      crypto.randomUUID(),
      assetId,
      poolId,
      retrievedAt,
      retrievedAt,
      pool.priceUsd,
      pool.volume.h24 ?? null,
      pool.liquidityUsd,
      pool.marketCapUsd,
      pool.fdvUsd,
      pool.buys24h,
      pool.sells24h,
      pool.transactions24h,
      JSON.stringify(pool.raw),
    ],
  );

  const return1h = percentToReturn(pool.priceChange.h1);
  const return6h = percentToReturn(pool.priceChange.h6);
  const return24h = percentToReturn(pool.priceChange.h24);
  const acceleration = volumeAcceleration(pool.volume.h1 ?? null, pool.volume.h24 ?? null);
  const liqChange = liquidityChange(pool.liquidityUsd, previous?.liquidity_usd ?? null);
  const qualityInputs = [pool.priceUsd, pool.volume.h24 ?? null, pool.liquidityUsd, return1h, return24h, acceleration, pool.transactions24h];

  return {
    assetId,
    address: pool.asset.address,
    symbol: pool.asset.symbol,
    name: pool.asset.name,
    poolId,
    poolAddress: pool.poolAddress,
    poolCreatedAt: pool.poolCreatedAt,
    priceUsd: pool.priceUsd,
    liquidityUsd: pool.liquidityUsd,
    volume24h: pool.volume.h24 ?? null,
    return1h,
    return4h: null,
    return6h,
    return24h,
    return7d: null,
    volumeAcceleration: acceleration,
    liquidityChange: liqChange,
    volatility: null,
    activity: pool.transactions24h,
    vector: [],
    anomalous: false,
    anomalyReasons: [],
    dataQuality: dataQualityScore(qualityInputs),
    categories: [],
    description: null,
    honeypot: null,
  };
}

function buildRawVector(row: FeatureRow, relative: number | null): Array<number | null> {
  return [
    row.return1h,
    row.return6h,
    row.return24h,
    row.return7d,
    row.volumeAcceleration === null ? null : Math.log(Math.max(row.volumeAcceleration, 1e-6)),
    row.liquidityChange,
    row.volatility,
    relative,
    row.activity === null || row.activity < 0 ? null : Math.log1p(row.activity),
    row.liquidityUsd === null || row.liquidityUsd <= 0 ? null : Math.log(row.liquidityUsd),
  ];
}

function normalize(rows: FeatureRow[]): FeatureRow[] {
  const columns = CONFIG.featureNames.map((_, index) =>
    rows.map((row) => row.vector[index]).filter((value): value is number => value !== null && Number.isFinite(value)),
  );
  return rows.map((row) => {
    const vector = row.vector.map((value, index) => {
      if (value === null) return null;
      const z = robustZ(value, columns[index]);
      return z === null ? null : clip(z);
    });
    const reasons: string[] = [];
    const watched = [
      [0, "1h return"],
      [2, "24h return"],
      [4, "volume acceleration"],
      [5, "liquidity change"],
      [7, "relative strength"],
    ] as const;
    for (const [index, label] of watched) {
      const z = vector[index];
      if (z !== null && Math.abs(z) >= CONFIG.anomalyZ) reasons.push(`${label} robust z ${z.toFixed(2)}`);
    }
    return { ...row, vector, anomalous: reasons.length > 0, anomalyReasons: reasons };
  });
}

function persistCluster(
  members: FeatureRow[],
  edges: Array<{ left: string; right: string; cosine: number; overlap: number }>,
  meanCosine: number,
  detectedAt: string,
): boolean {
  const addresses = members.map((member) => member.address);
  const narratives = all<{ id: string; metadata: string | null; first_detected_at: string; lifecycle_stage: string }>(
    `SELECT id, metadata, first_detected_at, lifecycle_stage FROM narratives`,
  );
  let narrativeId: string | null = null;
  let best = 0;
  for (const narrative of narratives) {
    const metadata = narrative.metadata ? (JSON.parse(narrative.metadata) as { addresses?: string[] }) : {};
    const score = jaccard(addresses, metadata.addresses ?? []);
    if (score > best) {
      best = score;
      narrativeId = narrative.id;
    }
  }
  if (best < 0.4) narrativeId = null;

  const history = narrativeId
    ? all<{ lifecycle_stage: string; breadth: number; momentum: number; evidence: string | null }>(
        `SELECT lifecycle_stage, breadth, momentum, evidence FROM lifecycle_snapshots WHERE narrative_id = ? ORDER BY snapshot_at ASC`,
        [narrativeId],
      )
    : [];
  const historyPoints: LifecyclePoint[] = history.map((snapshot) => {
    const evidence = snapshot.evidence ? (JSON.parse(snapshot.evidence) as { memberCount?: number }) : {};
    return {
      stage: snapshot.lifecycle_stage as LifecyclePoint["stage"],
      breadth: snapshot.breadth,
      momentum: snapshot.momentum,
      memberCount: evidence.memberCount ?? 0,
    };
  });

  const label = classifyCluster(
    members.map((member) => ({
      symbol: member.symbol,
      name: member.name,
      categories: member.categories,
      description: member.description,
      honeypot: member.honeypot,
    })),
  );
  if (members.filter((member) => member.honeypot === true).length > members.length / 2) {
    log("info", "Cluster rejected after metadata review", { reason: "majority honeypot flags" });
    return false;
  }

  const ages = members
    .map((member) => (member.poolCreatedAt ? (Date.now() - Date.parse(member.poolCreatedAt)) / 36e5 : null))
    .filter((age): age is number => age !== null && Number.isFinite(age));
  const poolAgeHours = ages.length ? Math.min(...ages) : null;
  const prior = findAnalogues(members, narrativeId);
  const hhi = herfindahl(members.map((member) => member.liquidityUsd ?? 0));
  const volumeZ = mean(members.map((member) => member.vector[4]).filter((value): value is number => value !== null));
  const relativeZ = mean(members.map((member) => member.vector[7]).filter((value): value is number => value !== null));
  const scores = scoreCluster({
    poolAgeHours,
    bestHistoricalSimilarity: prior.bestSimilarity,
    volumeZ,
    relativeZ,
    memberCount: members.length,
    liquidityHhi: hhi,
    consecutiveDetections: history.length + 1,
    dataQuality: mean(members.map((member) => member.dataQuality)) ?? 0,
    meanPairwiseCosine: meanCosine,
    metadataAgreement: label.metadataAgreement,
  });
  const lifecycle = nextLifecycle(historyPoints, {
    breadth: scores.breadth,
    momentum: scores.momentum,
    memberCount: members.length,
  });

  const now = detectedAt;
  if (!narrativeId) {
    narrativeId = crypto.randomUUID();
    run(
      `INSERT INTO narratives (
        id, name, proposed_label, description, lifecycle_stage, classification_status,
        first_detected_at, last_detected_at, current_confidence, current_breadth, current_momentum,
        current_liquidity, metadata, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        narrativeId,
        label.proposedLabel,
        label.proposedLabel,
        label.description,
        lifecycle.stage,
        label.classificationStatus,
        now,
        now,
        scores.confidence,
        scores.breadth,
        scores.momentum,
        members.reduce((sum, member) => sum + (member.liquidityUsd ?? 0), 0),
        JSON.stringify({ addresses, sharedMetadata: label.sharedMetadata, contradictory: label.contradictory }),
        now,
        now,
      ],
    );
  } else {
    run(
      `UPDATE narratives SET name = ?, proposed_label = ?, description = ?, lifecycle_stage = ?,
       classification_status = ?, last_detected_at = ?, current_confidence = ?, current_breadth = ?,
       current_momentum = ?, current_liquidity = ?, metadata = ?, updated_at = ? WHERE id = ?`,
      [
        label.proposedLabel,
        label.proposedLabel,
        label.description,
        lifecycle.stage,
        label.classificationStatus,
        now,
        scores.confidence,
        scores.breadth,
        scores.momentum,
        members.reduce((sum, member) => sum + (member.liquidityUsd ?? 0), 0),
        JSON.stringify({ addresses, sharedMetadata: label.sharedMetadata, contradictory: label.contradictory }),
        now,
        narrativeId,
      ],
    );
  }

  const recentDiscovery = get<{ id: string; detection_timestamp: string }>(
    `SELECT id, detection_timestamp FROM discoveries WHERE narrative_id = ? AND status = 'active' ORDER BY detection_timestamp DESC LIMIT 1`,
    [narrativeId],
  );
  const reuse =
    recentDiscovery && Date.now() - Date.parse(recentDiscovery.detection_timestamp) < 6 * 60 * 60 * 1000
      ? recentDiscovery.id
      : null;
  const discoveryId = reuse ?? crypto.randomUUID();
  const limitations = [
    "Cluster similarity is cosine distance on robust-z market features. It is not proof of a shared business.",
    "The eligible universe is a filtered slice of Solana trending and new pools, not every Solana asset.",
    label.classificationStatus === "unclassified"
      ? "No majority metadata theme was found."
      : "The narrative name is a hypothesis.",
    prior.limitations,
  ];
  const evidence = {
    methodologyVersion: METHODOLOGY_VERSION,
    featureVersion: FEATURE_VERSION,
    relationship: "cosine similarity of clipped robust-z feature vectors",
    minCosine: CONFIG.minCosine,
    meanCosine,
    edges: edges.map((edge) => ({
      ...edge,
      leftSymbol: members.find((member) => member.assetId === edge.left)?.symbol,
      rightSymbol: members.find((member) => member.assetId === edge.right)?.symbol,
    })),
    members: members.map((member) => ({
      assetId: member.assetId,
      symbol: member.symbol,
      name: member.name,
      address: member.address,
      anomalyReasons: member.anomalyReasons,
      return24h: member.return24h,
      volumeAcceleration: member.volumeAcceleration,
      liquidityUsd: member.liquidityUsd,
      dataQuality: member.dataQuality,
      categories: member.categories,
    })),
    scores: scores.explanations,
    lifecycleReason: lifecycle.reason,
    sharedMetadata: label.sharedMetadata,
    contradictory: label.contradictory,
    benchmark: "24h return minus the median 24h return of the eligible universe",
  };

  if (reuse) {
    run(
      `UPDATE discoveries SET title = ?, description = ?, detection_timestamp = ?, status = 'active',
       novelty_score = ?, momentum_score = ?, breadth_score = ?, persistence_score = ?, confidence_score = ?,
       data_quality_score = ?, evidence = ?, limitations = ?, updated_at = ? WHERE id = ?`,
      [
        label.proposedLabel,
        label.description,
        now,
        scores.novelty,
        scores.momentum,
        scores.breadth,
        scores.persistence,
        scores.confidence,
        mean(members.map((member) => member.dataQuality)),
        JSON.stringify(evidence),
        JSON.stringify(limitations),
        now,
        discoveryId,
      ],
    );
  } else {
    const firstObserved = history[0] ? narratives.find((item) => item.id === narrativeId)?.first_detected_at ?? now : now;
    run(
      `INSERT INTO discoveries (
        id, narrative_id, title, description, detection_timestamp, first_observed_at, status,
        novelty_score, momentum_score, breadth_score, persistence_score, confidence_score,
        data_quality_score, methodology_version, evidence, limitations, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        discoveryId,
        narrativeId,
        label.proposedLabel,
        label.description,
        now,
        firstObserved,
        scores.novelty,
        scores.momentum,
        scores.breadth,
        scores.persistence,
        scores.confidence,
        mean(members.map((member) => member.dataQuality)),
        METHODOLOGY_VERSION,
        JSON.stringify(evidence),
        JSON.stringify(limitations),
        now,
        now,
      ],
    );
  }

  for (const member of members) {
    const reason = member.anomalyReasons.join("; ") || "Included by feature similarity to anomalous members.";
    const existing = get<{ id: string; first_associated_at: string }>(
      `SELECT id, first_associated_at FROM narrative_assets WHERE narrative_id = ? AND asset_id = ?`,
      [narrativeId, member.assetId],
    );
    if (!existing) {
      run(
        `INSERT INTO narrative_assets (
          id, narrative_id, asset_id, membership_score, membership_reason, first_associated_at, last_associated_at, membership_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active')`,
        [crypto.randomUUID(), narrativeId, member.assetId, meanCosine, reason, now, now],
      );
    } else {
      run(
        `UPDATE narrative_assets SET membership_score = ?, membership_reason = ?, last_associated_at = ?, membership_status = 'active' WHERE id = ?`,
        [meanCosine, reason, now, existing.id],
      );
    }
  }
  const placeholders = members.map(() => "?").join(", ");
  run(
    `UPDATE narrative_assets SET membership_status = 'inactive', last_associated_at = ?
     WHERE narrative_id = ? AND asset_id NOT IN (${placeholders})`,
    [now, narrativeId, ...members.map((member) => member.assetId)],
  );

  run(
    `INSERT INTO lifecycle_snapshots (
      id, narrative_id, snapshot_at, lifecycle_stage, breadth, momentum, volume, liquidity, persistence, confidence, evidence
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      narrativeId,
      now,
      lifecycle.stage,
      scores.breadth,
      scores.momentum,
      members.reduce((sum, member) => sum + (member.volume24h ?? 0), 0),
      members.reduce((sum, member) => sum + (member.liquidityUsd ?? 0), 0),
      scores.persistence,
      scores.confidence,
      JSON.stringify({ reason: lifecycle.reason, memberCount: members.length, meanCosine }),
    ],
  );

  run(`DELETE FROM historical_analogues WHERE discovery_id = ?`, [discoveryId]);
  for (const analogue of prior.analogues) {
    run(
      `INSERT INTO historical_analogues (
        id, discovery_id, historical_narrative_id, similarity_score, comparison_method, outcome,
        observed_duration, supporting_features, limitations
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        discoveryId,
        analogue.narrativeId,
        analogue.similarity,
        "cosine similarity of member-average robust-z feature vectors",
        analogue.outcome,
        analogue.duration,
        JSON.stringify(analogue.features),
        JSON.stringify([prior.limitations]),
      ],
    );
  }

  buildDeterministicReport(discoveryId);
  return true;
}

function findAnalogues(members: FeatureRow[], currentNarrativeId: string | null) {
  const centroid = averageVector(members.map((member) => member.vector));
  const others = all<{
    id: string;
    narrative_id: string | null;
    title: string;
    evidence: string;
    first_observed_at: string;
    detection_timestamp: string;
  }>(
    `SELECT d.id, d.narrative_id, d.title, d.evidence, d.first_observed_at, d.detection_timestamp
     FROM discoveries d
     WHERE d.status = 'active' AND (? IS NULL OR d.narrative_id != ?)
     ORDER BY d.detection_timestamp DESC LIMIT 40`,
    [currentNarrativeId, currentNarrativeId],
  );
  const analogues: Array<{
    narrativeId: string | null;
    similarity: number;
    outcome: string;
    duration: string | null;
    features: Record<string, unknown>;
  }> = [];
  for (const discovery of others) {
    const evidence = JSON.parse(discovery.evidence) as { members?: Array<{ assetId: string }> };
    const ids = evidence.members?.map((member) => member.assetId) ?? [];
    if (ids.length === 0) continue;
    const vectors = ids.flatMap((id) => {
      const feature = get<{ vector_json: string }>(
        `SELECT vector_json FROM asset_features WHERE asset_id = ? ORDER BY calculated_at DESC LIMIT 1`,
        [id],
      );
      return feature ? [JSON.parse(feature.vector_json) as Array<number | null>] : [];
    });
    const otherCentroid = averageVector(vectors);
    const similarity = cosineOf(centroid, otherCentroid);
    if (similarity === null || similarity < 0.55) continue;
    const stage = discovery.narrative_id
      ? get<{ lifecycle_stage: string }>(`SELECT lifecycle_stage FROM narratives WHERE id = ?`, [discovery.narrative_id])
      : undefined;
    const hours = (Date.parse(discovery.detection_timestamp) - Date.parse(discovery.first_observed_at)) / 36e5;
    let outcome = "insufficient data";
    if (stage?.lifecycle_stage === "decay") outcome = "contracted";
    else if (stage?.lifecycle_stage === "expansion") outcome = "expanded";
    else if (stage?.lifecycle_stage === "saturation") outcome = "persistent";
    else if (hours >= 24 && stage?.lifecycle_stage === "emergence") outcome = "persistent";
    analogues.push({
      narrativeId: discovery.narrative_id,
      similarity: clampScore(similarity * 100) / 100,
      outcome,
      duration: Number.isFinite(hours) ? `${Math.max(0, Math.round(hours))} hours observed` : null,
      features: { title: discovery.title, stage: stage?.lifecycle_stage ?? null },
    });
  }
  analogues.sort((a, b) => b.similarity - a.similarity);
  return {
    analogues: analogues.slice(0, 3),
    bestSimilarity: analogues[0]?.similarity ?? null,
    limitations:
      analogues.length === 0
        ? "Insufficient historical coverage for a reliable comparison. Narrative Genesis has not yet stored enough prior clusters."
        : "Analogues are earlier clusters stored by this application. They are not a complete history of failed tokens.",
  };
}

function averageVector(vectors: Array<Array<number | null>>): Array<number | null> {
  if (vectors.length === 0) return [];
  const width = Math.max(...vectors.map((vector) => vector.length));
  return Array.from({ length: width }, (_, index) => {
    const values = vectors.map((vector) => vector[index]).filter((value): value is number => value !== null && Number.isFinite(value));
    return mean(values);
  });
}

function cosineOf(left: Array<number | null>, right: Array<number | null>): number | null {
  let dot = 0;
  let a = 0;
  let b = 0;
  let overlap = 0;
  for (let i = 0; i < Math.min(left.length, right.length); i += 1) {
    const x = left[i];
    const y = right[i];
    if (x === null || y === null) continue;
    dot += x * y;
    a += x * x;
    b += y * y;
    overlap += 1;
  }
  if (overlap < 4 || a === 0 || b === 0) return null;
  return dot / Math.sqrt(a * b);
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}
