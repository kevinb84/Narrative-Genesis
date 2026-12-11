import { generateAiReport } from "@/lib/ai/research";
import { jsonError, jsonOk } from "@/lib/http";

export const dynamic = "force-dynamic";

const recent = new Map<string, number>();

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const last = recent.get(id) ?? 0;
  if (Date.now() - last < 20_000) return jsonError("Wait a few seconds before generating another interpretation.", 429);
  recent.set(id, Date.now());
  const result = await generateAiReport(id);
  if (!result.ok) return jsonError(result.error, 502);
  return jsonOk({ reportId: result.reportId });
}
