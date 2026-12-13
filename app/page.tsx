import Link from "next/link";
import { Activity, Calendar, Sparkles, Star } from "lucide-react";
import { RefreshButton } from "@/components/refresh-button";
import { ActivityChart } from "@/components/charts";
import { MarketPanel } from "@/components/market-panel";
import { RelationshipMap, type RelationshipEdge } from "@/components/relationship-map";
import { ReceiptPublisher, type StoredReceipt } from "@/components/receipt-publisher";
import { readResearch, ResearchDocument } from "@/components/research-document";
import { ConfidenceBreakdown } from "@/components/confidence-breakdown";
import { ReturnCheckPanel } from "@/components/return-check";
import { DiscoveryFunnel, type FunnelCoverage } from "@/components/discovery-funnel";
import { FreshnessIndicator } from "@/components/freshness-badge";
import { getDiscovery, getOverview, getReport, type DiscoveryCard } from "@/lib/db/read";
import type { ConfidenceInput } from "@/lib/engine/math";
import { formatAgo, formatPct, formatTime, formatUsd, returnWindowNote, stageLabel, windowNotes } from "@/lib/format";
import { solanaConfig, verifyCanonical } from "@/lib/solana/verify";

export const dynamic = "force-dynamic";

const stages = ["birth", "emergence", "expansion", "saturation", "decay"] as const;

function pickTop(rows: DiscoveryCard[]) {
  return (
    rows.find((row) => row.stage === "emergence") ??
    [...rows].sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0))[0] ??
    null
  );
}

function scoreLabel(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return Math.round(value).toString();
}

