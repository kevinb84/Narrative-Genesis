export function log(level: "info" | "warn" | "error", message: string, extra?: Record<string, unknown>) {
  console.log(
    JSON.stringify({
      ts: new Date().toISOString(),
      level,
      message,
      ...extra,
    }),
  );
}
