import { getDiscovery } from "@/lib/db/read";
import { jsonError, jsonOk } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const discovery = await getDiscovery(id);
  if (!discovery) return jsonError("Discovery not found.", 404);
  return jsonOk(discovery);
}
