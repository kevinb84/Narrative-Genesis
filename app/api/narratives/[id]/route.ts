import { getNarrative } from "@/lib/db/read";
import { jsonError, jsonOk } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const narrative = await getNarrative(id);
  if (!narrative) return jsonError("Narrative not found.", 404);
  return jsonOk(narrative);
}
