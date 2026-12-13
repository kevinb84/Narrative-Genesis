import { get } from "@/lib/db";
import { getReport } from "@/lib/db/read";
import { jsonError, jsonOk } from "@/lib/http";
import { inspectMemoTransaction, verifyCanonical } from "@/lib/solana/verify";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const receipt = await get<{
    id: string;
    report_id: string;
    content_hash: string;
    transaction_signature: string | null;
    network: string;
    status: string;
    explorer_url: string | null;
  }>(`SELECT * FROM solana_receipts WHERE id = ?`, [id]);
  if (!receipt) return jsonError("Receipt not found.", 404);
  const report = await getReport(receipt.report_id);
  if (!report) return jsonError("Report missing for this receipt.", 404);
  const canonical = (report.full_report as { canonical?: unknown }).canonical;
  if (!canonical || !receipt.transaction_signature) {
    return jsonOk({ verified: false, reason: "Receipt is missing a canonical report or signature.", receipt });
  }
  const chain = await inspectMemoTransaction(receipt.transaction_signature);
  const check = verifyCanonical(canonical, receipt.content_hash, chain.memo);
  const verified = chain.confirmed && check.verified && check.memoReportId === report.id;
  return jsonOk({
    verified,
    network: receipt.network,
    explorer: receipt.explorer_url,
    recomputed: check.recomputed,
    storedHash: receipt.content_hash,
    memoHash: check.memoHash,
    chainError: chain.error,
    memoError: check.memoError,
    hashMatchesStored: check.hashMatchesStored,
  });
}
