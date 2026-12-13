import { describe, expect, it } from "vitest";
import {
  closeVolatility,
  cosineSimilarity,
  formClusters,
  jaccard,
  liquidityChange,
  nextLifecycle,
  priceReturn,
  robustZ,
  scoreCluster,
  volumeAcceleration,
} from "@/lib/engine/math";
import { canonicalize, memoPayload, reportFingerprint, sha256Hex } from "@/lib/solana/hash";
import { dedupePools, screenPools, type ParsedPool } from "@/lib/coingecko/parse";
import { freshness, returnWindowNote } from "@/lib/format";
import { reconcileReturn } from "@/lib/market/reconcile";

describe("returns and changes", () => {
  it("calculates price return only when both prices are positive", () => {
    expect(priceReturn(110, 100)).toBeCloseTo(0.1);
    expect(priceReturn(null, 100)).toBeNull();
    expect(priceReturn(110, 0)).toBeNull();
    expect(priceReturn(-1, 100)).toBeNull();
  });

  it("refuses volume acceleration when the hourly baseline is under one dollar", () => {
    expect(volumeAcceleration(100, 240)).toBeCloseTo(10);
    expect(volumeAcceleration(100, 0)).toBeNull();
    expect(volumeAcceleration(5, 10)).toBeNull();
    expect(volumeAcceleration(null, 2400)).toBeNull();
  });

  it("calculates liquidity change from two valid observations", () => {
    expect(liquidityChange(150, 100)).toBeCloseTo(0.5);
    expect(liquidityChange(150, null)).toBeNull();
    expect(liquidityChange(150, 0)).toBeNull();
  });

  it("calculates close-to-close volatility", () => {
    const vol = closeVolatility([100, 110, 99, 120]);
    expect(vol).not.toBeNull();
    expect(closeVolatility([100])).toBeNull();
  });
});

describe("normalization and similarity", () => {
  it("uses a robust z-score and zero dispersion", () => {
    expect(robustZ(10, [1, 2, 3, 4, 100])).not.toBeNull();
    expect(robustZ(2, [2, 2, 2, 2])).toBe(0);
    expect(robustZ(2, [1, 2])).toBeNull();
  });

  it("ignores missing coordinates in cosine similarity", () => {
    const similarity = cosineSimilarity([1, null, 1, 0, 1], [1, 5, 1, 0, 1], 3);
    expect(similarity?.overlap).toBe(4);
    expect(similarity?.value).toBeGreaterThan(0.9);
    expect(cosineSimilarity([1, null], [1, 1], 4)).toBeNull();
  });
});

describe("clusters", () => {
  const vector = [1, 1, 1, 1, 0.2, 0.1, 0.2, 1, 0.4, 0.4];

  it("connects similar anomalous assets", () => {
    const { accepted, rejected } = formClusters(
      [
        { id: "a", liquidityUsd: 20_000, vector, anomalous: true },
        { id: "b", liquidityUsd: 22_000, vector: vector.map((n) => n * 0.95), anomalous: true },
        { id: "c", liquidityUsd: 18_000, vector: vector.map((n) => n * 1.05), anomalous: true },
        { id: "d", liquidityUsd: 19_000, vector: [-1, -1, -1, -1, 0.2, 0.2, 0.2, -1, 0.2, 0.2], anomalous: true },
      ],
      12,
    );
    expect(rejected).toHaveLength(0);
    expect(accepted).toHaveLength(1);
    expect(accepted[0].memberIds.sort()).toEqual(["a", "b", "c"]);
  });

  it("rejects a one-asset liquidity concentration", () => {
    const { accepted, rejected } = formClusters(
      [
        { id: "a", liquidityUsd: 100_000, vector, anomalous: true },
        { id: "b", liquidityUsd: 5_000, vector, anomalous: true },
        { id: "c", liquidityUsd: 4_000, vector, anomalous: true },
      ],
      10,
    );
    expect(accepted).toHaveLength(0);
    expect(rejected[0].reason).toMatch(/75%/);
  });

  it("does not invent a cluster from two anomalies", () => {
    const { accepted } = formClusters(
      [
        { id: "a", liquidityUsd: 10_000, vector, anomalous: true },
        { id: "b", liquidityUsd: 10_000, vector, anomalous: true },
        { id: "c", liquidityUsd: 10_000, vector, anomalous: false },
      ],
      10,
    );
    expect(accepted).toHaveLength(0);
  });
});

