export function memoPayload(reportId: string, sha256: string): string {
  return JSON.stringify({
    app: "narrative-genesis",
    version: "1",
    report_id: reportId,
    sha256,
  });
}
