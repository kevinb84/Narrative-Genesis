import { getNarrative } from "@/lib/db/read";
import { jsonError, jsonOk } from "@/lib/http";

export const dynamic = "force-dynamic";

export function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return context.params.then(({ id }) => {
    const narrative = getNarrative(id);
    if (!narrative) return jsonError("Narrative not found.", 404);
    return jsonOk(narrative);
  });
}