export default async function OverviewPage() {
  const initial = await getOverview();
  if (initial.assetCount === 0 && initial.latestRun?.status !== "failed") {
    await runPipelineSafe();
  }
  const data = await getOverview();
  const coverage = data.coverage as FunnelCoverage & {
    limitations?: string[];
    historicalNote?: string;
    benchmarkReturn24h?: number | null;
  };
  const topCard = pickTop(data.discoveries);
  const top = topCard ? await getDiscovery(topCard.id) : null;
  const reportCard = top?.reports[0] as { id: string; model: string; summary: string } | undefined;
  const fullReport = reportCard ? await getReport(reportCard.id) : null;
  const brief = fullReport ? readResearch(fullReport) : null;
  const evidence = (top?.evidence ?? {}) as {
    lifecycleReason?: string;
    sharedMetadata?: string[];
    contradictory?: string[];
    meanCosine?: number;
    edges?: RelationshipEdge[];
    minCosine?: number;
    methodologyVersion?: string;
    confidenceInputs?: ConfidenceInput[];
    dataWarnings?: string[];
  };
  const warnings = evidence.dataWarnings ?? derivedWarnings(top?.assets ?? []);
  const memberNames = (top?.assets ?? []).slice(0, 4).map((asset) => asset.symbol);
  const memberCount = top?.assets.length ?? topCard?.assetCount ?? 0;
  const explanation =
    evidence.lifecycleReason ||
    top?.description ||
    "No cluster has passed the similarity, breadth, and concentration rules yet.";
  const confidence = top?.confidence_score ?? null;
  const ring = confidence === null ? 0 : Math.max(0, Math.min(100, confidence));

  return (
    <div className="space-y-4">
      <section className="hero">
        <div className="planet" />
        <div className="coin" aria-hidden>
          <svg width="42" height="42" viewBox="0 0 42 42">
            <path d="M10 14h22M8 21h22M12 28h22" stroke="#8be4b4" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        </div>
          <div className="relative z-10 grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_220px]">
          <div className="min-w-0 max-w-2xl">
            <FreshnessIndicator finishedAt={data.latestRun?.finished_at ?? null} status={data.latestRun?.status ?? null} />
            <h1 className="text-4xl font-medium tracking-tight sm:text-5xl">
              {top ? (
                <>
                  The market is moving. <span className="text-[#8be4b4]">We found the connection.</span>
                </>
              ) : (
                <>The market is moving. <span className="text-[#91a09f]">No connection has cleared the rules yet.</span></>
              )}
            </h1>
            {top ? (
              <div className="mt-5 max-w-xl rounded-2xl border border-[#273238] bg-[#0b1014]/80 p-4">
                <p className="text-xs uppercase tracking-[0.14em] text-[#b9a2ff]">{stageLabel(top.lifecycle_stage)}</p>
                <p className="mt-1 text-lg font-medium">{top.title}</p>
                <p className="mt-2 text-sm leading-6 text-[#c5d0ce]">{explanation}</p>
                <p className="mt-3 text-xs text-[#91a09f]">
                  {`${memberCount} asset${memberCount === 1 ? "" : "s"}${memberNames.length ? ` · ${memberNames.join(", ")}` : ""}${typeof evidence.meanCosine === "number" ? ` · mean similarity ${evidence.meanCosine.toFixed(2)}` : ""}`}
                </p>
              </div>
            ) : (
              <p className="mt-3 max-w-lg text-sm leading-6 text-[#c5d0ce]">{explanation}</p>
            )}
            <div className="mt-5 flex flex-wrap items-center gap-3">
              {top ? (
                <Link className="btn solid" href={`/discoveries/${top.id}`}>
                  Explore discovery →
                </Link>
              ) : (
                <RefreshButton label="Read Solana pools" />
              )}
            </div>
          </div>
          <div className="panel p-4">
            <p className="text-xs text-[#91a09f]">Confidence · evidence quality</p>
            <div className="mt-1 flex items-center gap-3">
              <p className="num whitespace-nowrap text-4xl font-medium">
                {scoreLabel(confidence)}
                <span className="text-lg text-[#91a09f]"> / 100</span>
              </p>
              <svg viewBox="0 0 36 36" className="h-10 w-10">
                <circle cx="18" cy="18" r="14" fill="none" stroke="#273238" strokeWidth="3" />
                <circle
                  cx="18"
                  cy="18"
                  r="14"
                  fill="none"
                  stroke="#8be4b4"
                  strokeWidth="3"
                  strokeDasharray={`${(ring / 100) * 88} 88`}
                  strokeLinecap="round"
                  transform="rotate(-90 18 18)"
                />
              </svg>
            </div>
            <p className="mt-1 text-[11px] leading-4 text-[#91a09f]">
              Weighted sum of five evidence checks. Not a probability of success.
            </p>
            {top ? (
              <a href="#confidence" className="mt-2 inline-block text-[11px] text-[#8be4b4]">
                See the calculation ↓
              </a>
            ) : null}
          </div>
        </div>
      </section>

      {data.latestRun?.status === "failed" ? (
        <p className="panel border-[#f3bd69] p-4 text-sm text-[#f3bd69]">
          Last ingestion failed: {data.latestRun.error}. Nothing below is filled with placeholder market data.
        </p>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Active discoveries", data.discoveries.length, Activity],
          ["New in 24h", data.newCount, Calendar],
          ["Emerging", data.stages.emergence, Star],
          ["Eligible in latest run", coverage.eligibleAssets ?? data.latestRun?.assets_seen ?? 0, Sparkles],
        ].map(([label, value, Icon]) => {
          const Glyph = Icon as typeof Activity;
          return (
            <article key={String(label)} className="panel flex items-center justify-between p-4">
              <div>
                <p className="flex items-center gap-2 text-xs text-[#91a09f]">
                  <Glyph size={14} /> {String(label)}
                </p>
                <b className="num mt-2 block text-3xl font-medium">{String(value)}</b>
              </div>
            </article>
          );
        })}
      </section>

      {top ? (
        <MarketPanel
          members={top.assets}
          candles={top.memberCandles}
          liquidity={top.liquidityTrend}
          benchmark={coverage.benchmarkReturn24h ?? null}
        />
      ) : (
        <section className="panel p-5">
          <h2 className="mb-2 text-sm font-medium">Market evidence</h2>
          <p className="mb-2 text-[11px] text-[#91a09f]">No cluster yet. Volume acceleration across the stored universe:</p>
          <ActivityChart data={data.activity} />
        </section>
      )}

      <section className="grid gap-3 xl:grid-cols-[1.15fr_0.85fr]">
        <article className="panel relative overflow-hidden p-5">
          <div className="mb-3 flex items-center justify-between">
            <p className="flex items-center gap-2 text-sm text-[#91a09f]">
              <Star size={14} color="#b9a2ff" /> Top discovery
            </p>
            <Link href="/discoveries" className="text-sm text-[#8be4b4]">
              View all →
            </Link>
          </div>
          {top ? (
            <Link href={`/discoveries/${top.id}`} className="grid gap-4 sm:grid-cols-[92px_1fr]">
              <span className="grid h-[92px] w-[92px] place-items-center rounded-2xl border border-[#5b4d86] bg-[#1a1430] shadow-[0_0_28px_rgba(185,162,255,0.25)]">
                <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden>
                  <rect x="10" y="12" width="28" height="22" rx="8" fill="none" stroke="#b9a2ff" strokeWidth="1.6" />
                  <circle cx="19" cy="22" r="2" fill="#8be4b4" />
                  <circle cx="29" cy="22" r="2" fill="#8be4b4" />
                  <path d="M18 28h12" stroke="#b9a2ff" strokeWidth="1.4" />
                  <path d="M24 12V8M16 14l-3-3M32 14l3-3" stroke="#b9a2ff" strokeWidth="1.4" />
                </svg>
              </span>
              <div>
                <span className="pill mint">{stageLabel(top.lifecycle_stage)}</span>
                <h2 className="mt-2 text-2xl font-medium">{top.title}</h2>
                <p className="mt-1 text-sm leading-6 text-[#91a09f]">{top.description}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <span className="pill">{top.classification_status ?? "unclassified"}</span>
                  {(evidence.sharedMetadata ?? []).slice(0, 3).map((item) => (
                    <span key={item} className="pill violet">
                      {item}
                    </span>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap gap-4 text-xs text-[#91a09f]">
                  <span>First detected {formatAgo(top.first_observed_at)}</span>
                  <span className="num">{top.assets.length} assets</span>
                  <span className="num text-[#8be4b4]">{scoreLabel(top.confidence_score)}/100 confidence</span>
                </div>
              </div>
            </Link>
          ) : (
            <p className="text-sm text-[#91a09f]">No stored discovery yet.</p>
          )}
        </article>

        <article className="panel p-5">
          <h2 className="text-sm font-medium">Narrative lifecycle</h2>
          <div className="stage-rail">
            {stages.map((stage) => {
              const on = top?.lifecycle_stage === stage;
              return (
                <div key={stage} className="flex flex-1 flex-col items-center gap-2">
                  <i className={`stage-dot ${on ? "on" : ""}`} />
                  <span className={on ? "on" : ""}>{stageLabel(stage)}</span>
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-sm text-[#8be4b4]">Currently: {top ? stageLabel(top.lifecycle_stage) : "no cluster"}</p>
          <p className="mt-1 text-xs leading-5 text-[#91a09f]">
            {evidence.lifecycleReason ?? "A stage changes only when a later ingestion still supports it. One snapshot cannot jump from Birth to Expansion."}
          </p>
        </article>
      </section>

      <section className="panel overflow-x-auto">
        <div className="flex items-center justify-between px-5 pt-4">
          <h2 className="text-sm font-medium">Cluster members</h2>
          <p className="text-[11px] text-[#91a09f]">Latest stored CoinGecko pool snapshot</p>
        </div>
        {top && top.assets.length > 0 ? (
          <table>
            <thead>
              <tr>
                <th>Asset</th>
                <th>Price</th>
                <th>24h</th>
                <th>Liquidity</th>
                <th>Why it is here</th>
              </tr>
            </thead>
            <tbody>
              {top.assets.map((asset) => (
                <tr key={asset.asset_id}>
                  <td>
                    <strong>{asset.symbol}</strong>
                    <div className="text-xs text-[#91a09f]">{asset.name}</div>
                  </td>
                  <td className="num">{formatUsd(asset.price_usd)}</td>
                  <td className={`num ${(asset.return_24h ?? 0) < 0 ? "text-[#f17d7d]" : "text-[#8be4b4]"}`}>
                    {formatPct(asset.return_24h)}
                    {returnWindowNote(asset.pool_created_at, asset.observed_at) ? (
                      <div className="text-[10px] font-normal text-[#f3bd69]">{returnWindowNote(asset.pool_created_at, asset.observed_at)}</div>
                    ) : null}
                  </td>
                  <td className="num">{formatUsd(asset.liquidity_usd)}</td>
                  <td className="max-w-sm text-xs text-[#91a09f]">{asset.membership_reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="px-5 py-4 text-sm text-[#91a09f]">No cluster members are stored yet.</p>
        )}
        {warnings.length > 0 ? (
          <div className="mx-5 mb-4 mt-1 rounded-xl border border-[#5a4526] bg-[#1d170e] p-3 text-xs leading-5 text-[#f3bd69]">
            <p className="font-medium">Return window and outlier checks</p>
            <ul className="mt-1 list-disc pl-5">
              {warnings.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {top && top.assets.length > 0 ? <ReturnCheckPanel assets={top.assets} candles={top.memberCandles} /> : null}

      {top ? (
        <ConfidenceBreakdown
          source={{
            confidence: top.confidence_score,
            inputs: evidence.confidenceInputs ?? null,
            dataQuality: top.data_quality_score,
            breadth: top.breadth_score,
            persistence: top.persistence_score,
            meanCosine: evidence.meanCosine ?? null,
          }}
        />
      ) : null}

      <DiscoveryFunnel
        coverage={coverage}
        leadMembers={top?.assets.length ?? 0}
        leadTitle={top?.title ?? null}
        storedAssets={data.assetCount}
      />

      {top && top.assets.length > 0 ? (
        <RelationshipMap
          members={top.assets}
          edges={evidence.edges ?? []}
          minCosine={evidence.minCosine ?? 0.62}
          methodologyVersion={evidence.methodologyVersion ?? top.methodology_version}
        />
      ) : null}

      <section className="panel flex flex-wrap items-end justify-between gap-3 p-5">
        <div>
          <p className="kicker">Track</p>
          <h2 className="mt-2 text-sm font-medium">Narrative rotation</h2>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-[#91a09f]">
            Compare stored volume and liquidity across narratives. Week-over-week and 7-day retention appear only when the snapshot history actually covers them.
          </p>
        </div>
        <Link href="/rotation" className="text-sm text-[#8be4b4]">Open rotation</Link>
      </section>

      {fullReport && brief ? (
        <section className="panel p-5 sm:p-6">
          <ResearchDocument brief={brief} compact windowNotes={windowNotes(top?.assets ?? [])} />
          <Link className="btn solid mt-5 inline-flex" href={`/research/${fullReport.id}`}>
            Open the full research report →
          </Link>
        </section>
      ) : (
        <article className="panel p-5">
          <h2 className="text-sm font-medium">Research brief</h2>
          <p className="mt-3 text-sm leading-6 text-[#91a09f]">
            The quantitative scores stand on their own. A brief is written after a cluster is stored. It restates the evidence and cannot change the scores.
          </p>
          {top ? (
            <Link className="btn mt-4 inline-flex" href={`/discoveries/${top.id}`}>
              Open discovery
            </Link>
          ) : null}
        </article>
      )}

      {fullReport ? (
        <ReceiptPublisher
          reportId={fullReport.id}
          sha256={fullReport.content_hash}
          network={solanaConfig().network}
          preparedAt={fullReport.generated_at}
          receipt={(fullReport.receipt as StoredReceipt | null) ?? null}
          fingerprintMatches={
            fullReport.full_report.canonical
              ? verifyCanonical(fullReport.full_report.canonical, fullReport.content_hash, null).hashMatchesStored
              : null
          }
        />
      ) : (
        <section className="panel p-5">
          <p className="kicker">Genesis Research Receipts</p>
          <p className="mt-2 text-sm text-[#91a09f]">A receipt can be signed after a research brief is stored.</p>
        </section>
      )}

      <section className="grid gap-3 lg:grid-cols-[1fr_1fr]">
        <article className="panel p-5">
          <h2 className="text-sm font-medium">Unusual assets outside a cluster</h2>
          <ul className="mt-3 divide-y divide-[#273238]">
            {data.anomalies.length === 0 ? (
              <li className="py-3 text-sm text-[#91a09f]">No anomaly flags outside the active clusters.</li>
            ) : (
              data.anomalies.slice(0, 5).map((item) => (
                <li key={item.symbol} className="flex justify-between gap-3 py-2 text-sm">
                  <span>
                    <strong className="font-medium">{item.symbol}</strong>
                    <span className="ml-2 text-[#91a09f]">{item.reasons.join(" · ")}</span>
                  </span>
                  <span className="num text-[#91a09f]">{formatPct(item.return24h)}</span>
                </li>
              ))
            )}
          </ul>
        </article>
        <article className="panel p-5">
          <h2 className="text-sm font-medium">Data coverage</h2>
          <p className="mt-2 text-xs text-[#91a09f]">
            {`Solana · ${coverage.eligibleAssets ?? data.latestRun?.assets_seen ?? 0} eligible assets in the latest run (${data.assetCount} stored overall) · last ingestion ${formatTime(data.latestRun?.finished_at)} · method ${data.methodologyVersion}`}
          </p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-[#91a09f]">
            {(coverage.limitations ?? ["No ingestion coverage has been recorded yet."]).map((item) => (
              <li key={item}>{item}</li>
            ))}
            {coverage.historicalNote ? <li>{coverage.historicalNote}</li> : null}
          </ul>
          <p className="mt-3 text-xs text-[#91a09f]">
            Market data by{" "}
            <a className="text-[#8be4b4]" href="https://www.coingecko.com/" target="_blank" rel="noreferrer">
              CoinGecko
            </a>
            . Research software, not a trading recommendation.
          </p>
          <div className="mt-3">
            <RefreshButton />
          </div>
        </article>
      </section>
    </div>
  );
}

function derivedWarnings(
  assets: Array<{ symbol: string; return_24h: number | null; pool_created_at: string | null; observed_at: string | null }>,
): string[] {
  return assets.flatMap((asset) => {
    const out: string[] = [];
    const note = returnWindowNote(asset.pool_created_at, asset.observed_at);
    if (note && asset.return_24h !== null) {
      out.push(`${asset.symbol}'s 24h change is measured ${note.replace(" · ", ", ")}, not across a full day.`);
    }
    if (asset.return_24h !== null && Math.abs(asset.return_24h) >= 10) {
      out.push(
        `${asset.symbol}'s 24h change is ${(asset.return_24h * 100).toFixed(0)}%. Robust z-scores are clipped at ±3, so this outlier cannot outweigh the other features.`,
      );
    }
    return out;
  });
}

async function runPipelineSafe() {
  const { runPipeline } = await import("@/lib/pipeline/run");
  await runPipeline(false);
}
