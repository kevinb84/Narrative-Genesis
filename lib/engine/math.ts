import { CONFIG } from "@/lib/config";

export function finiteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  return n;
}

export function priceReturn(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null) return null;
  if (current <= 0 || previous <= 0) return null;
  return current / previous - 1;
}

export function percentToReturn(value: unknown): number | null {
  const n = finiteNumber(value);
  if (n === null) return null;
  return n / 100;
}

/** Recent hourly volume divided by the 24h hourly baseline. Null when the baseline is too small. */
export function volumeAcceleration(volume1h: number | null, volume24h: number | null): number | null {
  if (volume1h === null || volume24h === null) return null;
  if (volume1h < 0 || volume24h < 0) return null;
  const baseline = volume24h / 24;
  if (baseline < 1) return null;
  return volume1h / baseline;
}

export function liquidityChange(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null) return null;
  if (current < 0 || previous <= 0) return null;
  return current / previous - 1;
}

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) return (sorted[mid - 1] + sorted[mid]) / 2;
  return sorted[mid];
}

export function medianAbsoluteDeviation(values: number[]): number | null {
  const center = median(values);
  if (center === null) return null;
  return median(values.map((value) => Math.abs(value - center)));
}

/** Robust z-score. Returns 0 when the sample has no dispersion. */
export function robustZ(value: number, sample: number[]): number | null {
  if (!Number.isFinite(value) || sample.length < 3) return null;
  const center = median(sample);
  const mad = medianAbsoluteDeviation(sample);
  if (center === null || mad === null) return null;
  if (mad === 0) return value === center ? 0 : null;
  return (0.6745 * (value - center)) / mad;
}

export function clip(value: number, limit = CONFIG.robustZClip): number {
  return Math.max(-limit, Math.min(limit, value));
}

export function sampleStdev(values: number[]): number | null {
  if (values.length < 2) return null;
  const avg = mean(values);
  if (avg === null) return null;
  const variance =
    values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

/** Close-to-close log-return volatility. Requires at least three closes. */
export function closeVolatility(closes: number[]): number | null {
  const returns: number[] = [];
  for (let i = 1; i < closes.length; i += 1) {
    const ret = priceReturn(closes[i], closes[i - 1]);
    if (ret === null || closes[i - 1] <= 0) continue;
    returns.push(Math.log(closes[i] / closes[i - 1]));
  }
  return sampleStdev(returns);
}

export function returnOverBars(closesNewestFirst: number[], barsBack: number): number | null {
  if (closesNewestFirst.length <= barsBack) return null;
  const current = closesNewestFirst[0];
  const previous = closesNewestFirst[barsBack];
  return priceReturn(current, previous);
}

export function cosineSimilarity(
  left: Array<number | null>,
  right: Array<number | null>,
  minOverlap: number = CONFIG.minFeatureOverlap,
): { value: number; overlap: number } | null {
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  let overlap = 0;
  const length = Math.min(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const a = left[i];
    const b = right[i];
    if (a === null || b === null || !Number.isFinite(a) || !Number.isFinite(b)) continue;
    dot += a * b;
    leftNorm += a * a;
    rightNorm += b * b;
    overlap += 1;
  }
  if (overlap < minOverlap || leftNorm === 0 || rightNorm === 0) return null;
  return { value: dot / Math.sqrt(leftNorm * rightNorm), overlap };
}

export function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.max(0, Math.min(100, value)) * 10) / 10;
}

export function herfindahl(weights: number[]): number | null {
  const positive = weights.filter((weight) => weight > 0);
  const total = positive.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0) return null;
  return positive.reduce((sum, weight) => sum + (weight / total) ** 2, 0);
}

export type ScoreInput = {
  poolAgeHours: number | null;
  bestHistoricalSimilarity: number | null;
  volumeZ: number | null;
  relativeZ: number | null;
  memberCount: number;
  liquidityHhi: number | null;
  consecutiveDetections: number;
  dataQuality: number;
  meanPairwiseCosine: number | null;
  metadataAgreement: number | null;
};

export type Scores = {
  novelty: number;
  momentum: number;
  breadth: number;
  persistence: number;
  confidence: number;
  confidenceInputs: ConfidenceInput[];
  explanations: Record<string, string>;
};

export type ConfidenceInput = { key: string; label: string; value: number; weight: number };

export const CONFIDENCE_WEIGHTS = {
  dataQuality: 0.3,
  breadth: 0.22,
  persistence: 0.18,
  agreement: 0.18,
  metadata: 0.12,
} as const;

