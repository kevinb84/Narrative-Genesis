export const ROTATION_METHOD = "1.0.0";
export const ACTIVITY_MOVE = 0.15;
export const PUMP_LIQUIDITY_SHARE = 0.75;
export const WEEK_TOLERANCE_HOURS = 36;
export const MCAP_MEMBER_COVERAGE = 0.5;

export type RotationSnapshot = {
  narrativeId: string;
  at: string;
  volume: number | null;
  liquidity: number | null;
  breadth: number | null;
  memberCount: number | null;
};

export type RotationNarrative = {
  id: string;
  label: string;
  stage: string;
  classification: string;
};

export type RotationMember = {
  narrativeId: string;
  symbol: string;
  liquidityUsd: number | null;
  marketCapUsd: number | null;
};

export type RotationDirection = "gaining" | "declining" | "mixed" | "stable" | "new";
export type RotationAttention = "emerging" | "expanding" | "contracting" | "fragmenting" | "concentrated" | "inactive" | "unchanged";

export type RotationRow = {
  narrativeId: string;
  label: string;
  stage: string;
  classification: string;
  symbols: string[];
  latestAt: string | null;
  baselineAt: string | null;
  volume: number | null;
  liquidity: number | null;
  breadth: number | null;
  memberCount: number | null;
  volumeShare: number | null;
  liquidityShare: number | null;
  marketCap: number | null;
  marketCapShare: number | null;
  marketCapCoverage: number | null;
  volumeChange: number | null;
  liquidityChange: number | null;
  breadthChange: number | null;
  memberChange: number | null;
  topSymbol: string | null;
  topLiquidityShare: number | null;
  direction: RotationDirection;
  attention: RotationAttention;
  weekVolumeChange: number | null;
  weekLiquidityChange: number | null;
  weekBaselineAt: string | null;
  why: string;
};

export type HeatCell = { narrativeId: string; at: string; share: number | null; present: boolean };
export type HeatColumn = { at: string; narratives: number };

export type RotationReport = {
  method: typeof ROTATION_METHOD;
  source: "CoinGecko pool snapshots stored by Narrative Genesis";
  universe: "Narratives this app is tracking. Not the whole Solana market.";
  generatedAt: string;
  coverage: {
    firstAt: string | null;
    lastAt: string | null;
    hours: number | null;
    snapshotCount: number;
    narrativeCount: number;
    weekOverWeek: false | true;
    retention7d: false;
    retention30d: false;
    weekReason: string;
    retentionReason: string;
  };
  rows: RotationRow[];
  gaining: RotationRow[];
  declining: RotationRow[];
  emerging: RotationRow[];
  concentrated: RotationRow[];
  heatmaps: { volume: { columns: HeatColumn[]; cells: HeatCell[] }; liquidity: { columns: HeatColumn[]; cells: HeatCell[] } };
  series: Array<{ narrativeId: string; label: string; points: Array<{ at: string; volume: number | null; liquidity: number | null }> }>;
  brief: {
    active: string[];
    rotation: string[];
    movements: string[];
    discoveries: string[];
    supporting: string[];
    contradictory: string[];
    historical: string[];
    limitations: string[];
  };
};

