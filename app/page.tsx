import Link from "next/link";
import { Activity, Calendar, Sparkles, Star, Wallet } from "lucide-react";
import { RefreshButton } from "@/components/refresh-button";
import { ActivityChart, CloseChart } from "@/components/charts";
import { getDiscovery, getOverview, type DiscoveryCard } from "@/lib/db/read";
import { formatAgo, formatPct, formatTime, formatUsd, stageLabel } from "@/lib/format";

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
  const initial = getOverview();
  if (initial.assetCount === 0 && initial.latestRun?.status !== "failed") {
    await runPipelineSafe();
  }
  const data = getOverview();
  const coverage = data.coverage as {
    limitations?: string[];
    historicalNote?: string;
    benchmarkReturn24h?: number | null;
  };
  const topCard = pickTop(data.discoveries);
  const top = topCard ? getDiscovery(topCard.id) : null;
  const report = top?.reports[0] as { id: string; model: string; summary: string } | undefined;
  const evidence = (top?.evidence ?? {}) as {
    lifecycleReason?: string;
    sharedMetadata?: string[];
    contradictory?: string[];
    meanCosine?: number;
  };
  const lead = top?.assets[0];
  const base = top?.candles.find((candle) => candle.close)?.close ?? null;
  const line = base
    ? top!.candles
        .filter((candle) => candle.close)
        .map((candle) => ({
          label: new Date(candle.candle_at).toLocaleTimeString("en-US", { hour: "numeric", timeZone: "UTC" }),
          change: Number((((candle.close! - base) / base) * 100).toFixed(2)),
        }))
    : [];
  const lastChange = line.at(-1)?.change ?? null;
  const stageWord =
    top?.lifecycle_stage === "emergence"
      ? "emerging"
      : top?.lifecycle_stage === "birth"
        ? "forming"
        : top?.lifecycle_stage === "expansion"
          ? "expanding"
          : top?.lifecycle_stage === "saturation"
            ? "maturing"
            : top?.lifecycle_stage === "decay"
              ? "fading"
              : "waiting";
  const confidence = top?.confidence_score ?? null;
  const ring = confidence === null ? 0 : Math.max(0, Math.min(100, confidence));
  const nodes = (top?.assets ?? []).slice(0, 8).map((asset, index, list) => {
    const angle = (Math.PI * 2 * index) / Math.max(list.length, 1) - Math.PI / 2;
    return {
      ...asset,
      x: 150 + Math.cos(angle) * 98,
      y: 118 + Math.sin(angle) * 78,
    };
  });

  return (
    <div className="space-y-4">
      <section className="hero">
        <div className="planet" />
        <div className="coin" aria-hidden>
          <svg width="42" height="42" viewBox="0 0 42 42">
            <path d="M10 14h22M8 21h22M12 28h22" stroke="#8be4b4" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        </div>
          <div className="relative z-10 grid gap-6 lg:grid-cols-[1fr_240px]">
          <div className="max-w-xl">
            <p className="mb-3 text-xs uppercase tracking-[0.16em] text-[#8be4b4]">Discover the cluster. Read the evidence. Verify it on Solana.</p>
            <h1 className="text-3xl font-medium tracking-tight sm:text-4xl">
              A cluster is <span className="text-[#8be4b4]">{stageWord}</span>.
            </h1>
            <p className="mt-3 max-w-lg text-sm leading-6 text-[#c5d0ce]">
              {top?.description ?? "No cluster has passed the similarity, breadth, and concentration rules yet."}
            </p>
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
            <p className="text-xs text-[#91a09f]">Confidence score</p>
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
            <p className="mt-1 text-[11px] leading-4 text-[#91a09f]">Evidence indicator for the lead cluster. Not a probability.</p>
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
          ["Assets monitored", data.assetCount, Sparkles],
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
                  <td className={`num ${(asset.return_24h ?? 0) < 0 ? "text-[#f17d7d]" : "text-[#8be4b4]"}`}>{formatPct(asset.return_24h)}</td>
                  <td className="num">{formatUsd(asset.liquidity_usd)}</td>
                  <td className="max-w-sm text-xs text-[#91a09f]">{asset.membership_reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="px-5 py-4 text-sm text-[#91a09f]">No cluster members are stored yet.</p>
        )}
      </section>

      <section className="grid gap-3 xl:grid-cols-[1.05fr_0.9fr_0.85fr]">
        <article className="panel p-5">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-medium">Market evidence</h2>
            {lastChange !== null ? <span className="num text-sm text-[#8be4b4]">{lastChange > 0 ? "+" : ""}{lastChange.toFixed(1)}%</span> : null}
          </div>
          <p className="mb-2 text-[11px] leading-4 text-[#91a09f]">
            {lead
              ? `${lead.symbol} hourly close versus its first stored bar. This is not Solana's price. Universe median 24h return ${formatPct(coverage.benchmarkReturn24h)}.`
              : "No hourly candles stored for the lead asset."}
          </p>
          {line.length > 1 ? (
            <CloseChart data={line} />
          ) : (
            <ActivityChart data={data.activity} />
          )}
        </article>

        <article className="panel p-5">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-medium">Asset relationship map</h2>
            {top ? (
              <Link href={`/discoveries/${top.id}`} className="text-xs text-[#8be4b4]">
                View details →
              </Link>
            ) : null}
          </div>
          {nodes.length === 0 ? (
            <p className="text-sm text-[#91a09f]">No cluster members to map.</p>
          ) : (
            <svg viewBox="0 0 300 230" className="h-56 w-full">
              {nodes.map((node) => (
                <line key={node.asset_id} x1="150" y1="118" x2={node.x} y2={node.y} stroke="#3d4c52" />
              ))}
              <circle cx="150" cy="118" r="26" fill="#10241c" stroke="#8be4b4" />
              <text x="150" y="122" textAnchor="middle" fill="#8be4b4" fontSize="11">
                {(top?.title ?? "Cluster").slice(0, 8)}
              </text>
              {nodes.map((node) => (
                <g key={`${node.asset_id}-n`}>
                  <circle cx={node.x} cy={node.y} r="16" fill="#151c28" stroke="#b9a2ff" />
                  <text x={node.x} y={node.y + 4} textAnchor="middle" fill="#f0f5f3" fontSize="8">
                    {node.symbol.slice(0, 6)}
                  </text>
                </g>
              ))}
            </svg>
          )}
          <p className="text-[11px] text-[#91a09f]">Lines are stored cluster membership, drawn from the latest feature run.</p>
        </article>

        <article className="panel p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium">Research insight</h2>
            <span className="pill violet">{report ? report.model : "No AI report"}</span>
          </div>
          <p className="mt-3 text-sm leading-6 text-[#d5dedc]">
            {report?.summary ??
              "The quantitative scores stand on their own. Generate an interpretation when you want a written reading of this evidence. It cannot change the scores."}
          </p>
          <ul className="mt-3 space-y-1 text-sm text-[#8be4b4]">
            <li>{top ? `${top.assets.length} member assets` : "No members"}</li>
            <li>Confidence {scoreLabel(top?.confidence_score)} · novelty {scoreLabel(top?.novelty_score)}</li>
            <li>Momentum {scoreLabel(top?.momentum_score)} · breadth {scoreLabel(top?.breadth_score)}</li>
          </ul>
          {(evidence.contradictory ?? []).slice(0, 2).map((item) => (
            <p key={item} className="mt-2 text-xs text-[#f3bd69]">
              {item}
            </p>
          ))}
          {report ? (
            <Link className="btn solid mt-4 inline-flex" href={`/research/${report.id}`}>
              View full research report →
            </Link>
          ) : top ? (
            <Link className="btn mt-4 inline-flex" href={`/discoveries/${top.id}`}>
              Open discovery to generate
            </Link>
          ) : null}
        </article>
      </section>

      <section className="panel flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-[#12382c] text-[#8be4b4]">
            <Wallet size={16} />
          </span>
          <div>
            <p className="text-sm">Verify this research on Solana</p>
            <p className="text-xs text-[#91a09f]">A wallet-signed memo of the report fingerprint. The app never asks for a seed phrase.</p>
          </div>
        </div>
        {report ? (
          <Link className="text-sm text-[#8be4b4]" href={`/research/${report.id}`}>
            Open receipt
          </Link>
        ) : (
          <p className="text-xs text-[#91a09f]">Use Connect Wallet in the top bar, then sign the report.</p>
        )}
      </section>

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
            Solana · {data.assetCount} assets · {data.poolCount} pools · last ingestion {formatTime(data.latestRun?.finished_at)} · method {data.methodologyVersion}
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

async function runPipelineSafe() {
  const { runPipeline } = await import("@/lib/pipeline/run");
  await runPipeline(false);
}
