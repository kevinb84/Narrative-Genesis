import Link from "next/link";
import { parseJson } from "@/lib/db";
import { formatPct, formatTime, formatUsd } from "@/lib/format";

const SCORE_NOTES: Record<string, string> = {
  novelty: "Higher when member pools are new and no stored cluster has a similar feature centroid. Not a forecast.",
  momentum: "Robust z-scores of volume acceleration and market-relative 24h return. 50 matches the eligible universe.",
  breadth: "Member count plus how evenly liquidity is spread. One dominant pool scores lower.",
  persistence: "Rises only when a later ingestion finds the same narrative again.",
  confidence:
    "Weighted sum: 0.30 data completeness + 0.22 breadth + 0.18 persistence + 0.18 feature agreement + 0.12 metadata agreement. Evidence quality, not a probability of success.",
};

type Member = {
  symbol?: string;
  name?: string;
  anomalyReasons?: string[];
  return24h?: number | null;
  volumeAcceleration?: number | null;
  liquidityUsd?: number | null;
};

type Analogue = {
  title: string | null;
  similarity: number | null;
  outcome: string | null;
  duration: string | null;
  method: string | null;
  limitations: string | null;
};

export type ResearchBrief = {
  title: string;
  model: string;
  generatedAt: string;
  promptVersion: string;
  methodology: string | null;
  summary: string;
  interpretation: string | null;
  speculativeLabel: string | null;
  disclaimer: string | null;
  lifecycle: string | null;
  members: Member[];
  contradictions: string[];
  alternatives: string[];
  analogues: Analogue[];
  historyNote: string | null;
  invalidation: string[];
  confidenceExplanation: string | null;
  limitations: string[];
  scores: Record<string, number | null>;
  discoveryId: string;
  contentHash: string;
};

function textList(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  return [];
}

function noteText(value: unknown): string | null {
  const parsed = typeof value === "string" ? parseJson<unknown>(value, value) : value;
  if (typeof parsed === "string" && parsed.trim()) return parsed.trim();
  if (Array.isArray(parsed)) {
    const lines = parsed.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
    return lines.length ? lines.join(" ") : null;
  }
  return null;
}

function readAnalogues(value: unknown): Analogue[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    const features = typeof row.supporting_features === "string" || (row.supporting_features && typeof row.supporting_features === "object")
      ? parseJson<Record<string, unknown>>(row.supporting_features, {})
      : {};
    const featuresRecord = row.features && typeof row.features === "object" ? (row.features as Record<string, unknown>) : features;
    const similarity = typeof row.similarity_score === "number" ? row.similarity_score : typeof row.similarity === "number" ? row.similarity : null;
    return [{
      title: typeof featuresRecord.title === "string" ? featuresRecord.title : typeof row.title === "string" ? row.title : null,
      similarity,
      outcome: typeof row.outcome === "string" ? row.outcome : null,
      duration: typeof row.observed_duration === "string" ? row.observed_duration : typeof row.duration === "string" ? row.duration : null,
      method: typeof row.comparison_method === "string" ? row.comparison_method : null,
      limitations: noteText(row.limitations),
    }];
  });
}