describe("scores and lifecycle", () => {
  it("produces reproducible scores", () => {
    const first = scoreCluster({
      poolAgeHours: 10,
      bestHistoricalSimilarity: null,
      volumeZ: 2,
      relativeZ: 1.5,
      memberCount: 4,
      liquidityHhi: 0.3,
      consecutiveDetections: 1,
      dataQuality: 80,
      meanPairwiseCosine: 0.8,
      metadataAgreement: null,
    });
    const second = scoreCluster({
      poolAgeHours: 10,
      bestHistoricalSimilarity: null,
      volumeZ: 2,
      relativeZ: 1.5,
      memberCount: 4,
      liquidityHhi: 0.3,
      consecutiveDetections: 1,
      dataQuality: 80,
      meanPairwiseCosine: 0.8,
      metadataAgreement: null,
    });
    expect(first).toEqual(second);
    expect(first.persistence).toBeLessThan(40);
    expect(first.novelty).toBeGreaterThan(70);
  });

  it("exposes confidence inputs whose weighted sum is the confidence score", () => {
    const scores = scoreCluster({
      poolAgeHours: 19,
      bestHistoricalSimilarity: null,
      volumeZ: 1,
      relativeZ: 3,
      memberCount: 4,
      liquidityHhi: 0.6,
      consecutiveDetections: 2,
      dataQuality: 100,
      meanPairwiseCosine: 0.8238,
      metadataAgreement: 0.5,
    });
    const weights = scores.confidenceInputs.reduce((sum, item) => sum + item.weight, 0);
    const total = scores.confidenceInputs.reduce((sum, item) => sum + item.value * item.weight, 0);
    expect(weights).toBeCloseTo(1);
    expect(scores.confidence).toBeCloseTo(total, 0);
    expect(scores.confidenceInputs.find((item) => item.key === "metadata")?.value).toBe(50);
  });

  it("holds a new cluster in birth and requires a repeat detection to emerge", () => {
    const first = nextLifecycle([], { breadth: 40, momentum: 70, memberCount: 3 });
    expect(first.stage).toBe("birth");
    const second = nextLifecycle(
      [{ stage: "birth", breadth: 40, momentum: 70, memberCount: 3 }],
      { breadth: 48, momentum: 66, memberCount: 4 },
    );
    expect(second.stage).toBe("emergence");
  });

  it("does not jump from birth to expansion on one extra snapshot", () => {
    const stage = nextLifecycle(
      [{ stage: "birth", breadth: 80, momentum: 90, memberCount: 6 }],
      { breadth: 85, momentum: 92, memberCount: 7 },
    );
    expect(stage.stage).toBe("emergence");
  });

  it("measures jaccard membership overlap", () => {
    expect(jaccard(["a", "b", "c"], ["b", "c", "d"])).toBeCloseTo(0.5);
  });
});

describe("freshness and return windows", () => {
  const finished = "2026-12-13T00:00:00.000Z";
  it("reads Fresh within 30 minutes and Stale after", () => {
    expect(freshness(finished, "completed", Date.parse(finished) + 29 * 60_000).state).toBe("fresh");
    expect(freshness(finished, "completed", Date.parse(finished) + 31 * 60_000).state).toBe("stale");
    expect(freshness(finished, "failed").state).toBe("failed");
    expect(freshness(null, null).state).toBe("empty");
  });

  it("marks a 24h return as since launch for a pool younger than a day", () => {
    expect(returnWindowNote("2026-12-12T05:15:17Z", "2026-12-13T00:01:00Z")).toBe("since launch · pool 19h old");
    expect(returnWindowNote("2026-12-10T05:15:17Z", "2026-12-13T00:01:00Z")).toBeNull();
    expect(returnWindowNote(null, "2026-12-13T00:01:00Z")).toBeNull();
  });
});

