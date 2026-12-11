import { listNarratives } from "@/lib/db/read";
import { jsonOk } from "@/lib/http";

export const dynamic = "force-dynamic";

export function GET() {
  return jsonOk(listNarratives());
}
