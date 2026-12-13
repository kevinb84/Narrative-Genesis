"use client";

import { useMemo, useState } from "react";
import { formatPct, formatUsd, returnWindowNote } from "@/lib/format";

const FEATURES = [
  "1h return",
  "6h return",
  "24h return",
  "7d return",
  "Volume acceleration",
  "Liquidity change",
  "24h volatility",
  "Relative strength",
] as const;

const COLORS = ["#8be4b4", "#b9a2ff", "#f3bd69", "#7ec8ff", "#f17d7d", "#e7f08a", "#ff9ecd", "#91a09f"];

export type RelationshipMember = {
  asset_id: string;
  symbol: string;
  name: string;
  membership_reason: string | null;
  return_24h: number | null;
  volume_acceleration: number | null;
  liquidity_usd: number | null;
  vector: Array<number | null>;
  pool_created_at?: string | null;
  observed_at?: string | null;
};

export type RelationshipEdge = {
  left: string;
  right: string;
  cosine: number;
  overlap?: number;
};

type Term = { index: number; left: number; right: number; share: number };

function edgeKey(edge: RelationshipEdge) {
  return `${edge.left}:${edge.right}`;
}

function pairTerms(left: Array<number | null>, right: Array<number | null>): { cosine: number | null; overlap: number; terms: Term[] } {
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  let overlap = 0;
  const raw: Array<{ index: number; left: number; right: number; product: number }> = [];
  for (let index = 0; index < FEATURES.length; index += 1) {
    const a = left[index];
    const b = right[index];
    if (a === null || b === null || !Number.isFinite(a) || !Number.isFinite(b)) continue;
    dot += a * b;
    leftNorm += a * a;
    rightNorm += b * b;
    overlap += 1;
    raw.push({ index, left: a, right: b, product: a * b });
  }
  if (overlap < 4 || leftNorm === 0 || rightNorm === 0) return { cosine: null, overlap, terms: [] };
  const denom = Math.sqrt(leftNorm) * Math.sqrt(rightNorm);
  return {
    cosine: dot / denom,
    overlap,
    terms: raw
      .map((term) => ({ index: term.index, left: term.left, right: term.right, share: term.product / denom }))
      .sort((a, b) => Math.abs(b.share) - Math.abs(a.share)),
  };
}

function z(value: number) {
  return `${value > 0 ? "+" : ""}${value.toFixed(2)}`;
}

