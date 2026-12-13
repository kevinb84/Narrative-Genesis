import { NextResponse } from "next/server";
import { parseJson } from "@/lib/db";
import { getRotationInputs } from "@/lib/db/read";
import { buildRotation } from "@/lib/rotation/analyze";

export const dynamic = "force-dynamic";

export async function GET() {
  const stored = await getRotationInputs();
  const report = buildRotation({
    narratives: stored.narratives.map((row) => ({
      id: row.id,
      label: row.proposed_label,
      stage: row.lifecycle_stage,
      classification: row.classification_status,
    })),
    snapshots: stored.snapshots.map((row) => ({
      narrativeId: row.narrative_id,
      at: stamp(row.snapshot_at),
      volume: row.volume,
      liquidity: row.liquidity,
      breadth: row.breadth,
      memberCount: (() => {
        const parsed = parseJson<{ memberCount?: number }>(row.evidence, {});
        return typeof parsed.memberCount === "number" ? parsed.memberCount : null;
      })(),
    })),
    members: stored.members.map((row) => ({
      narrativeId: row.narrative_id,
      symbol: row.symbol,
      liquidityUsd: row.liquidity_usd,
      marketCapUsd: row.market_cap_usd,
    })),
  });
  return NextResponse.json(report);
}

function stamp(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value ?? "");
}