describe("return reconciliation", () => {
  it("recomputes a launch-day return from the first hourly open", () => {
    const beat = reconcileReturn({
      reported: 54.59093,
      snapshotPrice: 0.001398844130652,
      observedAt: "2026-12-13T01:51:27.828Z",
      poolCreatedAt: "2026-12-12T05:15:17Z",
      candles: [
        { candle_at: "2026-12-12T05:00:00Z", open: 0.0000251774349715187, close: 0.000402332045161284 },
        { candle_at: "2026-12-13T01:00:00Z", open: 0.00139370236891679, close: 0.00142138806404845 },
      ],
    });
    expect(beat.status).toBe("agrees");
    expect(beat.recomputed).toBeCloseTo(54.56, 1);
  });

  it("flags a reported return that the candles do not support", () => {
    const check = reconcileReturn({
      reported: 10,
      snapshotPrice: 1.1,
      observedAt: "2026-12-13T01:00:00Z",
      poolCreatedAt: "2026-12-01T00:00:00Z",
      candles: [
        { candle_at: "2026-12-12T01:00:00Z", close: 1 },
        { candle_at: "2026-12-13T01:00:00Z", close: 1.1 },
      ],
    });
    expect(check.recomputed).toBeCloseTo(0.1);
    expect(check.status).toBe("diverges");
  });

  it("stays unchecked when a full day of candles is missing", () => {
    const check = reconcileReturn({
      reported: 0.2,
      snapshotPrice: 1.2,
      observedAt: "2026-12-13T01:00:00Z",
      poolCreatedAt: "2026-12-01T00:00:00Z",
      candles: [{ candle_at: "2026-12-13T00:00:00Z", close: 1.2 }],
    });
    expect(check.status).toBe("unchecked");
  });
});

describe("pool screen", () => {
  const pool = (address: string, liquidityUsd: number, volume: number, priceUsd: number | null) =>
    ({ asset: { address }, liquidityUsd, volume: { h24: volume }, priceUsd }) as unknown as ParsedPool;

  it("counts each exclusion once and keeps the deepest pool per token", () => {
    const pools = [
      pool("a", 50_000, 20_000, 1),
      pool("a", 9_000, 20_000, 1),
      pool("b", 1_000, 20_000, 1),
      pool("c", 50_000, 100, 1),
      pool("d", 50_000, 20_000, null),
    ];
    expect(screenPools(pools)).toEqual({ lowLiquidity: 1, lowVolume: 1, noPrice: 1, duplicateToken: 1 });
    expect(dedupePools(pools)).toHaveLength(1);
  });
});

describe("report fingerprint", () => {
  it("is stable under key order and changes when evidence changes", () => {
    const report = {
      app: "narrative-genesis" as const,
      methodology_version: "1.0.0",
      prompt_version: "1.0.0",
      report_id: "r1",
      discovery_id: "d1",
      narrative_id: null,
      generated_at: "2026-12-10T00:00:00.000Z",
      model: "deterministic-v1",
      summary: "Evidence brief.",
      proposed_label: "Unclassified Solana Market Cluster",
      classification_status: "unclassified",
      scores: { novelty: 80, momentum: 60, breadth: 40, persistence: 18, confidence: 42 },
      asset_addresses: ["addr"],
      supporting_evidence: [{ id: "volume", value: 1.2 }],
      contradictory_evidence: [],
      historical_context: { status: "insufficient" },
      invalidation_conditions: ["Membership falls below 3."],
    };
    const a = reportFingerprint(report);
    const b = reportFingerprint({ ...report, scores: report.scores });
    expect(a.sha256).toBe(b.sha256);
    expect(a.sha256).toHaveLength(64);
    expect(canonicalize({ b: 1, a: 2 })).toBe(canonicalize({ a: 2, b: 1 }));
    const changed = reportFingerprint({ ...report, summary: "Different." });
    expect(changed.sha256).not.toBe(a.sha256);
    expect(sha256Hex("abc")).toHaveLength(64);
    const memo = memoPayload(report.report_id, a.sha256);
    expect(memo.length).toBeLessThan(566);
    expect(memo).toContain(a.sha256);
  });
});
