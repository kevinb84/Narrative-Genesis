import Link from "next/link";
import { RotationCharts } from "@/components/rotation-charts";
import { parseJson } from "@/lib/db";
import { getRotationInputs } from "@/lib/db/read";
import { formatPct, formatTime, formatUsd } from "@/lib/format";
import { buildRotation, ROTATION_METHOD, type RotationReport } from "@/lib/rotation/analyze";
import { interpretRotation } from "@/lib/rotation/interpret";

export const dynamic = "force-dynamic";

const ATTENTION: Record<string, string> = {
  emerging: "Emerging",
  expanding: "Expanding",
  contracting: "Contracting",
  fragmenting: "Fragmenting",
  concentrated: "Concentrated",
  inactive: "Inactive",
  unchanged: "Unchanged",
};

export default async function RotationPage({
  searchParams,
}: {
  searchParams: Promise<{ metric?: string }>;
}) {
  const params = await searchParams;
  const metric = params.metric === "liquidity" ? "liquidity" : "volume";
  const stored = await getRotationInputs();
  const report = buildRotation({
    narratives: stored.narratives.map((row) => ({
      id: row.id,
      label: row.proposed_label,
      stage: row.lifecycle_stage,
      classification: row.classification_status,
    })),
    snapshots: stored.snapshots.map((row) => ({
      narrativeId: row.narrative_id,
      at: stamp(row.snapshot_at),
      volume: row.volume,
      liquidity: row.liquidity,
      breadth: row.breadth,
      memberCount: memberCount(row.evidence),
    })),
    members: stored.members.map((row) => ({
      narrativeId: row.narrative_id,
      symbol: row.symbol,
      liquidityUsd: row.liquidity_usd,
      marketCapUsd: row.market_cap_usd,
    })),
  });
  const reading = await interpretRotation(report);
  const heat = report.heatmaps[metric];
  const titles = displayTitles(report.rows);
  const columns = heat.columns;

  return (
    <div className="space-y-5">
      <header className="panel p-5 sm:p-6">
        <p className="kicker">Track</p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-medium tracking-tight text-[#f0f5f3] sm:text-3xl">Narrative rotation</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-[#91a09f]">
              Share of activity among narratives this app is tracking. Volume and liquidity come from CoinGecko pool figures stored in lifecycle snapshots. This is not a share of all Solana trading.
            </p>
          </div>
          <p className="text-[11px] text-[#91a09f]">Method {ROTATION_METHOD} · {report.source}</p>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <Stat label="Tracked narratives" value={String(report.coverage.narrativeCount)} />
          <Stat label="Stored snapshots" value={String(report.coverage.snapshotCount)} />
          <Stat label="Coverage" value={report.coverage.hours === null ? "—" : `${report.coverage.hours.toFixed(1)}h`} />
          <Stat label="Latest snapshot" value={formatTime(report.coverage.lastAt)} />
        </div>
        <div className="mt-4 rounded-xl border border-[#5a4526] bg-[#1d170e] p-3 text-xs leading-5 text-[#f3bd69]">
          <p>{report.coverage.weekReason}</p>
          <p className="mt-1">{report.coverage.retentionReason}</p>
        </div>
      </header>

      <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <Board title="Gaining" empty="No narrative is up at least 15% on volume or liquidity without a concentrated pool." rows={report.gaining} titles={titles} />
        <Board title="Declining" empty="No narrative is down at least 15% on volume or liquidity." rows={report.declining} titles={titles} />
        <Board title="Emerging" empty="No birth or emergence cluster is gaining with at least three members." rows={report.emerging} titles={titles} />
        <Board title="Concentrated" empty="No cluster has one pool above 75% of its stored liquidity." rows={report.concentrated} titles={titles} />
      </section>

      <section className="panel overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4">
          <h2 className="text-sm font-medium">Activity ranking</h2>
          <p className="text-[11px] text-[#91a09f]">Change is versus each narrative&apos;s first stored snapshot, not a calendar week.</p>
        </div>
        {report.rows.length === 0 ? (
          <p className="px-5 py-6 text-sm text-[#91a09f]">No narratives are stored yet. Run ingestion, then return here.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Narrative</th>
                <th>Stage</th>
                <th>Volume share</th>
                <th>Volume</th>
                <th>Liquidity share</th>
                <th>Liquidity</th>
                <th>Since first snapshot</th>
                <th>Reading</th>
              </tr>
            </thead>
            <tbody>
              {report.rows.map((row) => (
                <tr key={row.narrativeId}>
                  <td>
                    <strong>{titles.get(row.narrativeId)}</strong>
                    <div className="text-xs text-[#91a09f]">{row.symbols.join(", ") || "No active members stored"}</div>
                  </td>
                  <td className="text-xs capitalize">{row.stage}</td>
                  <td className="num">{share(row.volumeShare)}</td>
                  <td className="num">{formatUsd(row.volume)}</td>
                  <td className="num">{share(row.liquidityShare)}</td>
                  <td className="num">{formatUsd(row.liquidity)}</td>
                  <td className="num text-xs">
                    <div className={tone(row.volumeChange)}>Vol {formatPct(row.volumeChange)}</div>
                    <div className={tone(row.liquidityChange)}>Liq {formatPct(row.liquidityChange)}</div>
                  </td>
                  <td className="text-xs">{ATTENTION[row.attention] ?? row.attention}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-medium">Rotation heatmap</h2>
            <p className="mt-1 text-[11px] leading-4 text-[#91a09f]">
              Cell color is that narrative&apos;s share of {metric} among narratives snapshotted in the same run. A blank cell was not snapshotted. It is not zero, and it is not proof the tokens disappeared.
            </p>
          </div>
          <div className="flex gap-2 text-xs">
            <Filter href="/rotation?metric=volume" active={metric === "volume"} label="Volume" />
            <Filter href="/rotation?metric=liquidity" active={metric === "liquidity"} label="Liquidity" />
          </div>
        </div>
        {columns.length === 0 ? (
          <p className="mt-4 text-sm text-[#91a09f]">No snapshot columns yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-[640px]">
              <thead>
                <tr>
                  <th>Narrative</th>
                  {columns.map((column) => (
                    <th key={column.at}>
                      {formatTime(column.at)}
                      <div className="font-normal text-[#91a09f]">{column.narratives} in run</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.rows.map((row) => (
                  <tr key={row.narrativeId}>
                    <td className="text-xs">{titles.get(row.narrativeId)}</td>
                    {columns.map((column) => {
                      const cell = heat.cells.find((item) => item.narrativeId === row.narrativeId && item.at === column.at);
                      return (
                        <td key={column.at} className="num text-xs" style={heatStyle(cell?.share ?? null, Boolean(cell?.present))}>
                          {cell?.present ? share(cell.share) : "·"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <RotationCharts series={report.series.map((item) => ({ ...item, label: titles.get(item.narrativeId) ?? item.label }))} />

      <section className="grid gap-4 lg:grid-cols-2">
        <Brief title="Measured brief" groups={[
          ["Most active emerging", report.brief.active],
          ["Largest rotation changes", report.brief.rotation],
          ["Stored movements", report.brief.movements],
          ["First observations", report.brief.discoveries],
        ]} />
        <Brief title="Evidence and limits" groups={[
          ["Supporting measurements", report.brief.supporting],
          ["Contradictory measurements", report.brief.contradictory],
          ["Historical comparison", report.brief.historical],
          ["Coverage", report.brief.limitations],
        ]} />
      </section>

      {report.rows.length > 0 ? (
        <section className="panel p-5">
          <h2 className="text-sm font-medium">Why each narrative moved</h2>
          <ul className="mt-3 space-y-3">
            {report.rows.map((row) => (
              <li key={row.narrativeId} className="text-sm leading-6 text-[#c5d0cc]">
                <span className="text-[#8be4b4]">{titles.get(row.narrativeId)}. </span>
                {row.why}
                {row.marketCapShare === null ? (
                  <span className="text-[#91a09f]"> Market-cap share is withheld{row.marketCapCoverage === null ? "." : ` (${(row.marketCapCoverage * 100).toFixed(0)}% of members have a positive cap).`}</span>
                ) : (
                  <span> Market-cap share of narratives with reliable caps: {share(row.marketCapShare)}.</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="panel p-5">
        <p className="kicker">Research</p>
        <h2 className="mt-2 text-sm font-medium">Model reading</h2>
        <p className="mt-1 text-[11px] text-[#91a09f]">{reading.note}</p>
        {reading.reading ? (
          <p className="mt-3 text-sm leading-6 text-[#f0f5f3]">{reading.reading}</p>
        ) : (
          <p className="mt-3 text-sm leading-6 text-[#91a09f]">No model paragraph is shown. The measured brief above is the weekly intelligence report.</p>
        )}
        <p className="mt-4 text-xs text-[#91a09f]">
          Continue to <Link href="/research" className="text-[#8be4b4]">research briefs</Link> and <Link href="/methodology" className="text-[#8be4b4]">methodology</Link>.
        </p>
      </section>
    </div>
  );
}

function stamp(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value ?? "");
}

function memberCount(evidence: unknown): number | null {
  const parsed = parseJson<{ memberCount?: number }>(evidence, {});
  return typeof parsed.memberCount === "number" && Number.isFinite(parsed.memberCount) ? parsed.memberCount : null;
}

function displayTitles(rows: RotationReport["rows"]): Map<string, string> {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.label, (counts.get(row.label) ?? 0) + 1);
  return new Map(rows.map((row) => [row.narrativeId, (counts.get(row.label) ?? 0) > 1 ? `${row.label} · ${row.narrativeId.slice(0, 4)}` : row.label]));
}

function share(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(1)}%`;
}

function tone(value: number | null): string {
  if (value === null) return "text-[#91a09f]";
  return value < 0 ? "text-[#f17d7d]" : "text-[#8be4b4]";
}

function heatStyle(shareValue: number | null, present: boolean): { background: string; color: string } {
  if (!present || shareValue === null) return { background: "#12181c", color: "#91a09f" };
  const alpha = 0.18 + Math.min(1, shareValue) * 0.82;
  return { background: `rgba(139, 228, 180, ${alpha})`, color: shareValue > 0.55 ? "#07110d" : "#f0f5f3" };
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[#273238] bg-[#10161a] px-3 py-2">
      <p className="text-[11px] text-[#91a09f]">{label}</p>
      <p className="mt-1 text-sm text-[#f0f5f3]">{value}</p>
    </div>
  );
}

function Filter({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link href={href} className={`rounded-full border px-3 py-1 ${active ? "border-[#8be4b4] text-[#8be4b4]" : "border-[#273238] text-[#91a09f]"}`}>
      {label}
    </Link>
  );
}

function Board({
  title,
  empty,
  rows,
  titles,
}: {
  title: string;
  empty: string;
  rows: RotationReport["rows"];
  titles: Map<string, string>;
}) {
  return (
    <article className="panel p-4">
      <h2 className="text-sm font-medium">{title}</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-xs leading-5 text-[#91a09f]">{empty}</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {rows.slice(0, 3).map((row) => (
            <li key={row.narrativeId}>
              <p className="text-sm text-[#f0f5f3]">{titles.get(row.narrativeId)}</p>
              <p className="text-[11px] text-[#91a09f]">Vol {formatPct(row.volumeChange)} · Liq {formatPct(row.liquidityChange)}</p>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

function Brief({ title, groups }: { title: string; groups: Array<[string, string[]]> }) {
  return (
    <article className="panel p-5">
      <h2 className="text-sm font-medium">{title}</h2>
      <div className="mt-3 space-y-4">
        {groups.map(([label, lines]) => (
          <div key={label}>
            <p className="text-[11px] uppercase tracking-[0.14em] text-[#b9a2ff]">{label}</p>
            <ul className="mt-1 space-y-1">
              {lines.map((line, index) => (
                <li key={`${label}-${index}`} className="text-xs leading-5 text-[#c5d0cc]">{line}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </article>
  );
}