export function scoreCluster(input: ScoreInput): Scores {
  let novelty = 45;
  if (input.poolAgeHours === null) novelty = 40;
  else if (input.poolAgeHours < 24) novelty = 82;
  else if (input.poolAgeHours < 72) novelty = 64;
  else if (input.poolAgeHours < 168) novelty = 46;
  else novelty = 28;
  if (input.bestHistoricalSimilarity === null) novelty += 8;
  else novelty -= input.bestHistoricalSimilarity * 18;
  novelty = clampScore(novelty);

  const zValues = [input.volumeZ, input.relativeZ].filter((value): value is number => value !== null);
  const zMean = mean(zValues.map((value) => clip(value)));
  const momentum = clampScore(zMean === null ? 50 : 50 + zMean * 16);

  const diversity = input.liquidityHhi === null ? 0.5 : 1 - input.liquidityHhi;
  const breadth = clampScore((Math.min(input.memberCount, 8) / 8) * 55 + diversity * 45);

  const persistence = clampScore(18 + Math.max(0, input.consecutiveDetections - 1) * 22);

  const agreement = input.meanPairwiseCosine === null ? 40 : clampScore(input.meanPairwiseCosine * 100);
  const metadata = input.metadataAgreement === null ? 35 : clampScore(input.metadataAgreement * 100);
  const w = CONFIDENCE_WEIGHTS;
  const confidenceInputs: ConfidenceInput[] = [
    { key: "dataQuality", label: "Data completeness", value: clampScore(input.dataQuality), weight: w.dataQuality },
    { key: "breadth", label: "Breadth", value: breadth, weight: w.breadth },
    { key: "persistence", label: "Persistence", value: persistence, weight: w.persistence },
    { key: "agreement", label: "Feature agreement", value: agreement, weight: w.agreement },
    { key: "metadata", label: "Metadata agreement", value: metadata, weight: w.metadata },
  ];
  const confidence = clampScore(confidenceInputs.reduce((sum, item) => sum + item.value * item.weight, 0));

  return {
    novelty,
    momentum,
    breadth,
    persistence,
    confidence,
    confidenceInputs,
    explanations: {
      novelty:
        "Higher when member pools are newly created and no stored historical cluster has a similar feature centroid. This is not a forecast.",
      momentum:
        "Maps robust z-scores of volume acceleration and market-relative 24h return onto 0–100. 50 is in line with the current eligible universe.",
      breadth:
        "Combines member count with how evenly liquidity is spread. A cluster dominated by one pool scores lower.",
      persistence:
        "Starts low on the first detection and rises only when the same narrative is re-detected on later ingestion runs.",
      confidence:
        "Evidence quality score from data completeness, breadth, persistence, feature agreement, and metadata agreement. It is not a probability of profit.",
    },
  };
}

export type LifecycleStage = "birth" | "emergence" | "expansion" | "saturation" | "decay";

export type LifecyclePoint = {
  stage: LifecycleStage;
  breadth: number;
  momentum: number;
  memberCount: number;
};

export function nextLifecycle(
  history: LifecyclePoint[],
  current: Omit<LifecyclePoint, "stage">,
): { stage: LifecycleStage; reason: string } {
  const previous = history[history.length - 1];
  if (!previous) {
    return {
      stage: "birth",
      reason: "First detection. A single observation cannot advance past Birth.",
    };
  }

  const detections = history.length + 1;
  const breadthDropped = current.breadth < previous.breadth - 5;
  const momentumDropped = current.momentum < previous.momentum - 12;
  const prior = history[history.length - 2];
  const breadthDroppedTwice =
    prior !== undefined && breadthDropped && previous.breadth < prior.breadth - 5;

  if (
    (previous.stage === "expansion" || previous.stage === "saturation" || previous.stage === "emergence") &&
    current.momentum < 38 &&
    breadthDroppedTwice
  ) {
    return {
      stage: "decay",
      reason: "Momentum is weak and breadth has declined on two successive snapshots.",
    };
  }

  if (
    (previous.stage === "expansion" || previous.stage === "saturation") &&
    momentumDropped &&
    current.breadth <= previous.breadth + 2
  ) {
    return {
      stage: "saturation",
      reason: "Breadth is no longer expanding and momentum has faded versus the previous snapshot.",
    };
  }

  if (
    detections >= 3 &&
    current.memberCount >= 5 &&
    current.momentum >= 58 &&
    current.breadth >= 55 &&
    (previous.stage === "emergence" || previous.stage === "expansion")
  ) {
    return {
      stage: "expansion",
      reason: "At least three detections, five members, and sustained breadth and momentum.",
    };
  }

  if (detections >= 2 && current.momentum >= 48 && current.memberCount >= 3 && previous.stage === "birth") {
    return {
      stage: "emergence",
      reason: "The cluster was detected again with continued activity. One snapshot is not enough for this step.",
    };
  }

  if (previous.stage === "emergence" && detections >= 2 && current.momentum >= 45) {
    return {
      stage: "emergence",
      reason: "Repeat detection continues, but expansion thresholds are not met.",
    };
  }

  if (previous.stage === "decay" && current.momentum >= 55 && current.breadth > previous.breadth) {
    return {
      stage: "emergence",
      reason: "Activity and breadth recovered after decay. Treated as a new emergence, not a prediction.",
    };
  }

  return {
    stage: previous.stage,
    reason: `Hysteresis held the narrative in ${previous.stage}. The latest snapshot did not meet the next transition rule.`,
  };
}

