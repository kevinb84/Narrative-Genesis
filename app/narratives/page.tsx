import Link from "next/link";
import { listNarratives } from "@/lib/db/read";
import { formatTime, formatUsd, stageLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

const stages = ["birth", "emergence", "expansion", "saturation", "decay"] as const;

export default async function NarrativesPage({
  searchParams,
}: {
  searchParams: Promise<{ stage?: string }>;
}) {
  const params = await searchParams;
  const stage = params.stage ?? "all";
  const allRows = await listNarratives();
  const rows = allRows.filter((row) => stage === "all" || row.lifecycle_stage === stage);

  return (
    <div className="space-y-5">
      <header>
        <p className="kicker">Narrative intelligence</p>
        <h1 className="mt-2 text-3xl font-medium">How a cluster grows, stalls, or fades</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#91a09f]">
          Each card is a hypothesis this app is still tracking. A stage only changes when a later ingestion still supports it.
        </p>
      </header>
      <div className="flex flex-wrap gap-2">
        {["all", ...stages].map((item) => (
          <Link key={item} href={`/narratives?stage=${item}`} className={`pill ${stage === item ? "mint" : ""}`}>
            {item === "all" ? "All stages" : stageLabel(item)}
            <span className="num ml-1">{item === "all" ? allRows.length : allRows.filter((row) => row.lifecycle_stage === item).length}</span>
          </Link>
        ))}
      </div>
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_240px]">
      <div className="panel p-4">
        <h2 className="text-sm font-medium">Lifecycle map</h2>
        <p className="mt-1 text-xs text-[#91a09f]">A card moves right only when a later run still supports the cluster.</p>
      <div className="mt-4 grid gap-3 lg:grid-cols-5">
        {stages
          .filter((item) => stage === "all" || stage === item)
          .map((item) => {
            const group = rows.filter((row) => row.lifecycle_stage === item);
            return (
              <section key={item} className="panel min-h-40 p-3">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm">{stageLabel(item)}</h2>
                  <span className="num text-xs text-[#91a09f]">{group.length}</span>
                </div>
                <div className="space-y-2">
                  {group.length === 0 ? <p className="text-xs text-[#91a09f]">Nothing stored in this stage.</p> : null}
                  {group.map((row) => (
                    <Link key={row.id} href={`/narratives/${row.id}`} className="block rounded-xl border border-[#273238] bg-[#10161a] p-3">
                      <p className="text-sm font-medium leading-5">{row.proposed_label}</p>
                      <p className="mt-1 text-[11px] uppercase tracking-wide text-[#b9a2ff]">{row.classification_status}</p>
                      <p className="num mt-2 text-[11px] text-[#91a09f]">
                        {row.asset_count} assets · breadth {row.current_breadth?.toFixed(0) ?? "—"} · {formatUsd(row.current_liquidity)}
                      </p>
                      <p className="mt-1 text-[11px] text-[#91a09f]">Updated {formatTime(row.last_detected_at)}</p>
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
      </div>
      </div>
      <aside className="panel space-y-3 p-4">
        <h2 className="text-sm font-medium">Stage health</h2>
        {stages.map((item) => {
          const count = allRows.filter((row) => row.lifecycle_stage === item).length;
          return (
            <div key={item}>
              <div className="flex justify-between text-sm">
                <span>{stageLabel(item)}</span>
                <span className="num">{count}</span>
              </div>
              <div className="meter">
                <span style={{ width: `${allRows.length ? (count / allRows.length) * 100 : 0}%` }} />
              </div>
            </div>
          );
        })}
        <p className="text-xs leading-5 text-[#91a09f]">Birth cannot jump to Expansion in one snapshot. Emergence needs a second detection.</p>
      </aside>
      </div>
    </div>
  );
}
