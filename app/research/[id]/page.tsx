import Link from "next/link";
import { notFound } from "next/navigation";
import { ReceiptPublisher } from "@/components/receipt-publisher";
import { getReport } from "@/lib/db/read";
import { formatTime } from "@/lib/format";
import { solanaConfig } from "@/lib/solana/verify";

export const dynamic = "force-dynamic";

const sections = [
  ["synopsis", "Synopsis"],
  ["evidence", "Evidence"],
  ["contradictions", "Contradictions"],
  ["alternatives", "Alternatives"],
  ["history", "History"],
  ["invalidation", "Invalidation"],
  ["receipt", "Solana receipt"],
] as const;

export default async function ResearchReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const report = getReport(id);
  if (!report) notFound();
  const full = report.full_report as {
    interpretation?: string;
    alternativeExplanations?: string[];
    speculativeLabel?: string | null;
    disclaimer?: string;
    limitations?: string[];
    lifecycle?: string;
  };
  const alternatives = full.alternativeExplanations ?? [];
  const support = report.supporting_evidence as Array<{ symbol?: string; anomalyReasons?: string[]; return24h?: number | null }>;
  const contradictions = report.contradictory_evidence as string[];
  const historyRaw = report.historical_context as
    | Array<{
        similarity?: number | null;
        similarity_score?: number | null;
        outcome?: string;
        duration?: string | null;
        observed_duration?: string | null;
        limitations?: string;
      }>
    | { analogues?: Array<{ similarity?: number | null; outcome?: string; duration?: string | null; limitations?: string }> };
  const history = Array.isArray(historyRaw) ? historyRaw : historyRaw?.analogues ?? [];
  const receipt = report.receipt as { id?: string; status?: string; explorer_url?: string; network?: string } | undefined;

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

      <div className="space-y-4">
        <header className="panel p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="kicker">Narrative Genesis research</p>
            <span className={`pill ${report.model.startsWith("deterministic") ? "" : "violet"}`}>{report.model}</span>
          </div>
          <h1 className="mt-3 text-3xl font-medium">{report.title ?? "Research report"}</h1>
          <p className="mt-2 text-xs text-[#91a09f]">
            Generated {formatTime(report.generated_at)} · prompt {report.prompt_version} · method {report.methodology_version ?? "—"}
          </p>
        </header>

        <section id="synopsis" className="panel p-5">
          <h2 className="text-lg">Synopsis</h2>
          <p className="mt-3 text-sm leading-7 text-[#d5dedc]">{report.summary}</p>
          {full.interpretation ? <p className="mt-3 text-sm leading-7 text-[#91a09f]">{full.interpretation}</p> : null}
          {full.speculativeLabel ? <p className="mt-3 text-sm text-[#b9a2ff]">Speculative label, not a classification: {full.speculativeLabel}</p> : null}
          {full.disclaimer ? <p className="mt-3 text-xs text-[#f3bd69]">{full.disclaimer}</p> : null}
          {full.lifecycle ? <p className="mt-3 text-sm text-[#91a09f]">{full.lifecycle}</p> : null}
        </section>

        <section id="evidence" className="panel p-5">
          <h2 className="text-lg">Supporting evidence</h2>
          <p className="mt-1 text-xs text-[#91a09f]">Taken from the stored cluster. The model is not allowed to invent figures.</p>
          <ul className="mt-3 space-y-3">
            {support.length === 0 ? <li className="text-sm text-[#91a09f]">No member evidence was stored on this report.</li> : null}
            {support.map((item, index) => (
              <li key={`${item.symbol}-${index}`} className="rounded-xl border border-[#273238] px-3 py-2 text-sm">
                <strong>{item.symbol ?? "Member"}</strong>
                <p className="text-[#91a09f]">{item.anomalyReasons?.join("; ") || "Member of the stored cluster."}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="contradictions" className="panel p-5">
          <h2 className="text-lg">What argues against the label</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-[#f3bd69]">
            {contradictions.length === 0 ? <li>No contradictory notes were stored.</li> : null}
            {contradictions.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>

        <section id="alternatives" className="panel p-5">
          <h2 className="text-lg">Alternative explanations</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-[#d5dedc]">
            {alternatives.length === 0 ? <li className="text-[#91a09f]">None stored.</li> : null}
            {alternatives.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>

        <section id="history" className="panel p-5">
          <h2 className="text-lg">Historical comparisons</h2>
          <p className="mt-1 text-xs text-[#91a09f]">Only clusters previously stored by this app. A short history is reported as insufficient coverage.</p>
          {history.length === 0 ? (
            <p className="mt-3 text-sm text-[#91a09f]">No analogue was similar enough to cite.</p>
          ) : (
            <ul className="mt-3 space-y-3 text-sm">
              {history.map((item, index) => (
                <li key={`${item.outcome}-${index}`} className="border-b border-[#273238] pb-3">
                  <span className="num">Similarity {(item.similarity ?? item.similarity_score)?.toFixed(2) ?? "—"}</span>
                  <span className="ml-2 pill">{item.outcome ?? "unscored"}</span>
                  <p className="mt-1 text-[#91a09f]">{item.duration ?? item.observed_duration}</p>
                  {item.limitations ? <p className="text-xs text-[#91a09f]">{item.limitations}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section id="invalidation" className="panel p-5">
          <h2 className="text-lg">What would invalidate this reading</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6">
            {report.invalidation_conditions.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-[#91a09f]">{report.confidence_explanation}</p>
          {(full.limitations ?? []).map((item) => (
            <p key={item} className="mt-2 text-xs text-[#91a09f]">{item}</p>
          ))}
        </section>

        <section id="receipt">
          <ReceiptPublisher reportId={report.id} sha256={report.content_hash} network={solanaConfig().network} />
          {receipt?.id ? (
            <p className="mt-3 text-sm text-[#91a09f]">
              Stored receipt: {receipt.status} on {receipt.network}.{" "}
              <Link className="text-[#8be4b4]" href={`/receipts/${receipt.id}`}>
                Open verification
              </Link>
            </p>
          ) : (
            <p className="mt-3 text-sm text-[#91a09f]">No wallet has signed this fingerprint yet. The hash above is what the memo would carry.</p>
          )}
        </section>

        <p className="text-xs leading-5 text-[#91a09f]">
          Footnote: market figures come from CoinGecko pool snapshots ingested by Narrative Genesis. Fingerprint{" "}
          <span className="num break-all text-[#8be4b4]">{report.content_hash}</span>
        </p>
      </div>
    </div>
    </div>
  );
}
