import { listNarratives } from "@/lib/db/read";
import { jsonOk } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  return jsonOk(await listNarratives());
}
