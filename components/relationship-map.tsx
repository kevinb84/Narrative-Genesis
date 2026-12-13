"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, Minus, Plus, RotateCcw } from "lucide-react";
import { formatPct, formatUsd, returnWindowNote } from "@/lib/format";
import { GRAPH_SIZE, layoutRelationshipGraph, similarityIntensity, similarityStroke } from "@/lib/market/graph-layout";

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
type Camera = { x: number; y: number; k: number };

const FIT: Camera = { x: 0, y: 0, k: 1 };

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

function zoomAt(camera: Camera, sx: number, sy: number, nextK: number): Camera {
  const k = Math.min(5.5, Math.max(0.45, nextK));
  const worldX = (sx - camera.x) / camera.k;
  const worldY = (sy - camera.y) / camera.k;
  return { k, x: sx - worldX * k, y: sy - worldY * k };
}

function nodeColor(return24h: number | null) {
  if (return24h === null || !Number.isFinite(return24h)) return "#91a09f";
  return return24h >= 0 ? "#8be4b4" : "#f17d7d";
}

export function RelationshipMap({
  members,
  edges,
  minCosine = 0.62,
  methodologyVersion = "1.0.0",
  framed = true,
  heading = true,
}: {
  members: RelationshipMember[];
  edges: RelationshipEdge[];
  minCosine?: number;
  methodologyVersion?: string;
  framed?: boolean;
  heading?: boolean;
}) {
  const memberIds = useMemo(() => members.map((member) => member.asset_id), [members]);
  const storedEdges = useMemo(
    () => edges.filter((edge) => memberIds.includes(edge.left) && memberIds.includes(edge.right) && Number.isFinite(edge.cosine)),
    [edges, memberIds],
  );
  const positions = useMemo(() => layoutRelationshipGraph(memberIds, storedEdges), [memberIds, storedEdges]);
  const layout = useMemo(() => {
    const at = new Map(positions.map((point) => [point.id, point]));
    return members
      .filter((member, index, all) => all.findIndex((item) => item.asset_id === member.asset_id) === index)
      .map((member) => {
        const point = at.get(member.asset_id);
        return point ? { ...member, x: point.x, y: point.y } : null;
      })
      .filter((member): member is RelationshipMember & { x: number; y: number } => member !== null);
  }, [members, positions]);
  const byId = useMemo(() => new Map(layout.map((node) => [node.asset_id, node])), [layout]);
  const maxLiquidity = useMemo(() => {
    const values = layout.map((node) => node.liquidity_usd).filter((value): value is number => typeof value === "number" && value > 0);
    return values.length ? Math.max(...values) : null;
  }, [layout]);
  const strongestId = useMemo(() => {
    let best = members[0]?.asset_id ?? "";
    let bestCosine = -1;
    for (const edge of storedEdges) {
      if (edge.cosine > bestCosine) {
        bestCosine = edge.cosine;
        best = edge.left;
      }
    }
    return best;
  }, [storedEdges, members]);

  const [selectedId, setSelectedId] = useState(strongestId);
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  const [hoveredEdge, setHoveredEdge] = useState<string | null>(null);
  const [camera, setCamera] = useState<Camera>(FIT);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const frameRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ x: number; y: number; camera: Camera } | null>(null);

  const activeId = byId.has(selectedId) ? selectedId : strongestId;
  const active = byId.get(activeId);
  const neighborIds = useMemo(() => {
    const ids = new Set<string>();
    for (const edge of storedEdges) {
      if (edge.left === activeId) ids.add(edge.right);
      if (edge.right === activeId) ids.add(edge.left);
    }
    return ids;
  }, [storedEdges, activeId]);
  const degree = useMemo(() => {
    const counts = new Map<string, number>();
    for (const node of layout) counts.set(node.asset_id, 0);
    for (const edge of storedEdges) {
      counts.set(edge.left, (counts.get(edge.left) ?? 0) + 1);
      counts.set(edge.right, (counts.get(edge.right) ?? 0) + 1);
    }
    return counts;
  }, [layout, storedEdges]);
  const isolates = layout.filter((node) => (degree.get(node.asset_id) ?? 0) === 0);

  const connections = useMemo(() => {
    return storedEdges
      .filter((edge) => edge.left === activeId || edge.right === activeId)
      .map((edge) => {
        const otherId = edge.left === activeId ? edge.right : edge.left;
        const other = byId.get(otherId);
        const mine = byId.get(activeId);
        const stats = mine && other ? pairTerms(mine.vector, other.vector) : null;
        return { edge, other, stats };
      })
      .sort((a, b) => b.edge.cosine - a.edge.cosine);
  }, [storedEdges, activeId, byId]);

  const activeEdgeKey = connections.some((item) => edgeKey(item.edge) === selectedEdge)
    ? selectedEdge
    : edgeKey(connections[0]?.edge ?? { left: "", right: "", cosine: 0 });
  const focus = connections.find((item) => edgeKey(item.edge) === activeEdgeKey) ?? null;
  const reasons = (active?.membership_reason ?? "")
    .split(";")
    .map((item) => item.trim())
    .filter(Boolean);
  const showLabels = layout.length <= 14;

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = svg.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const sx = ((event.clientX - rect.left) / rect.width) * GRAPH_SIZE;
      const sy = ((event.clientY - rect.top) / rect.height) * GRAPH_SIZE;
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
      setCamera((current) => zoomAt(current, sx, sy, current.k * factor));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [layout.length]);

  function tooltipAt(node: { x: number; y: number }) {
    const frame = frameRef.current?.getBoundingClientRect();
    const svg = svgRef.current?.getBoundingClientRect();
    if (!frame || !svg || svg.width === 0) return { left: 12, top: 12 };
    const current = cameraRef.current;
    const sx = current.x + node.x * current.k;
    const sy = current.y + node.y * current.k;
    return {
      left: svg.left - frame.left + (sx / GRAPH_SIZE) * svg.width + 14,
      top: svg.top - frame.top + (sy / GRAPH_SIZE) * svg.height - 8,
    };
  }

  function radius(node: RelationshipMember, on: boolean) {
    const base = layout.length > 24 ? 12 : layout.length > 10 ? 16 : 26;
    const boost = on ? 4 : 0;
    if (node.liquidity_usd === null || !maxLiquidity) return base + boost;
    const share = Math.sqrt(Math.max(node.liquidity_usd, 0) / maxLiquidity);
    return base * (0.72 + 0.28 * share) + boost;
  }

  function selectNode(id: string) {
    setSelectedId(id);
    setSelectedEdge(null);
  }

  const hovered = hoveredNode ? byId.get(hoveredNode) : null;
  const hoverTip = hovered ? tooltipAt(hovered) : null;

  const body = (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(260px,0.78fr)]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            {heading ? <h2 className="text-sm font-medium">Asset relationship map</h2> : null}
            <p className={`${heading ? "mt-1" : ""} max-w-xl text-[11px] leading-4 text-[#91a09f]`}>
              {`Stored members and stored pairs only. A curve is cosine similarity of clipped robust-z features at or above ${minCosine.toFixed(2)}. That score is co-movement, not causation, common ownership, or a trade. Method ${methodologyVersion}.`}
            </p>
          </div>
          <p className="text-[11px] text-[#91a09f]">{`${layout.length} asset${layout.length === 1 ? "" : "s"} · ${storedEdges.length} stored pair${storedEdges.length === 1 ? "" : "s"}`}</p>
        </div>

        {layout.length === 0 ? (
          <p className="mt-6 text-sm text-[#91a09f]">No cluster members are stored for this map.</p>
        ) : (
          <div ref={frameRef} className="relative mt-3">
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              <button type="button" className="btn h-8 w-8 px-0" aria-label="Zoom out" onClick={() => setCamera((current) => zoomAt(current, GRAPH_SIZE / 2, GRAPH_SIZE / 2, current.k / 1.2))}>
                <Minus size={14} />
              </button>
              <button type="button" className="btn h-8 w-8 px-0" aria-label="Zoom in" onClick={() => setCamera((current) => zoomAt(current, GRAPH_SIZE / 2, GRAPH_SIZE / 2, current.k * 1.2))}>
                <Plus size={14} />
              </button>
              <button type="button" className="btn h-8 gap-1 px-2 text-[11px]" aria-label="Fit graph to screen" onClick={() => setCamera(FIT)}>
                <Maximize2 size={13} /> Fit
              </button>
              <button
                type="button"
                className="btn h-8 gap-1 px-2 text-[11px]"
                aria-label="Reset graph view and selection"
                onClick={() => {
                  setCamera(FIT);
                  setSelectedId(strongestId);
                  setSelectedEdge(null);
                }}
              >
                <RotateCcw size={13} /> Reset
              </button>
              <span className="ml-auto text-[11px] text-[#91a09f]">{Math.round(camera.k * 100)}%</span>
            </div>

            <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-[#273238] bg-[#070b0e]">
              <svg
                ref={svgRef}
                viewBox={`0 0 ${GRAPH_SIZE} ${GRAPH_SIZE}`}
                className="h-full w-full touch-none"
                role="img"
                aria-label="Cluster relationship map"
              >
                <defs>
                  <pattern id="rel-dots" width="22" height="22" patternUnits="userSpaceOnUse">
                    <circle cx="1" cy="1" r="0.7" fill="#243036" />
                  </pattern>
                </defs>
                <rect
                  width={GRAPH_SIZE}
                  height={GRAPH_SIZE}
                  fill="url(#rel-dots)"
                  className="cursor-grab"
                  onPointerDown={(event) => {
                    if (event.button !== 0) return;
                    (event.currentTarget as Element).setPointerCapture(event.pointerId);
                    dragRef.current = { x: event.clientX, y: event.clientY, camera };
                  }}
                  onPointerMove={(event) => {
                    const drag = dragRef.current;
                    const rect = svgRef.current?.getBoundingClientRect();
                    if (!drag || !rect || rect.width === 0) return;
                    const dx = ((event.clientX - drag.x) / rect.width) * GRAPH_SIZE;
                    const dy = ((event.clientY - drag.y) / rect.height) * GRAPH_SIZE;
                    setCamera({ ...drag.camera, x: drag.camera.x + dx, y: drag.camera.y + dy });
                  }}
                  onPointerUp={() => {
                    dragRef.current = null;
                  }}
                />
                <g transform={`translate(${camera.x} ${camera.y}) scale(${camera.k})`}>
                  {storedEdges.map((edge) => {
                    const left = byId.get(edge.left);
                    const right = byId.get(edge.right);
                    if (!left || !right) return null;
                    const key = edgeKey(edge);
                    const incident = edge.left === activeId || edge.right === activeId;
                    const chosen = key === activeEdgeKey || key === hoveredEdge;
                    const mx = (left.x + right.x) / 2;
                    const my = (left.y + right.y) / 2;
                    const width = similarityStroke(edge.cosine, minCosine);
                    const open = () => {
                      setSelectedId((current) => (current === edge.left || current === edge.right ? current : edge.left));
                      setSelectedEdge(key);
                    };
                    return (
                      <g key={key}>
                        <path
                          d={`M ${left.x} ${left.y} L ${right.x} ${right.y}`}
                          fill="none"
                          stroke="transparent"
                          strokeWidth={18}
                          className="cursor-pointer"
                          onClick={open}
                          onPointerEnter={() => setHoveredEdge(key)}
                          onPointerLeave={() => setHoveredEdge((current) => (current === key ? null : current))}
                        >
                          <title>{`${left.symbol}–${right.symbol} cosine ${edge.cosine.toFixed(2)}`}</title>
                        </path>
                        <path
                          d={`M ${left.x} ${left.y} L ${right.x} ${right.y}`}
                          fill="none"
                          stroke={chosen ? "#f0f5f3" : incident ? "#8be4b4" : "#607078"}
                          strokeOpacity={incident || chosen ? similarityIntensity(edge.cosine, minCosine) : 0.16}
                          strokeWidth={chosen ? width + 1.1 : width}
                          style={{ pointerEvents: "none" }}
                        />
                        {chosen ? (
                          <g style={{ pointerEvents: "none" }}>
                            <rect x={mx - 28} y={my - 22} width="56" height="18" rx="9" fill="#10181c" stroke="#8be4b4" />
                            <text x={mx} y={my - 9} textAnchor="middle" fill="#f0f5f3" fontSize="11">
                              {edge.cosine.toFixed(2)}
                            </text>
                          </g>
                        ) : null}
                      </g>
                    );
                  })}
                  {layout.map((node) => {
                    const on = node.asset_id === activeId;
                    const linked = neighborIds.has(node.asset_id);
                    const dim = !on && !linked && storedEdges.length > 0;
                    const color = nodeColor(node.return_24h);
                    const r = radius(node, on);
                    const label = showLabels || on || linked || hoveredNode === node.asset_id;
                    return (
                      <g
                        key={node.asset_id}
                        className="cursor-pointer"
                        onClick={() => selectNode(node.asset_id)}
                        onPointerEnter={() => setHoveredNode(node.asset_id)}
                        onPointerLeave={() => setHoveredNode((current) => (current === node.asset_id ? null : current))}
                        role="button"
                        tabIndex={0}
                        aria-pressed={on}
                        aria-label={`${node.symbol}, ${node.name}`}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            selectNode(node.asset_id);
                          }
                        }}
                      >
                        <circle cx={node.x} cy={node.y} r={r + 6} fill={on ? color : "transparent"} opacity={on ? 0.14 : 0} />
                        <circle
                          cx={node.x}
                          cy={node.y}
                          r={r}
                          fill="#0c1216"
                          stroke={color}
                          strokeWidth={on ? 3 : linked ? 2.2 : 1.4}
                          opacity={dim ? 0.38 : 1}
                        />
                        {label ? (
                          <text
                            x={node.x}
                            y={node.y + r + 14}
                            textAnchor="middle"
                            fill="#f0f5f3"
                            fontSize={layout.length > 24 ? 10 : 12}
                            opacity={dim ? 0.45 : 0.95}
                            style={{ pointerEvents: "none" }}
                          >
                            {node.symbol.slice(0, 10)}
                          </text>
                        ) : null}
                      </g>
                    );
                  })}
                </g>
              </svg>

              {hovered && hoverTip ? (
                <div
                  className="pointer-events-none absolute z-10 w-56 rounded-xl border border-[#314047] bg-[#10181c] px-3 py-2 shadow-lg"
                  style={{ left: Math.min(hoverTip.left, 280), top: Math.max(8, hoverTip.top) }}
                >
                  <p className="text-xs font-medium text-[#f0f5f3]">{hovered.symbol}</p>
                  <p className="text-[11px] text-[#91a09f]">{hovered.name}</p>
                  <p className="mt-1 text-[11px] leading-4 text-[#c5d0ce]">
                    Liquidity {formatUsd(hovered.liquidity_usd)}
                    <br />
                    24h {formatPct(hovered.return_24h)}
                    <br />
                    Volume accel {hovered.volume_acceleration === null ? "—" : `${hovered.volume_acceleration.toFixed(2)}×`}
                    <br />
                    {(degree.get(hovered.asset_id) ?? 0) === 0
                      ? `No stored pair at or above ${minCosine.toFixed(2)}`
                      : `${degree.get(hovered.asset_id)} stored pair${degree.get(hovered.asset_id) === 1 ? "" : "s"}`}
                  </p>
                </div>
              ) : null}

            </div>
            <div className="mt-2 grid gap-1 text-[10px] leading-4 text-[#91a09f] sm:grid-cols-2">
              <p><span className="mr-1 inline-block h-2 w-2 rounded-full bg-[#8be4b4]" />Positive stored 24h return</p>
              <p><span className="mr-1 inline-block h-2 w-2 rounded-full bg-[#f17d7d]" />Negative stored 24h return</p>
              <p><span className="mr-1 inline-block h-2 w-2 rounded-full bg-[#91a09f]" />24h return not stored</p>
              <p>Node size follows stored liquidity. Thicker edges are higher stored cosine.</p>
            </div>

            {storedEdges.length === 0 ? (
              <p className="mt-3 text-xs leading-5 text-[#91a09f]">
                These {layout.length} assets are stored in the cluster. None of them has a pair at or above {minCosine.toFixed(2)} in this snapshot, so the map draws no edges.
              </p>
            ) : isolates.length > 0 ? (
              <p className="mt-3 text-xs leading-5 text-[#91a09f]">
                {isolates.map((node) => node.symbol).join(", ")} {isolates.length === 1 ? "has" : "have"} no stored pair at or above {minCosine.toFixed(2)}. {isolates.length === 1 ? "It stays" : "They stay"} in the cluster through other members.
              </p>
            ) : null}
          </div>
        )}
      </div>

      <aside className="rounded-2xl border border-[#273238] bg-[#0d1316] p-4">
        {!active ? (
          <p className="text-sm text-[#91a09f]">Select a token.</p>
        ) : (
          <>
            <p className="text-xs uppercase tracking-[0.14em]" style={{ color: nodeColor(active.return_24h) }}>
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
                  Clipped robust z versus this ingestion&apos;s eligible universe. Contribution is that feature&apos;s share of the cosine. The same sign on both sides supports the link. Method {methodologyVersion}.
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