function finite(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function hoursBetween(later: string, earlier: string): number | null {
  const span = (Date.parse(later) - Date.parse(earlier)) / 36e5;
  return Number.isFinite(span) ? span : null;
}

function relativeChange(latest: number | null, base: number | null): number | null {
  if (latest === null || base === null || base <= 0) return null;
  return (latest - base) / base;
}

function pct(value: number | null): string {
  if (value === null) return "not measurable";
  const points = value * 100;
  const sign = points > 0 ? "+" : "";
  return `${sign}${points.toFixed(1)}%`;
}

function shareText(value: number | null): string {
  if (value === null) return "not measurable";
  return `${(value * 100).toFixed(1)}%`;
}

function money(value: number | null): string {
  if (value === null) return "not stored";
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}k`;
  return `$${value.toFixed(0)}`;
}

function shareOf(value: number | null, total: number): number | null {
  if (value === null || total <= 0) return null;
  return value / total;
}

function byTime(points: RotationSnapshot[]): RotationSnapshot[] {
  return [...points].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

function closestWeek(points: RotationSnapshot[], latestAt: string): RotationSnapshot | null {
  const target = Date.parse(latestAt) - 7 * 24 * 36e5;
  let best: RotationSnapshot | null = null;
  let bestGap = Infinity;
  for (const point of points) {
    if (point.at === latestAt) continue;
    const gap = Math.abs(Date.parse(point.at) - target) / 36e5;
    if (gap < bestGap) {
      bestGap = gap;
      best = point;
    }
  }
  if (!best || bestGap > WEEK_TOLERANCE_HOURS) return null;
  return best;
}

export function buildRotation(input: {
  narratives: RotationNarrative[];
  snapshots: RotationSnapshot[];
  members: RotationMember[];
  now?: string;
}): RotationReport {
  const generatedAt = input.now ?? new Date().toISOString();
  const known = new Set(input.narratives.map((item) => item.id));
  const snapshots = input.snapshots.filter((item) => known.has(item.narrativeId));
  const times = [...new Set(snapshots.map((item) => item.at))].sort((a, b) => Date.parse(a) - Date.parse(b));
  const firstAt = times[0] ?? null;
  const lastAt = times[times.length - 1] ?? null;
  const spanHours = firstAt && lastAt ? hoursBetween(lastAt, firstAt) : null;
  const weekOverWeek = spanHours !== null && spanHours >= 7 * 24 - WEEK_TOLERANCE_HOURS;
  const retention7d = spanHours !== null && spanHours >= 7 * 24;
  const retention30d = spanHours !== null && spanHours >= 30 * 24;

  const grouped = new Map<string, RotationSnapshot[]>();
  for (const snapshot of snapshots) {
    const list = grouped.get(snapshot.narrativeId) ?? [];
    list.push({
      ...snapshot,
      volume: finite(snapshot.volume),
      liquidity: finite(snapshot.liquidity),
      breadth: finite(snapshot.breadth),
      memberCount: finite(snapshot.memberCount),
    });
    grouped.set(snapshot.narrativeId, list);
  }

  const latestPoints = input.narratives
    .map((narrative) => byTime(grouped.get(narrative.id) ?? []).at(-1) ?? null)
    .filter((point): point is RotationSnapshot => point !== null);
  const volumeTotal = latestPoints.reduce((sum, point) => sum + (point.volume ?? 0), 0);
  const liquidityTotal = latestPoints.reduce((sum, point) => sum + (point.liquidity ?? 0), 0);

  const membersByNarrative = new Map<string, RotationMember[]>();
  for (const member of input.members) {
    if (!known.has(member.narrativeId)) continue;
    const list = membersByNarrative.get(member.narrativeId) ?? [];
    list.push(member);
    membersByNarrative.set(member.narrativeId, list);
  }

  const marketCaps = new Map<string, { total: number | null; coverage: number | null }>();
  for (const narrative of input.narratives) {
    const members = membersByNarrative.get(narrative.id) ?? [];
    if (members.length === 0) {
      marketCaps.set(narrative.id, { total: null, coverage: null });
      continue;
    }
    const priced = members.filter((member) => finite(member.marketCapUsd) !== null && (member.marketCapUsd ?? 0) > 0);
    const coverage = priced.length / members.length;
    if (coverage < MCAP_MEMBER_COVERAGE) {
      marketCaps.set(narrative.id, { total: null, coverage });
    } else {
      marketCaps.set(narrative.id, {
        total: priced.reduce((sum, member) => sum + (member.marketCapUsd ?? 0), 0),
        coverage,
      });
    }
  }
  const marketCapTotal = [...marketCaps.values()].reduce((sum, item) => sum + (item.total ?? 0), 0);

  const rows: RotationRow[] = input.narratives.map((narrative) => {
    const history = byTime(grouped.get(narrative.id) ?? []);
    const latest = history.at(-1) ?? null;
    const baseline = history.length > 1 ? history[0] : null;
    const week = latest ? closestWeek(history, latest.at) : null;
    const members = membersByNarrative.get(narrative.id) ?? [];
    const symbols = members.map((member) => member.symbol);
    const liquidities = members
      .map((member) => ({ symbol: member.symbol, liquidity: finite(member.liquidityUsd) }))
      .filter((member): member is { symbol: string; liquidity: number } => member.liquidity !== null && member.liquidity > 0);
    const liquiditySum = liquidities.reduce((sum, member) => sum + member.liquidity, 0);
    const top = [...liquidities].sort((a, b) => b.liquidity - a.liquidity)[0] ?? null;
    const topLiquidityShare = top && liquiditySum > 0 ? top.liquidity / liquiditySum : null;
    const concentrated = topLiquidityShare !== null && topLiquidityShare > PUMP_LIQUIDITY_SHARE;
    const volumeChange = latest && baseline ? relativeChange(latest.volume, baseline.volume) : null;
    const liquidityChange = latest && baseline ? relativeChange(latest.liquidity, baseline.liquidity) : null;
    const breadthChange = latest && baseline && latest.breadth !== null && baseline.breadth !== null ? latest.breadth - baseline.breadth : null;
    const memberChange = latest && baseline && latest.memberCount !== null && baseline.memberCount !== null ? latest.memberCount - baseline.memberCount : null;
    const up = (volumeChange !== null && volumeChange >= ACTIVITY_MOVE) || (liquidityChange !== null && liquidityChange >= ACTIVITY_MOVE);
    const down = (volumeChange !== null && volumeChange <= -ACTIVITY_MOVE) || (liquidityChange !== null && liquidityChange <= -ACTIVITY_MOVE);
    const direction: RotationDirection = !baseline ? "new" : up && down ? "mixed" : up ? "gaining" : down ? "declining" : "stable";
    const stale = latest && lastAt ? (hoursBetween(lastAt, latest.at) ?? 0) > 6 : false;
    let attention: RotationAttention = "unchanged";
    if (!latest || stale) attention = "inactive";
    else if (concentrated) attention = "concentrated";
    else if (memberChange !== null && memberChange < 0 && liquidityChange !== null && liquidityChange < 0) attention = "fragmenting";
    else if (volumeChange !== null && volumeChange <= -ACTIVITY_MOVE && liquidityChange !== null && liquidityChange <= -ACTIVITY_MOVE) attention = "contracting";
    else if ((memberChange !== null && memberChange > 0) || (breadthChange !== null && breadthChange >= 5)) {
      if (liquidityChange !== null && liquidityChange > 0) attention = "expanding";
    } else if (narrative.stage === "birth" || narrative.stage === "emergence") {
      if (direction === "gaining" && (latest.memberCount ?? 0) >= 3) attention = "emerging";
    }

    const cap = marketCaps.get(narrative.id);
    const coverageHours = latest && baseline ? hoursBetween(latest.at, baseline.at) : latest && firstAt ? hoursBetween(latest.at, firstAt) : null;
    const why = explain({
      label: narrative.label,
      direction,
      attention,
      volumeChange,
      liquidityChange,
      breadthChange,
      memberChange,
      memberCount: latest?.memberCount ?? null,
      topSymbol: top?.symbol ?? null,
      topLiquidityShare,
      baselineAt: baseline?.at ?? null,
      coverageHours,
      symbols,
    });

    return {
      narrativeId: narrative.id,
      label: narrative.label,
      stage: narrative.stage,
      classification: narrative.classification,
      symbols,
      latestAt: latest?.at ?? null,
      baselineAt: baseline?.at ?? null,
      volume: latest?.volume ?? null,
      liquidity: latest?.liquidity ?? null,
      breadth: latest?.breadth ?? null,
      memberCount: latest?.memberCount ?? null,
      volumeShare: shareOf(latest?.volume ?? null, volumeTotal),
      liquidityShare: shareOf(latest?.liquidity ?? null, liquidityTotal),
      marketCap: cap?.total ?? null,
      marketCapShare: cap?.total !== null && cap?.total !== undefined && marketCapTotal > 0 ? cap.total / marketCapTotal : null,
      marketCapCoverage: cap?.coverage ?? null,
      volumeChange,
      liquidityChange,
      breadthChange,
      memberChange,
      topSymbol: top?.symbol ?? null,
      topLiquidityShare,
      direction,
      attention,
      weekVolumeChange: week && latest ? relativeChange(latest.volume, week.volume) : null,
      weekLiquidityChange: week && latest ? relativeChange(latest.liquidity, week.liquidity) : null,
      weekBaselineAt: week?.at ?? null,
      why,
    };
  });

  const ranked = [...rows].sort((a, b) => (b.volumeShare ?? -1) - (a.volumeShare ?? -1));
  const columns: HeatColumn[] = times.map((at) => ({
    at,
    narratives: snapshots.filter((item) => item.at === at).length,
  }));
  const heatmaps = {
    volume: heatGrid(columns, snapshots, input.narratives, "volume"),
    liquidity: heatGrid(columns, snapshots, input.narratives, "liquidity"),
  };

  const hourLabel = spanHours === null ? "no stored interval" : `${spanHours.toFixed(1)} hours`;
  const brief = writeBrief(rows, {
    hourLabel,
    firstAt,
    lastAt,
    weekOverWeek,
    retention7d,
    retention30d,
    marketCapTotal,
  });

  return {
    method: ROTATION_METHOD,
    source: "CoinGecko pool snapshots stored by Narrative Genesis",
    universe: "Narratives this app is tracking. Not the whole Solana market.",
    generatedAt,
    coverage: {
      firstAt,
      lastAt,
      hours: spanHours,
      snapshotCount: snapshots.length,
      narrativeCount: input.narratives.length,
      weekOverWeek,
      retention7d,
      retention30d,
      weekReason: weekOverWeek
        ? "A stored snapshot falls within 36 hours of seven days before the latest run."
        : `Week-over-week change needs about seven days of stored snapshots. Coverage is ${hourLabel}.`,
      retentionReason: retention30d
        ? "Stored snapshots cover 30 days."
        : retention7d
          ? "Stored snapshots cover 7 days and do not cover 30 days."
          : `7-day and 30-day retention are not computed. Coverage is ${hourLabel}. Missing observations are not treated as tokens disappearing.`,
    },
    rows: ranked,
    gaining: ranked
      .filter((row) => row.direction === "gaining" && row.attention !== "concentrated" && row.attention !== "fragmenting")
      .sort((a, b) => (b.volumeChange ?? 0) - (a.volumeChange ?? 0)),
    declining: ranked
      .filter((row) => row.direction === "declining" && row.attention !== "concentrated")
      .sort((a, b) => (a.volumeChange ?? 0) - (b.volumeChange ?? 0)),
    emerging: ranked.filter((row) => row.attention === "emerging"),
    concentrated: ranked.filter((row) => row.attention === "concentrated"),
    heatmaps,
    series: input.narratives.map((narrative) => ({
      narrativeId: narrative.id,
      label: narrative.label,
      points: byTime(grouped.get(narrative.id) ?? []).map((point) => ({
        at: point.at,
        volume: point.volume,
        liquidity: point.liquidity,
      })),
    })),
    brief,
  };
}

function heatGrid(
  columns: HeatColumn[],
  snapshots: RotationSnapshot[],
  narratives: RotationNarrative[],
  field: "volume" | "liquidity",
): { columns: HeatColumn[]; cells: HeatCell[] } {
  const cells: HeatCell[] = [];
  for (const column of columns) {
    const present = snapshots.filter((item) => item.at === column.at);
    const total = present.reduce((sum, item) => sum + (finite(item[field]) ?? 0), 0);
    for (const narrative of narratives) {
      const point = present.find((item) => item.narrativeId === narrative.id) ?? null;
      cells.push({
        narrativeId: narrative.id,
        at: column.at,
        present: Boolean(point),
        share: point ? shareOf(finite(point[field]), total) : null,
      });
    }
  }
  return { columns, cells };
}

function explain(input: {
  label: string;
  direction: RotationDirection;
  attention: RotationAttention;
  volumeChange: number | null;
  liquidityChange: number | null;
  breadthChange: number | null;
  memberChange: number | null;
  memberCount: number | null;
  topSymbol: string | null;
  topLiquidityShare: number | null;
  baselineAt: string | null;
  coverageHours: number | null;
  symbols: string[];
}): string {
  const window = input.baselineAt
    ? `since the first stored snapshot (${input.coverageHours === null ? "interval unavailable" : `${input.coverageHours.toFixed(1)}h`})`
    : "with only one stored snapshot";
  const move = `Volume is ${pct(input.volumeChange)} and liquidity is ${pct(input.liquidityChange)} ${window}.`;
  const members = `Members ${input.memberChange === null ? "have no earlier count" : `changed by ${input.memberChange > 0 ? "+" : ""}${input.memberChange}`} and breadth ${input.breadthChange === null ? "has no earlier score" : `changed by ${input.breadthChange > 0 ? "+" : ""}${input.breadthChange.toFixed(1)}`}.`;
  const concentration = input.topSymbol && input.topLiquidityShare !== null
    ? `${input.topSymbol} holds ${(input.topLiquidityShare * 100).toFixed(1)}% of stored cluster liquidity.`
    : "Member liquidity was not stored, so concentration is unchecked.";
  const names = input.symbols.length ? ` Assets: ${input.symbols.join(", ")}.` : "";
  if (input.attention === "concentrated") {
    return `${input.label} is not counted as narrative rotation. ${concentration} One pool above 75% is an isolated move, not cluster growth. ${move}`;
  }
  return `${input.label} is ${input.direction} and ${input.attention}. ${move} ${members} ${concentration}${names}`;
}

function writeBrief(
  rows: RotationRow[],
  coverage: {
    hourLabel: string;
    firstAt: string | null;
    lastAt: string | null;
    weekOverWeek: boolean;
    retention7d: boolean;
    retention30d: boolean;
    marketCapTotal: number;
  },
): RotationReport["brief"] {
  const gaining = rows.filter((row) => row.direction === "gaining" && row.attention !== "concentrated");
  const declining = rows.filter((row) => row.direction === "declining" && row.attention !== "concentrated");
  const emerging = rows.filter((row) => row.attention === "emerging");
  const created = rows.filter((row) => row.direction === "new");
  const line = (row: RotationRow) =>
    `${row.label} (${row.narrativeId.slice(0, 8)}): volume share ${shareText(row.volumeShare)}, volume change ${pct(row.volumeChange)}, liquidity ${money(row.liquidity)}, liquidity change ${pct(row.liquidityChange)}.`;
  return {
    active: emerging.length ? emerging.map(line) : ["No tracked narrative currently meets the emerging rule on stored snapshots."],
    rotation: [
      gaining[0] ? `Largest measured activity increase: ${line(gaining[0])}` : "No narrative gained at least 15% of volume or liquidity versus its first stored snapshot.",
      declining[0] ? `Largest measured activity decrease: ${line(declining[0])}` : "No narrative lost at least 15% of volume or liquidity versus its first stored snapshot.",
    ],
    movements: rows.slice(0, 5).map(line),
    discoveries: created.length ? created.map((row) => `${row.label} (${row.narrativeId.slice(0, 8)}) has a single stored snapshot at ${row.latestAt}. That is a first observation, not a week of history.`) : ["No narrative is limited to a single stored snapshot."],
    supporting: rows.filter((row) => row.volumeShare !== null).slice(0, 5).map((row) => `${row.label} accounts for ${shareText(row.volumeShare)} of tracked snapshot volume and ${shareText(row.liquidityShare)} of tracked snapshot liquidity.`),
    contradictory: [
      ...rows.filter((row) => row.direction === "mixed").map((row) => `${row.label} volume and liquidity moved in opposite directions. ${row.why}`),
      ...rows.filter((row) => row.attention === "concentrated").map((row) => row.why),
      ...rows.filter((row) => row.classification === "unclassified").map((row) => `${row.label} (${row.narrativeId.slice(0, 8)}) has no agreed metadata theme. The activity cluster is measured. The name is not.`),
    ],
    historical: [
      coverage.weekOverWeek
        ? "A seven-day baseline snapshot is stored."
        : `Week-over-week comparison is withheld. Stored coverage is ${coverage.hourLabel}, from ${coverage.firstAt ?? "n/a"} to ${coverage.lastAt ?? "n/a"}.`,
      coverage.retention7d ? "7-day liquidity retention can be computed from stored snapshots." : "7-day liquidity retention is not computed.",
      coverage.retention30d ? "30-day liquidity retention can be computed from stored snapshots." : "30-day liquidity retention is not computed.",
      "A narrative missing from a later snapshot is an ingestion gap unless a later row marks its members inactive. It is not evidence that the tokens disappeared.",
    ],
    limitations: [
      "Shares use only narratives Narrative Genesis has stored. They are not shares of all Solana trading.",
      "Volume and liquidity are CoinGecko pool figures copied into lifecycle snapshots at ingestion time.",
      "A 15% move is the documented activity threshold. It is not a prediction.",
      "A pool above 75% of cluster liquidity blocks a narrative-rotation label.",
      coverage.marketCapTotal > 0
        ? "Market-cap share is included only for narratives where a positive cap is stored for at least half of active members."
        : "Market-cap share is omitted. A positive cap is not stored for enough members.",
      "The model reading, when present, may only restate this brief.",
    ],
  };
}
