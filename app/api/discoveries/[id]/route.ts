import { getDiscovery } from "@/lib/db/read";
import { jsonError, jsonOk } from "@/lib/http";

export const dynamic = "force-dynamic";

export function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return context.params.then(({ id }) => {
    const discovery = getDiscovery(id);
    if (!discovery) return jsonError("Discovery not found.", 404);
    return jsonOk(discovery);
  });
}
