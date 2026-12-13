"use client";

import { Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const COLORS = ["#8be4b4", "#b9a2ff", "#f3bd69", "#7ec8ff", "#f17d7d"];

export function RotationCharts({
  series,
}: {
  series: Array<{ narrativeId: string; label: string; points: Array<{ at: string; volume: number | null; liquidity: number | null }> }>;
}) {
  const times = [...new Set(series.flatMap((item) => item.points.map((point) => point.at)))].sort(
    (a, b) => Date.parse(a) - Date.parse(b),
  );
  if (times.length === 0) {
    return <p className="text-sm text-[#91a09f]">No stored snapshot history to chart.</p>;
  }
  const rows = times.map((at) => {
    const row: Record<string, string | number | null> = {
      at: new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }),
    };
    for (const item of series) {
      const point = item.points.find((entry) => entry.at === at);
      row[`${item.narrativeId}:volume`] = point?.volume ?? null;
      row[`${item.narrativeId}:liquidity`] = point?.liquidity ?? null;
    }
    return row;
  });
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartCard title="Stored liquidity" field="liquidity" rows={rows} series={series} />
      <ChartCard title="Stored 24h volume" field="volume" rows={rows} series={series} />
    </div>
  );
}

function axisMoney(value: number): string {
  if (!Number.isFinite(value)) return "";
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `$${(value / 1_000).toFixed(0)}k`;
  return `$${value.toFixed(0)}`;
}

function ChartCard({
  title,
  field,
  rows,
  series,
}: {
  title: string;
  field: "volume" | "liquidity";
  rows: Array<Record<string, string | number | null>>;
  series: Array<{ narrativeId: string; label: string }>;
}) {
  return (
    <section className="panel p-4">
      <h2 className="text-sm font-medium">{title}</h2>
      <p className="mt-1 text-[11px] leading-4 text-[#91a09f]">Each point is a lifecycle snapshot. A gap is a run that did not store that narrative, not a zero.</p>
      <div className="mt-3 h-64">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <XAxis dataKey="at" stroke="#91a09f" fontSize={11} tickLine={false} axisLine={false} />
            <YAxis stroke="#91a09f" fontSize={11} tickLine={false} axisLine={false} width={48} tickFormatter={axisMoney} />
            <Tooltip contentStyle={{ background: "#10161a", border: "1px solid #273238", borderRadius: 12 }} formatter={(value) => axisMoney(Number(value))} />
            <Legend wrapperStyle={{ fontSize: 11, color: "#91a09f" }} />
            {series.map((item, index) => (
              <Line
                key={item.narrativeId}
                type="monotone"
                dataKey={`${item.narrativeId}:${field}`}
                name={`${item.label} · ${item.narrativeId.slice(0, 4)}`}
                stroke={COLORS[index % COLORS.length]}
                strokeWidth={2}
                dot={{ r: 3 }}
                connectNulls={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
