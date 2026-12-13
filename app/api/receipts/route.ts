import { run } from "@/lib/db";
import { getReport } from "@/lib/db/read";
import { jsonError, jsonOk } from "@/lib/http";
import { explorerTx, inspectMemoTransaction, solanaConfig, verifyCanonical } from "@/lib/solana/verify";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: { reportId?: string; signature?: string; wallet?: string };
  try {
    body = (await request.json()) as { reportId?: string; signature?: string; wallet?: string };
  } catch {
    return jsonError("Invalid JSON.");
  }
  if (!body.reportId || !body.signature) return jsonError("reportId and signature are required.");
  const report = await getReport(body.reportId);
  if (!report) return jsonError("Report not found.", 404);
  const canonical = (report.full_report as { canonical?: unknown }).canonical;
  if (!canonical) return jsonError("This report has no canonical payload to verify.", 422);

  const chain = await inspectMemoTransaction(body.signature);
  const check = verifyCanonical(canonical, report.content_hash, chain.memo);
  const network = solanaConfig().network;
  if (check.memoReportId && check.memoReportId !== report.id) {
    return jsonError("The memo report id does not match this report.", 422);
  }
  const status = chain.confirmed && check.verified ? "confirmed" : chain.error ? "failed" : "mismatch";
  const id = crypto.randomUUID();
  const explorer = explorerTx(body.signature, network);
  await run(
    `INSERT INTO solana_receipts (
      id, report_id, content_hash, transaction_signature, network, wallet_address, explorer_url, created_at, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, report.id, check.recomputed, body.signature, network, body.wallet ?? null, explorer, new Date().toISOString(), status],
  );
  if (!chain.confirmed) return jsonError(chain.error ?? "Transaction was not confirmed.", 422);
  if (!check.verified) {
    return jsonError(check.memoError || "The on-chain memo hash does not match this report.", 422);
  }
  return jsonOk({ id, status, explorer, hash: check.recomputed, network });
}
