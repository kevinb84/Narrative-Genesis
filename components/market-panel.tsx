"use client";

import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { returnWindowNote } from "@/lib/format";

type Candle = { asset_id: string; candle_at: string; close: number | null; volume_usd: number | null };
type Member = {
  asset_id: string;
  symbol: string;
  return_24h: number | null;
  volume_acceleration: number | null;
  liquidity_usd: number | null;
  pool_created_at?: string | null;
  observed_at?: string | null;
};
type LiquidityPoint = { observed_at: string; liquidity_usd: number | null; members: number };

const RANGES = [
  ["6H", 6],
  ["12H", 12],
  ["24H", 24],
  ["48H", 48],
] as const;

const COLORS = ["#8be4b4", "#b9a2ff", "#f3bd69", "#7cb7ff", "#f17d7d", "#f5e17a", "#ff9ed8", "#91a09f"];
const HOUR = 3_600_000;
const tooltipStyle = { background: "#10161a", border: "1px solid #273238", borderRadius: 12, fontSize: 12 };

function hourLabel(iso: string) {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" });
}

function fullLabel(iso: string) {
  return `${new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  })} UTC`;
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function usd(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `$${(value / 1e3).toFixed(1)}k`;
  return `$${value.toFixed(0)}`;
}

function pct(value: number | null | undefined, digits = 1) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${value > 0 ? "+" : ""}${value.toFixed(digits)}%`;
}

export function MarketPanel({
  members,
  candles,
  liquidity,
  benchmark,
}: {
  members: Member[];
  candles: Candle[];
  liquidity: LiquidityPoint[];
  benchmark: number | null;
}) {
  const [range, setRange] = useState<number>(24);
  const asOf = liquidity.length ? Date.parse(liquidity[liquidity.length - 1].observed_at) : null;

  const model = useMemo(() => {
    const series = new Map<string, Map<string, { close: number | null; volume: number | null }>>();
    for (const candle of candles) {
      const key = new Date(candle.candle_at).toISOString();
      const bucket = series.get(candle.asset_id) ?? new Map();
      bucket.set(key, { close: candle.close, volume: candle.volume_usd });
      series.set(candle.asset_id, bucket);
    }
    const hours = [...new Set([...series.values()].flatMap((bucket) => [...bucket.keys()]))].sort();
    const volumes = hours.map((hour) => {
      if (asOf !== null && Date.parse(hour) + HOUR > asOf) return null;
      let total = 0;
      let seen = 0;
      for (const bucket of series.values()) {
        const volume = bucket.get(hour)?.volume;
        if (volume !== null && volume !== undefined) {
          total += volume;
          seen += 1;
        }
      }
      return seen ? total : null;
    });
    const acceleration = volumes.map((volume, index) => {
      const prior = volumes.slice(Math.max(0, index - 24), index).filter((item): item is number => item !== null);
      if (volume === null || prior.length < 12) return null;
      const baseline = prior.reduce((sum, item) => sum + item, 0) / prior.length;
      return baseline < 1 ? null : volume / baseline;
    });
    return { series, hours, volumes, acceleration };
  }, [candles, asOf]);

  const view = useMemo(() => {
    const { series, hours, volumes, acceleration } = model;
    if (hours.length === 0) return null;
    const latest = Date.parse(hours[hours.length - 1]);
    const start = latest - (range - 1) * HOUR;
    const indexes = hours.map((hour, index) => ({ hour, index })).filter(({ hour }) => Date.parse(hour) >= start);
    const bases = new Map<string, number>();
    for (const member of members) {
      const bucket = series.get(member.asset_id);
      if (!bucket) continue;
      const first = indexes.map(({ hour }) => bucket.get(hour)?.close).find((close): close is number => Boolean(close && close > 0));
      if (first) bases.set(member.asset_id, first);
    }
    const performance = indexes.map(({ hour }) => {
      const row: Record<string, number | string | null> = { hour, label: hourLabel(hour) };
      const changes: number[] = [];
      for (const member of members) {
        const base = bases.get(member.asset_id);
        const close = series.get(member.asset_id)?.get(hour)?.close;
        if (!base || !close) {
          row[member.asset_id] = null;
          continue;
        }
        const change = ((close - base) / base) * 100;
        row[member.asset_id] = Number(change.toFixed(2));
        changes.push(change);
      }
      row.cluster = changes.length ? Number(median(changes).toFixed(2)) : null;
      row.mean = changes.length ? changes.reduce((sum, item) => sum + item, 0) / changes.length : null;
      row.advancing = changes.filter((change) => change > 0).length;
      row.covered = changes.length;
      return row;
    });
    const volume = indexes.map(({ hour, index }) => ({
      hour,
      label: hourLabel(hour),
      volume: volumes[index],
      acceleration: acceleration[index] === null ? null : Number(acceleration[index]!.toFixed(2)),
    }));
    const clusterValues = performance.map((row) => row.cluster).filter((value): value is number => typeof value === "number");
    const lastAcceleration = [...volume].reverse().find((row) => row.acceleration !== null)?.acceleration ?? null;
    const rangeVolume = volume.reduce((sum, row) => sum + (row.volume ?? 0), 0);
    const lastRow = [...performance].reverse().find((row) => typeof row.cluster === "number");
    return {
      performance,
      volume,
      latest: clusterValues.at(-1) ?? null,
      mean: typeof lastRow?.mean === "number" ? lastRow.mean : null,
      advancing: typeof lastRow?.advancing === "number" ? lastRow.advancing : 0,
      lastCovered: typeof lastRow?.covered === "number" ? lastRow.covered : 0,
      high: clusterValues.length ? Math.max(...clusterValues) : null,
      low: clusterValues.length ? Math.min(...clusterValues) : null,
      covered: bases.size,
      hoursShown: indexes.length,
      lastAcceleration,
      rangeVolume,
    };
  }, [model, members, range]);

  const liquidityRows = liquidity
    .filter((row) => row.liquidity_usd !== null)
    .map((row) => ({ observed: row.observed_at, label: fullLabel(row.observed_at), liquidity: row.liquidity_usd, members: row.members }));
  const liquidityChange =
    liquidityRows.length > 1 && liquidityRows[0].liquidity
      ? ((liquidityRows.at(-1)!.liquidity! - liquidityRows[0].liquidity) / liquidityRows[0].liquidity) * 100
      : null;

  const memberColor = (index: number) => COLORS[index % COLORS.length];

  return (
    <section className="panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium">Market evidence</h2>
          <p className="mt-1 max-w-2xl text-[11px] leading-4 text-[#91a09f]">
            Cluster-wide performance from stored hourly CoinGecko candles. Each member is measured from its first close in the range, and the line is the median member so one outlier cannot carry it. This is not Solana&apos;s price.
          </p>
        </div>
        <div className="range-tabs" role="tablist" aria-label="Time range">
          {RANGES.map(([label, hours]) => (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={range === hours}
              className={range === hours ? "on" : ""}
              onClick={() => setRange(hours)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {!view ? (
        <p className="mt-6 text-sm text-[#91a09f]">No hourly candles are stored for this cluster yet. They are fetched for cluster members during ingestion.</p>
      ) : (
        <>
          <div className="mt-4 grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
            <div className="min-w-0">
              <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
                <div>
                  <p className="text-xs text-[#91a09f]">Median member change · {view.hoursShown}h shown</p>
                  <p className={`num text-4xl font-medium ${(view.latest ?? 0) < 0 ? "text-[#f17d7d]" : "text-[#8be4b4]"}`}>{pct(view.latest)}</p>
                </div>
                <dl className="flex gap-5 pb-1 text-xs text-[#91a09f]">
                  <div>
                    <dt>Mean</dt>
                    <dd className="num text-[#f0f5f3]">{pct(view.mean)}</dd>
                  </div>
                  <div>
                    <dt>Advancing</dt>
                    <dd className="num text-[#f0f5f3]">
                      {view.advancing} / {view.lastCovered}
                    </dd>
                  </div>
                  <div>
                    <dt>Median range</dt>
                    <dd className="num text-[#f0f5f3]">
                      {pct(view.low)} to {pct(view.high)}
                    </dd>
                  </div>
                  <div>
                    <dt>Members with candles</dt>
                    <dd className="num text-[#f0f5f3]">
                      {view.covered} / {members.length}
                    </dd>
                  </div>
                  <div>
                    <dt>Universe median 24h</dt>
                    <dd className="num text-[#f0f5f3]">{benchmark === null ? "—" : pct(benchmark * 100)}</dd>
                  </div>
                </dl>
              </div>
              <div className="mt-3 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={view.performance} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="clusterFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#8be4b4" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="#8be4b4" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="#1b2428" vertical={false} />
                    <XAxis dataKey="label" stroke="#91a09f" fontSize={11} tickLine={false} axisLine={false} minTickGap={32} />
                    <YAxis stroke="#91a09f" fontSize={11} tickLine={false} axisLine={false} unit="%" width={52} />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      labelFormatter={(_, payload) => (payload?.[0]?.payload?.hour ? fullLabel(String(payload[0].payload.hour)) : "")}
                      formatter={(value, name) => {
                        const member = members.find((item) => item.asset_id === name);
                        return [pct(Number(value)), member ? member.symbol : "Cluster median"];
                      }}
                    />
                    {members.map((member, index) => (
                      <Area
                        key={member.asset_id}
                        type="monotone"
                        dataKey={member.asset_id}
                        stroke={memberColor(index + 1)}
                        strokeOpacity={0.45}
                        strokeWidth={1.2}
                        fill="none"
                        dot={false}
                        connectNulls
                        isAnimationActive={false}
                      />
                    ))}
                    <Area
                      type="monotone"
                      dataKey="cluster"
                      stroke="#8be4b4"
                      strokeWidth={2.6}
                      fill="url(#clusterFill)"
                      dot={false}
                      connectNulls
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-[#91a09f]">
                <span className="flex items-center gap-1.5">
                  <i className="legend-swatch" style={{ background: "#8be4b4" }} /> Cluster median
                </span>
                {members.map((member, index) => (
                  <span key={member.asset_id} className="flex items-center gap-1.5">
                    <i className="legend-swatch thin" style={{ background: memberColor(index + 1) }} /> {member.symbol}
                  </span>
                ))}
              </div>
            </div>

            <div className="grid min-w-0 gap-4">
              <div className="rounded-2xl border border-[#273238] bg-[#0d1316] p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-xs text-[#91a09f]">Volume acceleration</p>
                  <p className="num text-lg text-[#b9a2ff]">{view.lastAcceleration === null ? "—" : `${view.lastAcceleration.toFixed(2)}×`}</p>
                </div>
                <div className="mt-2 h-36">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={view.volume} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
                      <XAxis dataKey="label" stroke="#91a09f" fontSize={10} tickLine={false} axisLine={false} minTickGap={36} />
                      <YAxis yAxisId="vol" hide />
                      <YAxis yAxisId="acc" orientation="right" stroke="#91a09f" fontSize={10} tickLine={false} axisLine={false} width={30} />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        labelFormatter={(_, payload) => (payload?.[0]?.payload?.hour ? fullLabel(String(payload[0].payload.hour)) : "")}
                        formatter={(value, name) =>
                          name === "volume" ? [usd(Number(value)), "Cluster hourly volume"] : [`${Number(value).toFixed(2)}×`, "Acceleration"]
                        }
                      />
                      <Bar yAxisId="vol" dataKey="volume" fill="#b9a2ff" fillOpacity={0.28} maxBarSize={10} radius={[3, 3, 0, 0]} />
                      <Line yAxisId="acc" type="monotone" dataKey="acceleration" stroke="#b9a2ff" strokeWidth={2} dot={false} connectNulls />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
                <p className="mt-1 text-[11px] leading-4 text-[#91a09f]">
                  Bars: summed member volume per closed hour ({usd(view.rangeVolume)} in range). Line: each hour divided by the mean of up to 24 prior hours, shown once 12 prior hours exist. The hour still open at ingestion is left out.
                </p>
              </div>

              <div className="rounded-2xl border border-[#273238] bg-[#0d1316] p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-xs text-[#91a09f]">Cluster liquidity</p>
                  <p className="num text-lg">
                    {usd(liquidityRows.at(-1)?.liquidity)}
                    {liquidityChange !== null ? (
                      <span className={`ml-2 text-xs ${liquidityChange < 0 ? "text-[#f17d7d]" : "text-[#8be4b4]"}`}>{pct(liquidityChange)}</span>
                    ) : null}
                  </p>
                </div>
                {liquidityRows.length > 1 ? (
                  <div className="mt-2 h-24">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={liquidityRows} margin={{ top: 6, right: 6, left: 6, bottom: 0 }}>
                        <XAxis dataKey="label" hide />
                        <YAxis hide domain={["dataMin", "dataMax"]} />
                        <Tooltip
                          contentStyle={tooltipStyle}
                          formatter={(value, _name, item) => [usd(Number(value)), `Liquidity (${item?.payload?.members ?? 0} members)`]}
                        />
                        <Line type="monotone" dataKey="liquidity" stroke="#f3bd69" strokeWidth={2} dot={{ r: 3, fill: "#f3bd69" }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-[#91a09f]">A trend needs at least two ingestion snapshots.</p>
                )}
                <p className="mt-1 text-[11px] leading-4 text-[#91a09f]">
                  {`Summed pool liquidity at each ingestion · ${liquidityRows.length} snapshot${liquidityRows.length === 1 ? "" : "s"} stored. Not hourly.`}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {members.slice(0, 8).map((member, index) => {
              const spark = view.performance.map((row) => ({ value: row[member.asset_id] as number | null }));
              const last = [...spark].reverse().find((row) => row.value !== null)?.value ?? null;
              const color = memberColor(index + 1);
              return (
                <article key={member.asset_id} className="rounded-2xl border border-[#273238] bg-[#0d1316] p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium" style={{ color }}>
                        {member.symbol}
                      </p>
                      <p className="mt-1 text-[11px] text-[#91a09f]">Liquidity {usd(member.liquidity_usd)}</p>
                    </div>
                    <span className={`num text-sm ${(last ?? 0) < 0 ? "text-[#f17d7d]" : "text-[#8be4b4]"}`}>{pct(last)}</span>
                  </div>
                  <div className="mt-2 h-12">
                    {spark.some((row) => row.value !== null) ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={spark}>
                          <YAxis hide domain={["dataMin", "dataMax"]} />
                          <Line type="monotone" dataKey="value" stroke={color} strokeWidth={1.8} dot={false} connectNulls isAnimationActive={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    ) : (
                      <p className="text-[11px] text-[#91a09f]">No candles in this range.</p>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-[#91a09f]">
                    24h {member.return_24h === null ? "—" : pct(member.return_24h * 100)} · accel{" "}
                    {member.volume_acceleration === null ? "—" : `${member.volume_acceleration.toFixed(2)}×`}
                  </p>
                  {returnWindowNote(member.pool_created_at, member.observed_at) ? (
                    <p className="text-[10px] text-[#f3bd69]">{`24h figure ${returnWindowNote(member.pool_created_at, member.observed_at)}`}</p>
                  ) : null}
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
