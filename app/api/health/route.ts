import { jsonOk } from "@/lib/http";
import { coinGeckoConfigured } from "@/lib/coingecko/client";
import { databaseDriver, get } from "@/lib/db";
import { solanaConfig } from "@/lib/solana/verify";

export const dynamic = "force-dynamic";

export async function GET() {
  const latest = await get<{ status: string; finished_at: string | null }>(
    `SELECT status, finished_at FROM ingestion_runs ORDER BY started_at DESC LIMIT 1`,
  );
  const cg = coinGeckoConfigured();
  return jsonOk({
    status: "ok",
    database: databaseDriver(),
    coingecko: { configuredKey: cg.hasKey, baseUrl: cg.baseUrl },
    ai: {
      provider: "openrouter",
      configured: Boolean(process.env.OPENROUTER_API_KEY || process.env.AI_API_KEY),
      model: process.env.AI_MODEL || "openai/gpt-4o-mini",
    },
    solana: solanaConfig().network,
    latestIngestion: latest ?? null,
  });
}
