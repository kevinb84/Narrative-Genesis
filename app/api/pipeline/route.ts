import { jsonError, jsonOk } from "@/lib/http";
import { runPipeline } from "@/lib/pipeline/run";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(request: Request) {
  const token = process.env.INGEST_TOKEN;
  if (token && request.headers.get("x-ingest-token") !== token) {
    return jsonError("Ingestion token rejected.", 401);
  }
  const force = new URL(request.url).searchParams.get("force") === "1";
  const result = await runPipeline(force);
  const status = result.status === "failed" ? 502 : 200;
  if (result.status === "failed") return jsonError(result.message, status);
  return jsonOk(result);
}
