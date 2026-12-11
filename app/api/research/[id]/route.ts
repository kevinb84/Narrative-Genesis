import { getReport } from "@/lib/db/read";
import { jsonError, jsonOk } from "@/lib/http";

export const dynamic = "force-dynamic";

export function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  return context.params.then(({ id }) => {
    const report = getReport(id);
    if (!report) return jsonError("Report not found.", 404);
    return jsonOk(report);
  });
}
