import Link from "next/link";
import { notFound } from "next/navigation";
import { ActivityChart, ReturnChart } from "@/components/charts";
import { GenerateReportButton } from "@/components/generate-report";
import { getDiscovery } from "@/lib/db/read";
import { formatPct, formatTime, formatUsd, stageLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function DiscoveryDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const discovery = getDiscovery(id);
  if (!discovery) notFound();
  const evidence = discovery.evidence as {
    edges?: Array<{ left: string; right: string; leftSymbol?: string; rightSymbol?: string; cosine: number }>;
    scores?: Record<string, string>;
    lifecycleReason?: string;
    sharedMetadata?: string[];
    contradictory?: string[];
    relationship?: string;
    benchmark?: string;
    meanCosine?: number;
  };
  const edges = evidence.edges ?? [];
  const palette = ["#8be4b4", "#b9a2ff", "#f3bd69", "#7ec8ff", "#f17d7d", "#e7f08a", "#ff9ecd"];
  const nodes = discovery.assets.map((asset, index) => {
    const angle = (Math.PI * 2 * index) / Math.max(discovery.assets.length, 1) - Math.PI / 2;
    const radius = discovery.assets.length < 4 ? 90 : 150;
    return {
      ...asset,
      x: 470 + Math.cos(angle) * radius,
      y: 210 + Math.sin(angle) * (radius * 0.72),
      color: palette[index % palette.length],
    };
  });
  const byId = new Map(nodes.map((node) => [node.asset_id, node]));

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="kicker">Discovery · {discovery.classification_status ?? "unclassified"}</p>
          <h1 className="mt-2 text-3xl font-medium">{discovery.title}</h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-[#91a09f]">{discovery.description}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="pill mint">{stageLabel(discovery.lifecycle_stage)}</span>
            <span className="pill">First {formatTime(discovery.first_observed_at)}</span>
            <span className="pill">Updated {formatTime(discovery.detection_timestamp)}</span>
          </div>
        </div>
        {discovery.narrative_id ? (
          <Link className="btn" href={`/narratives/${discovery.narrative_id}`}>
            Open narrative
          </Link>
        ) : null}
      </header>

      <section className="grid items-start gap-3 md:grid-cols-[minmax(0,1.7fr)_280px]">
      <section className="panel overflow-hidden bg-[#05080b] p-0">
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
          <div>
            <h2 className="text-lg">Why these assets were clustered</h2>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-[#91a09f]">
              {evidence.relationship}. A curve is cosine similarity of normalized market features
              {evidence.meanCosine ? ` (mean ${evidence.meanCosine.toFixed(2)})` : ""}. It is not a shared product, a holder overlap, or a trade.
              Benchmark: {evidence.benchmark}.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {nodes.map((node) => (
              <span key={node.asset_id} className="pill">
                <i className="inline-block h-2 w-2 rounded-full" style={{ background: node.color }} />
                {node.symbol}
              </span>
            ))}
          </div>
        </div>
        <svg viewBox="0 0 940 420" className="h-[300px] w-full">
          {edges.map((edge) => {
            const left = byId.get(edge.left);
            const right = byId.get(edge.right);
            if (!left || !right) return null;
            const mx = (left.x + right.x) / 2;
            const my = (left.y + right.y) / 2 - 36;
            return (
              <path
                key={`${edge.left}-${edge.right}`}
                d={`M ${left.x} ${left.y} Q ${mx} ${my} ${right.x} ${right.y}`}
                fill="none"
                stroke={left.color}
                strokeOpacity={Math.max(0.28, edge.cosine)}
                strokeWidth={1.2 + edge.cosine}
              />
            );
          })}
          {nodes.map((node) => (
            <g key={node.asset_id}>
              <circle cx={node.x} cy={node.y} r="22" fill="#0c1216" stroke={node.color} strokeWidth="2" />
              <text x={node.x} y={node.y + 4} textAnchor="middle" fill="#f0f5f3" fontSize="10">
                {node.symbol.slice(0, 7)}
              </text>
            </g>
          ))}
        </svg>
        <div className="grid gap-2 border-t border-[#273238] p-3 sm:grid-cols-2 lg:grid-cols-4">
          {nodes.map((node) => (
            <div key={`${node.asset_id}-card`} className="rounded-xl border border-[#273238] px-3 py-2" style={{ borderTopColor: node.color, borderTopWidth: 2 }}>
              <p className="text-sm font-medium">{node.symbol}</p>
              <p className="num text-xs text-[#91a09f]">{formatUsd(node.liquidity_usd)} liquidity · {formatPct(node.return_24h)}</p>
              <p className="mt-1 line-clamp-2 text-[11px] leading-4 text-[#91a09f]">{node.membership_reason}</p>
            </div>
          ))}
        </div>
      </section>
      <aside className="panel space-y-4 p-4">
        <h2 className="text-sm font-medium">Evidence scores</h2>
        {[
          ["Novelty", discovery.novelty_score, "How new the cluster looks versus pool age and stored history."],
          ["Momentum", discovery.momentum_score, "Volume acceleration and market-relative return."],
          ["Breadth", discovery.breadth_score, "How widely activity is spread across members."],
          ["Persistence", discovery.persistence_score, "Whether later runs rediscover the same cluster."],
          ["Confidence", discovery.confidence_score, "Evidence quality. Not a probability of profit."],
        ].map(([label, value, hint]) => (
          <div key={String(label)}>
            <div className="flex items-center justify-between text-sm">
              <span>{label}</span>
              <span className="num">{typeof value === "number" ? Math.round(value) : "—"}</span>
            </div>
            <div className="meter">
              <span style={{ width: `${Math.max(0, Math.min(100, Number(value) || 0))}%` }} />
            </div>
            <p className="mt-1 text-[11px] leading-4 text-[#91a09f]">{hint}</p>
          </div>
        ))}
        <div>
          <h3 className="text-sm text-[#f3bd69]">What argues against a name</h3>
          <ul className="mt-2 space-y-2 text-xs leading-5 text-[#f3bd69]">
            {(evidence.contradictory ?? ["No contradictory notes were stored."]).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </aside>
      </section>

      <section className="panel overflow-x-auto">
        <div className="p-5 pb-0">
          <h2 className="text-lg">Asset membership</h2>
          <p className="mt-1 text-xs text-[#91a09f]">Prices, volume, and liquidity come from the latest stored CoinGecko pool snapshot.</p>
        </div>
        <table>
          <thead>
            <tr>
              <th>Asset</th>
              <th>Price</th>
              <th>24h</th>
              <th>Volume</th>
              <th>Liquidity</th>
              <th>Why it is here</th>
            </tr>
          </thead>
          <tbody>
            {discovery.assets.map((asset) => (
              <tr key={asset.asset_id}>
                <td>
                  <strong>{asset.symbol}</strong>
                  <div className="text-xs text-[#91a09f]">{asset.name}</div>
                  <div className="num text-xs text-[#91a09f]">{asset.token_address.slice(0, 6)}…{asset.token_address.slice(-4)}</div>
                </td>
                <td className="num">{formatUsd(asset.price_usd)}</td>
                <td className={`num ${ (asset.return_24h ?? 0) < 0 ? "text-[#f17d7d]" : "text-[#8be4b4]"}`}>{formatPct(asset.return_24h)}</td>
                <td className="num">{formatUsd(asset.volume_usd)}</td>
                <td className="num">{formatUsd(asset.liquidity_usd)}</td>
                <td className="max-w-xs text-sm text-[#91a09f]">{asset.membership_reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="panel p-5">
          <h2 className="text-lg">24h returns inside the cluster</h2>
          <p className="mb-2 mt-1 text-xs text-[#91a09f]">Window: CoinGecko 24h price change on the latest snapshot.</p>
          <ReturnChart data={discovery.assets.map((asset) => ({ symbol: asset.symbol, return24h: asset.return_24h }))} />
        </div>
        <div className="panel p-5">
        <h2 className="text-lg">Volume acceleration</h2>
        <p className="mb-2 mt-1 text-xs text-[#91a09f]">1-hour volume divided by the 24-hour hourly baseline. Missing baselines are omitted.</p>
        <ActivityChart data={discovery.assets.map((asset) => ({ symbol: asset.symbol, volumeAcceleration: asset.volume_acceleration }))} />
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="panel p-5">
          <h2 className="text-lg">Evidence</h2>
          <p className="mt-2 text-sm text-[#91a09f]">{evidence.lifecycleReason}</p>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm">
            {(evidence.sharedMetadata ?? []).map((item) => (
              <li key={item}>{item}</li>
            ))}
            {discovery.limitations.map((item) => (
              <li key={item} className="text-[#91a09f]">{item}</li>
            ))}
          </ul>
        </div>
        <div className="panel p-5">
          <h2 className="text-lg">Contradictory evidence</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-[#f3bd69]">
            {(evidence.contradictory ?? ["No contradictory notes were stored."]).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className="panel p-5">
        <h2 className="text-lg">Historical analogues</h2>
        {discovery.analogues.length === 0 ? (
          <p className="mt-3 text-sm text-[#91a09f]">
            Insufficient historical coverage for a reliable comparison. Narrative Genesis only compares clusters it has stored itself.
          </p>
        ) : (
          <ul className="mt-3 space-y-3 text-sm">
            {discovery.analogues.map((item) => {
              const row = item as {
                id: string;
                similarity_score: number | null;
                outcome: string;
                observed_duration: string | null;
                limitations: string;
              };
              return (
                <li key={row.id} className="border-b border-[#273238] pb-3">
                  <span className="num">Similarity {row.similarity_score?.toFixed(2) ?? "—"}</span>
                  <span className="ml-3 pill">{row.outcome}</span>
                  <p className="mt-1 text-[#91a09f]">{row.observed_duration}</p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <div className="panel p-5">
          <h2 className="text-lg">Research</h2>
          <p className="mt-2 text-sm text-[#91a09f]">
            The evidence brief is written from stored calculations. The AI interpretation is optional and cannot change scores.
          </p>
          <div className="mt-4">
            <GenerateReportButton discoveryId={discovery.id} />
          </div>
          <ul className="mt-4 space-y-2 text-sm">
            {discovery.reports.map((report) => {
              const item = report as { id: string; model: string; generated_at: string; summary: string };
              return (
                <li key={item.id}>
                  <Link className="text-[#8be4b4]" href={`/research/${item.id}`}>
                    {item.model}
                  </Link>
                  <span className="ml-2 text-[#91a09f]">{formatTime(item.generated_at)}</span>
                  <p className="text-[#91a09f]">{item.summary}</p>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="panel p-5">
          <h2 className="text-lg">Lifecycle</h2>
          <ol className="mt-3 space-y-3 text-sm">
            {discovery.snapshots.map((snapshot) => {
              const item = snapshot as { snapshot_at: string; lifecycle_stage: string; evidence: string | null };
              const reason = item.evidence ? (JSON.parse(item.evidence) as { reason?: string }).reason : "";
              return (
                <li key={item.snapshot_at}>
                  <span className="pill">{stageLabel(item.lifecycle_stage)}</span>
                  <span className="num ml-2 text-[#91a09f]">{formatTime(item.snapshot_at)}</span>
                  <p className="mt-1 text-[#91a09f]">{reason}</p>
                </li>
              );
            })}
          </ol>
        </div>
      </section>
    </div>
  );
}
