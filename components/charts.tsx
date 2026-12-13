"use client";

import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function ReturnChart({
  data,
}: {
  data: Array<{ symbol: string; return24h: number | null }>;
}) {
  const rows = data.map((item) => ({
    symbol: item.symbol,
    returnPct: item.return24h === null ? 0 : Number((item.return24h * 100).toFixed(2)),
    missing: item.return24h === null,
  }));
  if (rows.length === 0) return <p className="text-sm text-[#91a09f]">No return observations in this cluster.</p>;
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
          <XAxis dataKey="symbol" stroke="#91a09f" fontSize={12} tickLine={false} axisLine={false} />
          <YAxis stroke="#91a09f" fontSize={12} tickLine={false} axisLine={false} unit="%" />
          <Tooltip
            cursor={{ fill: "rgba(255,255,255,0.03)" }}
            contentStyle={{ background: "#10161a", border: "1px solid #273238", borderRadius: 0 }}
            formatter={(value) => [`${value}%`, "24h return"]}
          />
          <Bar dataKey="returnPct" fill="#8be4b4" maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ActivityChart({
  data,
}: {
  data: Array<{ symbol: string; volumeAcceleration: number | null }>;
}) {
  const rows = data
    .filter((item) => item.volumeAcceleration !== null)
    .map((item) => ({ symbol: item.symbol, acceleration: Number(item.volumeAcceleration?.toFixed(2)) }));
  if (rows.length === 0) return <p className="text-sm text-[#91a09f]">Volume acceleration is unavailable for this set.</p>;
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ top: 8, right: 12, left: 16, bottom: 0 }}>
          <XAxis type="number" stroke="#91a09f" fontSize={12} tickLine={false} axisLine={false} />
          <YAxis type="category" dataKey="symbol" stroke="#91a09f" fontSize={12} tickLine={false} axisLine={false} width={72} />
          <Tooltip
            contentStyle={{ background: "#10161a", border: "1px solid #273238", borderRadius: 0 }}
            formatter={(value) => [value, "1h volume / 24h hourly baseline"]}
          />
          <Bar dataKey="acceleration" fill="#b9a2ff" maxBarSize={16} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}