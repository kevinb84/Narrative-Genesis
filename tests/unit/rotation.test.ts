import { describe, expect, it } from "vitest";
import { buildRotation, type RotationNarrative, type RotationSnapshot } from "@/lib/rotation/analyze";

const narratives: RotationNarrative[] = [
  { id: "lead", label: "Unclassified Solana market cluster", stage: "emergence", classification: "unclassified" },
  { id: "pump", label: "Pump Fun", stage: "birth", classification: "hypothesis" },
  { id: "other", label: "Unclassified Solana market cluster", stage: "birth", classification: "unclassified" },
];

const shortSnapshots: RotationSnapshot[] = [
  { narrativeId: "lead", at: "2026-12-12T23:14:53.221Z", volume: 13_127_363, liquidity: 182_455, breadth: 54.4, memberCount: 4 },
  { narrativeId: "pump", at: "2026-12-12T23:14:53.221Z", volume: 682_677, liquidity: 566_924, breadth: 57.2, memberCount: 4 },
  { narrativeId: "other", at: "2026-12-12T23:14:53.221Z", volume: 5_865_552, liquidity: 469_308, breadth: 40.6, memberCount: 3 },
  { narrativeId: "lead", at: "2026-12-13T01:51:34.688Z", volume: 14_796_001, liquidity: 159_470, breadth: 42.9, memberCount: 3 },
  { narrativeId: "pump", at: "2026-12-13T01:51:34.688Z", volume: 3_660_107, liquidity: 318_483, breadth: 44.7, memberCount: 3 },
  { narrativeId: "other", at: "2026-12-13T01:51:34.688Z", volume: 2_097_124, liquidity: 772_926, breadth: 43.4, memberCount: 3 },
];

describe("narrative rotation", () => {
  it("computes tracked shares from the real short snapshot window and withholds a week", () => {
    const report = buildRotation({
      narratives,
      snapshots: shortSnapshots,
      members: [
        { narrativeId: "lead", symbol: "BEAT", liquidityUsd: 106_300, marketCapUsd: null },
        { narrativeId: "lead", symbol: "ADAM", liquidityUsd: 34_700, marketCapUsd: null },
        { narrativeId: "lead", symbol: "FAUCAT", liquidityUsd: 18_500, marketCapUsd: null },
        { narrativeId: "pump", symbol: "ONE", liquidityUsd: 300_000, marketCapUsd: 10 },
        { narrativeId: "pump", symbol: "TWO", liquidityUsd: 10_000, marketCapUsd: null },
        { narrativeId: "other", symbol: "AAA", liquidityUsd: 20_000, marketCapUsd: 5 },
        { narrativeId: "other", symbol: "BBB", liquidityUsd: 20_000, marketCapUsd: 5 },
      ],
      now: "2026-12-13T02:00:00.000Z",
    });
    const shares = report.rows.reduce((sum, row) => sum + (row.volumeShare ?? 0), 0);
    expect(shares).toBeCloseTo(1, 5);
    expect(report.coverage.weekOverWeek).toBe(false);
    expect(report.coverage.retention7d).toBe(false);
    expect(report.coverage.retention30d).toBe(false);
    expect(report.coverage.hours).toBeLessThan(4);
    const lead = report.rows.find((row) => row.narrativeId === "lead");
    const pump = report.rows.find((row) => row.narrativeId === "pump");
    expect(lead?.volumeChange).toBeGreaterThan(0);
    expect(lead?.liquidityChange).toBeLessThan(0);
    expect(lead?.attention).not.toBe("concentrated");
    expect(pump?.attention).toBe("concentrated");
    expect(report.gaining.some((row) => row.narrativeId === "pump")).toBe(false);
    expect(report.rows.find((row) => row.narrativeId === "lead")?.marketCapShare).toBeNull();
    expect(report.rows.filter((row) => row.marketCapShare !== null)).toHaveLength(2);
    const blank = report.heatmaps.volume.cells.find((cell) => cell.narrativeId === "lead" && cell.at === "missing");
    expect(blank).toBeUndefined();
    const absent = report.heatmaps.volume.cells.filter((cell) => !cell.present);
    expect(absent.every((cell) => cell.share === null)).toBe(true);
  });

  it("uses a seven-day baseline only when a snapshot sits near that age", () => {
    const latest = "2026-12-20T00:00:00.000Z";
    const week = "2026-12-13T00:00:00.000Z";
    const report = buildRotation({
      narratives: [narratives[0]],
      snapshots: [
        { narrativeId: "lead", at: "2026-12-01T00:00:00.000Z", volume: 100, liquidity: 100, breadth: 40, memberCount: 3 },
        { narrativeId: "lead", at: week, volume: 150, liquidity: 120, breadth: 45, memberCount: 3 },
        { narrativeId: "lead", at: latest, volume: 180, liquidity: 90, breadth: 45, memberCount: 3 },
      ],
      members: [
        { narrativeId: "lead", symbol: "A", liquidityUsd: 30, marketCapUsd: null },
        { narrativeId: "lead", symbol: "B", liquidityUsd: 30, marketCapUsd: null },
        { narrativeId: "lead", symbol: "C", liquidityUsd: 30, marketCapUsd: null },
      ],
      now: latest,
    });
    const row = report.rows[0];
    expect(report.coverage.weekOverWeek).toBe(true);
    expect(report.coverage.retention7d).toBe(true);
    expect(report.coverage.retention30d).toBe(false);
    expect(row.weekBaselineAt).toBe(week);
    expect(row.weekVolumeChange).toBeCloseTo(0.2, 5);
    expect(row.volumeChange).toBeCloseTo(0.8, 5);
    expect(row.baselineAt).toBe("2026-12-01T00:00:00.000Z");
  });

  it("does not call a single snapshot an emerging narrative", () => {
    const report = buildRotation({
      narratives: [{ id: "fresh", label: "New cluster", stage: "birth", classification: "hypothesis" }],
      snapshots: [{ narrativeId: "fresh", at: "2026-12-13T01:00:00.000Z", volume: 50_000, liquidity: 20_000, breadth: 40, memberCount: 3 }],
      members: [
        { narrativeId: "fresh", symbol: "A", liquidityUsd: 8_000, marketCapUsd: null },
        { narrativeId: "fresh", symbol: "B", liquidityUsd: 7_000, marketCapUsd: null },
        { narrativeId: "fresh", symbol: "C", liquidityUsd: 5_000, marketCapUsd: null },
      ],
      now: "2026-12-13T02:00:00.000Z",
    });
    expect(report.rows[0].direction).toBe("new");
    expect(report.rows[0].attention).not.toBe("emerging");
    expect(report.emerging).toHaveLength(0);
  });

  it("does not turn a zero baseline into an infinite change", () => {
    const report = buildRotation({
      narratives: [narratives[0]],
      snapshots: [
        { narrativeId: "lead", at: "2026-12-12T00:00:00.000Z", volume: 0, liquidity: 0, breadth: 10, memberCount: 3 },
        { narrativeId: "lead", at: "2026-12-12T02:00:00.000Z", volume: 10, liquidity: 10, breadth: 10, memberCount: 3 },
      ],
      members: [],
      now: "2026-12-12T03:00:00.000Z",
    });
    expect(report.rows[0].volumeChange).toBeNull();
    expect(report.rows[0].liquidityChange).toBeNull();
    expect(report.rows[0].direction).toBe("stable");
  });
});