export function RelationshipMap({
  members,
  edges,
  minCosine = 0.62,
  framed = true,
  heading = true,
}: {
  members: RelationshipMember[];
  edges: RelationshipEdge[];
  minCosine?: number;
  framed?: boolean;
  heading?: boolean;
}) {
  const layout = useMemo(() => {
    return members.map((member, index) => {
      const angle = (Math.PI * 2 * index) / Math.max(members.length, 1) - Math.PI / 2;
      const radius = members.length < 4 ? 92 : 148;
      return {
        ...member,
        x: 320 + Math.cos(angle) * radius,
        y: 188 + Math.sin(angle) * radius * 0.78,
        color: COLORS[index % COLORS.length],
      };
    });
  }, [members]);
  const byId = useMemo(() => new Map(layout.map((node) => [node.asset_id, node])), [layout]);
  const strongestId = useMemo(() => {
    let best = members[0]?.asset_id ?? "";
    let bestCosine = -1;
    for (const edge of edges) {
      if (edge.cosine > bestCosine) {
        bestCosine = edge.cosine;
        best = edge.left;
      }
    }
    return best;
  }, [edges, members]);

  const [selectedId, setSelectedId] = useState(strongestId);
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  const activeId = byId.has(selectedId) ? selectedId : strongestId;
  const active = byId.get(activeId);

  const connections = useMemo(() => {
    return edges
      .filter((edge) => edge.left === activeId || edge.right === activeId)
      .map((edge) => {
        const otherId = edge.left === activeId ? edge.right : edge.left;
        const other = byId.get(otherId);
        const mine = byId.get(activeId);
        const stats = mine && other ? pairTerms(mine.vector, other.vector) : null;
        return { edge, other, stats };
      })
      .sort((a, b) => b.edge.cosine - a.edge.cosine);
  }, [edges, activeId, byId]);

  const activeEdgeKey = connections.some((item) => edgeKey(item.edge) === selectedEdge) ? selectedEdge : edgeKey(connections[0]?.edge ?? { left: "", right: "", cosine: 0 });
  const focus = connections.find((item) => edgeKey(item.edge) === activeEdgeKey) ?? null;
  const reasons = (active?.membership_reason ?? "")
    .split(";")
    .map((item) => item.trim())
    .filter(Boolean);

  const body = (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(260px,0.8fr)]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            {heading ? <h2 className="text-sm font-medium">Asset relationship map</h2> : null}
            <p className={`${heading ? "mt-1" : ""} max-w-xl text-[11px] leading-4 text-[#91a09f]`}>
              {`Click a token. A curve is a pair whose cosine of clipped robust-z features cleared ${minCosine.toFixed(2)}. This is not a holder graph or a trade.`}
            </p>
          </div>
          <p className="text-[11px] text-[#91a09f]">{`${edges.length} stored pair${edges.length === 1 ? "" : "s"}`}</p>
        </div>
        {layout.length === 0 ? (
          <p className="mt-6 text-sm text-[#91a09f]">No cluster members to map.</p>
        ) : (
          <svg viewBox="0 0 640 390" className="mt-2 h-[340px] w-full" role="img" aria-label="Cluster relationship map">
            <defs>
              <pattern id="rel-dots" width="18" height="18" patternUnits="userSpaceOnUse">
                <circle cx="1" cy="1" r="0.8" fill="#243036" />
              </pattern>
            </defs>
            <rect width="640" height="390" fill="url(#rel-dots)" rx="16" />
            {edges.map((edge) => {
              const left = byId.get(edge.left);
              const right = byId.get(edge.right);
              if (!left || !right) return null;
              const on = edge.left === activeId || edge.right === activeId;
              const chosen = edgeKey(edge) === activeEdgeKey;
              const mx = (left.x + right.x) / 2;
              const my = (left.y + right.y) / 2 - 28;
              const open = () => {
                setSelectedId((current) => (current === edge.left || current === edge.right ? current : edge.left));
                setSelectedEdge(edgeKey(edge));
              };
              return (
                <g key={edgeKey(edge)} className="cursor-pointer" onClick={open}>
                  <path d={`M ${left.x} ${left.y} Q ${mx} ${my} ${right.x} ${right.y}`} fill="none" stroke="transparent" strokeWidth="16" />
                  <path
                    d={`M ${left.x} ${left.y} Q ${mx} ${my} ${right.x} ${right.y}`}
                    fill="none"
                    stroke={chosen ? "#f0f5f3" : on ? left.color : "#3d4c52"}
                    strokeOpacity={on ? 0.95 : 0.45}
                    strokeWidth={chosen ? 3.2 : 1 + edge.cosine * 2}
                  >
                    <title>{`${left.symbol}–${right.symbol} cosine ${edge.cosine.toFixed(2)}`}</title>
                  </path>
                </g>
              );
            })}
            {layout.map((node) => {
              const on = node.asset_id === activeId;
              return (
                <g
                  key={node.asset_id}
                  className="cursor-pointer"
                  onClick={() => {
                    setSelectedId(node.asset_id);
                    setSelectedEdge(null);
                  }}
                  role="button"
                  tabIndex={0}
                  aria-pressed={on}
                  aria-label={`${node.symbol}, ${node.name}`}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setSelectedId(node.asset_id);
                      setSelectedEdge(null);
                    }
                  }}
                >
                  <circle cx={node.x} cy={node.y} r={on ? 30 : 24} fill="#0c1216" stroke={node.color} strokeWidth={on ? 3 : 1.6} />
                  <text x={node.x} y={node.y + 4} textAnchor="middle" fill="#f0f5f3" fontSize="11" style={{ pointerEvents: "none" }}>
                    {node.symbol.slice(0, 8)}
                  </text>
                </g>
              );
            })}
          </svg>
        )}
      </div>

      <aside className="rounded-2xl border border-[#273238] bg-[#0d1316] p-4">
        {!active ? (
          <p className="text-sm text-[#91a09f]">Select a token.</p>
        ) : (
          <>
            <p className="text-xs uppercase tracking-[0.14em]" style={{ color: active.color }}>
              {active.symbol}
            </p>
            <h3 className="mt-1 text-lg font-medium">{active.name}</h3>
            <p className="mt-2 text-[11px] text-[#91a09f]">
              24h {formatPct(active.return_24h)} · liquidity {formatUsd(active.liquidity_usd)} · volume accel{" "}
              {active.volume_acceleration === null ? "—" : `${active.volume_acceleration.toFixed(2)}×`}
            </p>
            {returnWindowNote(active.pool_created_at, active.observed_at) ? (
              <p className="mt-1 text-[11px] text-[#f3bd69]">{`24h figure ${returnWindowNote(active.pool_created_at, active.observed_at)}`}</p>
            ) : null}

            <h4 className="mt-4 text-xs font-medium text-[#f0f5f3]">Why it belongs</h4>
            {reasons.length === 0 ? (
              <p className="mt-1 text-xs leading-5 text-[#91a09f]">Included by feature similarity to anomalous members. No separate anomaly note was stored.</p>
            ) : (
              <ul className="mt-1 space-y-1 text-xs leading-5 text-[#c5d0ce]">
                {reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            )}

            <h4 className="mt-4 text-xs font-medium text-[#f0f5f3]">Strongest connections</h4>
            {connections.length === 0 ? (
              <p className="mt-1 text-xs leading-5 text-[#91a09f]">
                No direct pair with {active.symbol} cleared {minCosine.toFixed(2)}. It stays in the cluster through other members.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {connections.map((item) => {
                  const on = edgeKey(item.edge) === activeEdgeKey;
                  return (
                    <li key={edgeKey(item.edge)}>
                      <button
                        type="button"
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs ${on ? "border-[#8be4b4] bg-[#10241c]" : "border-[#273238]"}`}
                        onClick={() => setSelectedEdge(edgeKey(item.edge))}
                      >
                        <span>
                          {active.symbol} · {item.other?.symbol ?? "member"}
                          <span className="mt-0.5 block text-[11px] text-[#91a09f]">
                            {item.edge.overlap ?? item.stats?.overlap ?? "—"} shared features
                          </span>
                        </span>
                        <span className="num text-sm text-[#8be4b4]">{item.edge.cosine.toFixed(2)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            <h4 className="mt-4 text-xs font-medium text-[#f0f5f3]">Measurements behind {focus?.other ? `${active.symbol}–${focus.other.symbol}` : "the link"}</h4>
            {!focus ? null : focus.stats && focus.stats.terms.length > 0 ? (
              <>
                <p className="mt-1 text-[11px] leading-4 text-[#91a09f]">
                  Clipped robust z versus this ingestion&apos;s eligible universe. Contribution is that feature&apos;s share of the cosine. The same sign on both sides supports the link.
                </p>
                <table className="compact-table mt-2">
                  <thead>
                    <tr>
                      <th>Feature</th>
                      <th>{active.symbol}</th>
                      <th>{focus.other?.symbol}</th>
                      <th>Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {focus.stats.terms.map((term) => (
                      <tr key={term.index}>
                        <td className="text-xs">{FEATURES[term.index]}</td>
                        <td className={`num text-xs ${term.left < 0 ? "text-[#f17d7d]" : "text-[#8be4b4]"}`}>{z(term.left)}</td>
                        <td className={`num text-xs ${term.right < 0 ? "text-[#f17d7d]" : "text-[#8be4b4]"}`}>{z(term.right)}</td>
                        <td className={`num text-xs ${term.share < 0 ? "text-[#f17d7d]" : "text-[#f0f5f3]"}`}>{z(term.share)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            ) : (
              <p className="mt-1 text-xs leading-5 text-[#91a09f]">
                The engine stored cosine {focus.edge.cosine.toFixed(2)}
                {focus.edge.overlap ? ` across ${focus.edge.overlap} shared features` : ""}. The feature vectors needed to split that score are not on this snapshot.
              </p>
            )}
          </>
        )}
      </aside>
    </div>
  );

  if (!framed) return body;
  return <section className="panel p-5">{body}</section>;
}
