import Link from "next/link";
import { notFound } from "next/navigation";
import { ReceiptPublisher, type StoredReceipt } from "@/components/receipt-publisher";
import { readResearch, ResearchDocument } from "@/components/research-document";
import { getDiscovery, getReport } from "@/lib/db/read";
import { windowNotes } from "@/lib/format";
import { solanaConfig, verifyCanonical } from "@/lib/solana/verify";

export const dynamic = "force-dynamic";

const sections = [
  ["evidence", "Supporting evidence"],
  ["contradictions", "Contradictory evidence"],
  ["alternatives", "Alternative explanations"],
  ["history", "Historical comparisons"],
  ["invalidation", "Invalidation"],
  ["sources", "Sources"],
  ["receipt", "Solana receipt"],
] as const;

export default async function ResearchReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const report = await getReport(id);
  if (!report) notFound();
  const brief = readResearch(report);
  const discovery = await getDiscovery(report.discovery_id);
  const receipt = (report.receipt as StoredReceipt | null) ?? null;

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#273238] px-4 py-3">
        <p className="text-sm font-medium">Narrative Genesis research report</p>
        <span className={`pill ${report.model.startsWith("deterministic") ? "" : "violet"}`}>{report.model}</span>
      </div>
    <div className="grid gap-4 p-4 lg:grid-cols-[210px_1fr]">
      <nav className="h-fit lg:sticky lg:top-4">
        <p className="px-2 pb-2 text-xs uppercase tracking-[0.14em] text-[#91a09f]">Research report</p>
        {sections.map(([href, label]) => (
          <a key={href} href={`#${href}`} className="block rounded-lg px-2 py-2 text-sm text-[#c5d0ce] hover:bg-[#10161a]">
            {label}
          </a>
        ))}
        <Link href={`/discoveries/${report.discovery_id}`} className="mt-2 block px-2 text-xs text-[#8be4b4]">
          Open the discovery
        </Link>
      </nav>

      <div className="min-w-0 p-6 sm:p-8">
        <ResearchDocument brief={brief} windowNotes={windowNotes(discovery?.assets ?? [])} />
        <div id="receipt" className="mt-8">
          <ReceiptPublisher
            reportId={report.id}
            sha256={report.content_hash}
            network={solanaConfig().network}
            preparedAt={report.generated_at}
            receipt={receipt}
            fingerprintMatches={
              report.full_report.canonical
                ? verifyCanonical(report.full_report.canonical, report.content_hash, null).hashMatchesStored
                : null
            }
          />
        </div>
      </div>
    </div>
    </div>
  );
}
