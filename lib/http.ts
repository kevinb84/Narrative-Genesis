import { METHODOLOGY_VERSION } from "@/lib/config";

export function jsonOk(data: unknown, extra?: Record<string, unknown>) {
  return Response.json({
    success: true,
    data,
    meta: {
      generated_at: new Date().toISOString(),
      methodology_version: METHODOLOGY_VERSION,
      ...extra,
    },
  });
}

export function jsonError(message: string, status = 400) {
  return Response.json({ success: false, error: message }, { status });
}
