import Link from "next/link";
import { listReports } from "@/lib/db/read";
import { formatTime } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function ResearchIndex() {
  const reports = await listReports();
  return (
    <div className="space-y-6">
      <header>
        <p className="kicker">AI research</p>
        <h1 className="mt-2 text-3xl font-medium">Reports a judge can read in one pass</h1>
        <p className="mt-2 max-w-2xl text-sm text-[#91a09f]">
          Each report states the supporting evidence, what argues against it, other explanations, earlier stored clusters, and what would invalidate the discovery. An AI reading is labeled separately and cannot change the scores.
        </p>
      </header>
      {reports.length === 0 ? (
        <p className="panel p-6 text-sm text-[#91a09f]">No reports yet. Open a discovery after ingestion.</p>
      ) : (
        <div className="grid gap-3">
          {reports.map((report) => (
            <Link key={report.id} href={`/research/${report.id}`} className="panel p-5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-medium">{report.title ?? "Untitled discovery"}</h2>
                <span className={`pill ${report.model.startsWith("deterministic") ? "" : "violet"}`}>{report.model}</span>
              </div>
              <p className="mt-2 text-sm text-[#91a09f]">{report.summary}</p>
              <p className="num mt-2 text-xs text-[#91a09f]">
                {formatTime(report.generated_at)} · {report.content_hash.slice(0, 16)}…
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