export function readResearch(report: {
  title?: string | null;
  model: string;
  generated_at: string;
  prompt_version: string;
  methodology_version?: string | null;
  summary: string;
  supporting_evidence: unknown;
  contradictory_evidence: unknown;
  historical_context: unknown;
  invalidation_conditions: unknown;
  confidence_explanation?: string | null;
  full_report: Record<string, unknown>;
  storedAnalogues?: unknown;
  discovery_id: string;
  content_hash: string;
}): ResearchBrief {
  const full = report.full_report;
  const canonical = full.canonical && typeof full.canonical === "object" ? (full.canonical as Record<string, unknown>) : {};
  const scoreRecord = canonical.scores && typeof canonical.scores === "object" ? (canonical.scores as Record<string, unknown>) : {};
  const scores: Record<string, number | null> = {};
  for (const key of ["novelty", "momentum", "breadth", "persistence", "confidence"]) {
    const value = scoreRecord[key];
    scores[key] = typeof value === "number" ? value : null;
  }
  const fromReport = readAnalogues(report.historical_context);
  const fromStore = readAnalogues(report.storedAnalogues);
  const context = report.historical_context && typeof report.historical_context === "object" && !Array.isArray(report.historical_context)
    ? (report.historical_context as Record<string, unknown>)
    : null;
  const limitations = textList(full.limitations);
  const historyNote =
    (typeof context?.note === "string" ? context.note : null) ??
    limitations.find((item) => /histor/i.test(item)) ??
    (fromReport.length === 0 && fromStore.length === 0
      ? "Insufficient historical coverage. Narrative Genesis can only compare clusters it has already stored."
      : null);

  return {
    title: report.title ?? "Research report",
    model: report.model,
    generatedAt: report.generated_at,
    promptVersion: report.prompt_version,
    methodology: report.methodology_version ?? (typeof canonical.methodology_version === "string" ? canonical.methodology_version : null),
    summary: report.summary,
    interpretation: typeof full.interpretation === "string" ? full.interpretation : null,
    speculativeLabel: typeof full.speculativeLabel === "string" ? full.speculativeLabel : null,
    disclaimer: typeof full.disclaimer === "string" ? full.disclaimer : null,
    lifecycle: typeof full.lifecycle === "string" ? full.lifecycle : null,
    members: Array.isArray(report.supporting_evidence) ? (report.supporting_evidence as Member[]) : [],
    contradictions: textList(report.contradictory_evidence),
    alternatives: textList(full.alternativeExplanations),
    analogues: fromReport.length > 0 ? fromReport : fromStore,
    historyNote,
    invalidation: textList(report.invalidation_conditions),
    confidenceExplanation: report.confidence_explanation ?? null,
    limitations,
    scores,
    discoveryId: report.discovery_id,
    contentHash: report.content_hash,
  };
}

function outlierLine(members: Member[], windowNotes: Record<string, string>): string | null {
  const ranked = members.filter((member) => typeof member.return24h === "number" && member.symbol);
  if (ranked.length < 2) return null;
  const sorted = [...ranked].sort((a, b) => Math.abs(b.return24h ?? 0) - Math.abs(a.return24h ?? 0));
  const lead = sorted[0];
  const others = sorted.slice(1);
  const typical = others.reduce((sum, member) => sum + Math.abs(member.return24h ?? 0), 0) / others.length;
  if (Math.abs(lead.return24h ?? 0) < 0.5 || Math.abs(lead.return24h ?? 0) < typical * 3) return null;
  const note = lead.symbol ? windowNotes[lead.symbol] : undefined;
  const windowText = note ? ` The figure is measured ${note.replace(" · ", ", ")}: it is a launch-day move, not a full-day return.` : "";
  return `${lead.symbol} moved ${formatPct(lead.return24h)} in the stored 24h window, while the other members moved less.${windowText} One reading is that the cluster is that move plus weaker co-movement, not a shared product. Robust z-scores are clipped at ±3, so the outlier cannot dominate the similarity.`;
}