export type ClusterMember = {
  id: string;
  liquidityUsd: number | null;
  vector: Array<number | null>;
  anomalous: boolean;
};

export type ClusterResult = {
  memberIds: string[];
  edges: Array<{ left: string; right: string; cosine: number; overlap: number }>;
  meanCosine: number;
};

export type RejectedCluster = ClusterResult & { reason: string };

export function formClusters(
  members: ClusterMember[],
  universeSize: number,
): { accepted: ClusterResult[]; rejected: RejectedCluster[] } {
  const seeds = members.filter((member) => member.anomalous);
  const accepted: ClusterResult[] = [];
  const rejected: RejectedCluster[] = [];
  if (seeds.length < CONFIG.minClusterSize) {
    return { accepted, rejected };
  }

  const parent = new Map<string, string>();
  const find = (id: string): string => {
    const current = parent.get(id) ?? id;
    if (current === id) return id;
    const root = find(current);
    parent.set(id, root);
    return root;
  };
  const unite = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  const edges: ClusterResult["edges"] = [];
  for (const seed of seeds) parent.set(seed.id, seed.id);
  for (let i = 0; i < seeds.length; i += 1) {
    for (let j = i + 1; j < seeds.length; j += 1) {
      const similarity = cosineSimilarity(seeds[i].vector, seeds[j].vector);
      if (!similarity || similarity.value < CONFIG.minCosine) continue;
      edges.push({
        left: seeds[i].id,
        right: seeds[j].id,
        cosine: similarity.value,
        overlap: similarity.overlap,
      });
      unite(seeds[i].id, seeds[j].id);
    }
  }

  const groups = new Map<string, ClusterMember[]>();
  for (const seed of seeds) {
    const root = find(seed.id);
    groups.set(root, [...(groups.get(root) ?? []), seed]);
  }

  for (const group of groups.values()) {
    const ids = new Set(group.map((member) => member.id));
    const groupEdges = edges.filter((edge) => ids.has(edge.left) && ids.has(edge.right));
    const meanCosine =
      groupEdges.length === 0
        ? 0
        : groupEdges.reduce((sum, edge) => sum + edge.cosine, 0) / groupEdges.length;
    const result: ClusterResult = {
      memberIds: group.map((member) => member.id),
      edges: groupEdges,
      meanCosine,
    };
    if (group.length < CONFIG.minClusterSize) continue;
    if (universeSize >= 8 && group.length / universeSize > CONFIG.maxUniverseShare) {
      rejected.push({
        ...result,
        reason: "Rejected as a broad universe move. The component includes too much of the eligible set.",
      });
      continue;
    }
    const liquidities = group.map((member) => member.liquidityUsd ?? 0);
    const total = liquidities.reduce((sum, value) => sum + value, 0);
    const maxShare = total > 0 ? Math.max(...liquidities) / total : 1;
    if (maxShare > CONFIG.maxMemberLiquidityShare) {
      rejected.push({
        ...result,
        reason: "Rejected because one pool holds more than 75% of cluster liquidity.",
      });
      continue;
    }
    if (groupEdges.length === 0 || meanCosine < CONFIG.minCosine) {
      rejected.push({
        ...result,
        reason: "Rejected because pairwise feature similarity is below the minimum relationship strength.",
      });
      continue;
    }
    accepted.push(result);
  }

  return { accepted, rejected };
}

export function dataQualityScore(values: Array<number | null>): number {
  if (values.length === 0) return 0;
  const present = values.filter((value) => value !== null && Number.isFinite(value)).length;
  return clampScore((present / values.length) * 100);
}

export function jaccard(left: string[], right: string[]): number {
  const a = new Set(left);
  const b = new Set(right);
  let intersection = 0;
  for (const item of a) if (b.has(item)) intersection += 1;
  const union = a.size + b.size - intersection;
  if (union === 0) return 0;
  return intersection / union;
}
