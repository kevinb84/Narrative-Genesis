import { get } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/http";

export const dynamic = "force-dynamic";

export function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return context.params.then(({ id }) => {
    const receipt = get(`SELECT * FROM solana_receipts WHERE id = ?`, [id]);
    if (!receipt) return jsonError("Receipt not found.", 404);
    return jsonOk(receipt);
  });
}
