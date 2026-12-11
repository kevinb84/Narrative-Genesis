import { listDiscoveries } from "@/lib/db/read";
import { jsonOk } from "@/lib/http";

export const dynamic = "force-dynamic";

export function GET(request: Request) {
  const sort = new URL(request.url).searchParams.get("sort") ?? "newest";
  const allowed = new Set(["newest", "novelty", "momentum", "confidence", "breadth"]);
  return jsonOk(listDiscoveries(allowed.has(sort) ? sort : "newest"));
}