export function ResearchDocument({
  brief,
  compact = false,
  windowNotes = {},
}: {
  brief: ResearchBrief;
  compact?: boolean;
  windowNotes?: Record<string, string>;
}) {
  const derived = outlierLine(brief.members, windowNotes);
  const alternatives = derived ? [derived, ...brief.alternatives] : brief.alternatives;
  const shownMembers = compact ? brief.members.slice(0, 4) : brief.members;
  const shownAlt = compact ? alternatives.slice(0, 2) : alternatives;
  const shownContra = compact ? brief.contradictions.slice(0, 2) : brief.contradictions;
  const shownInvalid = compact ? brief.invalidation.slice(0, 3) : brief.invalidation;
  const shownHistory = compact ? brief.analogues.slice(0, 2) : brief.analogues;

  return (
    <article className={compact ? "" : "space-y-8"}>
      <header>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="kicker">Research brief</p>
          <span className={`pill ${brief.model.startsWith("deterministic") ? "" : "violet"}`}>{brief.model}</span>
        </div>
        {compact ? (
          <h2 className="mt-2 text-2xl font-medium tracking-tight">{brief.title}</h2>
        ) : (
          <h1 className="mt-3 text-3xl font-medium tracking-tight">{brief.title}</h1>
        )}
        <p className="mt-2 text-xs text-[#91a09f]">
          Generated {formatTime(brief.generatedAt)} · prompt {brief.promptVersion}
          {brief.methodology ? ` · method ${brief.methodology}` : ""}
        </p>
        <p className={`mt-4 text-sm leading-7 text-[#d5dedc] ${compact ? "line-clamp-4" : ""}`}>{brief.summary}</p>
        {!compact && brief.interpretation ? <p className="mt-3 text-sm leading-7 text-[#91a09f]">{brief.interpretation}</p> : null}
        {!compact && brief.lifecycle ? <p className="mt-3 text-sm text-[#91a09f]">{brief.lifecycle}</p> : null}
        {brief.speculativeLabel ? <p className="mt-3 text-sm text-[#b9a2ff]">Speculative label, not a classification: {brief.speculativeLabel}</p> : null}
        {brief.disclaimer ? <p className="mt-3 text-xs text-[#f3bd69]">{brief.disclaimer}</p> : null}
      </header>

      <div className={compact ? "mt-5 grid gap-3 lg:grid-cols-2" : "space-y-8"}>
        <section id="evidence" className={compact ? "rounded-2xl border border-[#273238] p-4" : ""}>
          <h2 className="text-sm font-medium">01 · Supporting evidence</h2>
          <p className="mt-1 text-[11px] leading-4 text-[#91a09f]">Stored cluster measurements. The model does not add figures.</p>
          {shownMembers.length === 0 ? (
            <p className="mt-3 text-sm text-[#91a09f]">No member evidence was stored on this report.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="compact-table">
                <thead>
                  <tr>
                    <th>Asset</th>
                    <th>24h</th>
                    <th>Liquidity</th>
                    <th>Why it supports membership</th>
                  </tr>
                </thead>
                <tbody>
                  {shownMembers.map((member, index) => (
                    <tr key={`${member.symbol}-${index}`}>
                      <td>
                        <strong className="font-medium">{member.symbol ?? "Member"}</strong>
                        {member.volumeAcceleration != null ? (
                          <div className="whitespace-nowrap text-[11px] text-[#91a09f]">{`accel ${member.volumeAcceleration.toFixed(2)}×`}</div>
                        ) : null}
                      </td>
                      <td className={`num ${(member.return24h ?? 0) < 0 ? "text-[#f17d7d]" : "text-[#8be4b4]"}`}>
                        {formatPct(member.return24h)}
                        {member.symbol && windowNotes[member.symbol] ? (
                          <div className="text-[10px] font-normal text-[#f3bd69]">{windowNotes[member.symbol]}</div>
                        ) : null}
                      </td>
                      <td className="num">{formatUsd(member.liquidityUsd)}</td>
                      <td className="max-w-sm text-xs text-[#c5d0ce]">{member.anomalyReasons?.join("; ") || "Included by feature similarity to anomalous members."}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!compact && Object.values(brief.scores).some((value) => value !== null) ? (
            <table className="compact-table mt-4">
              <thead>
                <tr>
                  <th>Score</th>
                  <th>Value</th>
                  <th>What it measures</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(SCORE_NOTES).map(([key, note]) => (
                  <tr key={key}>
                    <td className="capitalize">{key}</td>
                    <td className="num">{brief.scores[key] === null || brief.scores[key] === undefined ? "—" : Math.round(brief.scores[key] as number)}</td>
                    <td className="text-xs text-[#91a09f]">{note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </section>

        <section id="contradictions" className={compact ? "rounded-2xl border border-[#5a4630] bg-[#1a140c] p-4" : "rounded-2xl border border-[#5a4630] bg-[#1a140c] p-5"}>
          <h2 className="text-sm font-medium text-[#f3bd69]">02 · Contradictory evidence</h2>
          <ul className="mt-3 space-y-2 text-sm leading-6 text-[#f3bd69]">
            {shownContra.length === 0 ? <li>No contradictory note was stored.</li> : null}
            {shownContra.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>

        <section id="alternatives" className={compact ? "rounded-2xl border border-[#273238] p-4" : ""}>
          <h2 className="text-sm font-medium">03 · Alternative explanations</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-[#d5dedc]">
            {shownAlt.length === 0 ? <li className="text-[#91a09f]">None stored.</li> : null}
            {shownAlt.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ol>
          {!compact && brief.interpretation && brief.alternatives.length > 0 ? (
            <p className="mt-2 text-[11px] leading-4 text-[#91a09f]">
              The return comparison is read from stored snapshots. Any further explanations come from the written interpretation and are not new measurements.
            </p>
          ) : null}
        </section>

        <section id="history" className={compact ? "rounded-2xl border border-[#273238] p-4" : ""}>
          <h2 className="text-sm font-medium">04 · Historical comparisons</h2>
          <p className="mt-1 text-[11px] leading-4 text-[#91a09f]">
            Cosine similarity of member-average feature vectors against clusters this app has already stored. The model does not supply history.
          </p>
          {shownHistory.length === 0 ? (
            <div className="mt-3 space-y-2 text-sm text-[#91a09f]">
              <p>No earlier cluster in this app was similar enough to cite. Narrative Genesis only compares clusters it has stored, and that history is still short.</p>
              {brief.historyNote ? <p>{brief.historyNote}</p> : null}
            </div>
          ) : (
            <ul className="mt-3 space-y-3 text-sm">
              {shownHistory.map((item, index) => (
                <li key={`${item.title}-${index}`} className="border-b border-[#273238] pb-3">
                  <span className="font-medium">{item.title ?? "Earlier stored cluster"}</span>
                  <span className="num ml-2 text-[#8be4b4]">{item.similarity === null ? "—" : item.similarity.toFixed(2)}</span>
                  <span className="ml-2 pill">{item.outcome ?? "unscored"}</span>
                  {item.duration ? <p className="mt-1 text-[#91a09f]">{item.duration}</p> : null}
                  {item.limitations ? <p className="text-xs text-[#91a09f]">{item.limitations}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section id="invalidation" className={compact ? "rounded-2xl border border-[#273238] p-4 lg:col-span-2" : ""}>
          <h2 className="text-sm font-medium">05 · What would invalidate this discovery</h2>
          <ul className="mt-3 space-y-2 text-sm leading-6">
            {shownInvalid.map((item) => (
              <li key={item} className="flex gap-2">
                <span className="text-[#f17d7d]">×</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
          {brief.confidenceExplanation ? <p className="mt-3 text-sm text-[#91a09f]">{brief.confidenceExplanation}</p> : null}
        </section>
      </div>

      {compact ? null : (
        <section id="sources">
          <h2 className="text-sm font-medium">Sources</h2>
          <ol className="mt-3 space-y-3 text-sm leading-6">
            <li>
              <span className="text-[#91a09f]">[1] </span>
              <a className="text-[#8be4b4]" href="https://www.coingecko.com/" target="_blank" rel="noreferrer">
                CoinGecko
              </a>
              <span className="text-[#c5d0ce]"> — on-chain Solana pool snapshots ingested for this discovery. Prices, volume, and liquidity are copied from those snapshots.</span>
            </li>
            <li>
              <span className="text-[#91a09f]">[2] </span>
              <Link className="text-[#8be4b4]" href="/methodology">
                Methodology {brief.methodology ?? ""}
              </Link>
              <span className="text-[#c5d0ce]"> — the clustering, scoring, and lifecycle rules. A written interpretation cannot change them.</span>
            </li>
            <li>
              <span className="text-[#91a09f]">[3] </span>
              <Link className="text-[#8be4b4]" href={`/discoveries/${brief.discoveryId}`}>
                Discovery record
              </Link>
              <span className="text-[#c5d0ce]"> — the cluster, its members, and the evidence object this brief restates.</span>
            </li>
          </ol>
          <p className="mt-4 text-xs leading-5 text-[#91a09f]">
            Report fingerprint <span className="num break-all text-[#8be4b4]">{brief.contentHash}</span>
          </p>
          {brief.limitations.filter((item) => !/histor/i.test(item)).map((item) => (
            <p key={item} className="mt-2 text-xs text-[#91a09f]">{item}</p>
          ))}
        </section>
      )}
    </article>
  );
}
