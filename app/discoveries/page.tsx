import Link from "next/link";
import { all } from "@/lib/db";
import { listDiscoveries } from "@/lib/db/read";
import { formatTime, stageLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

const sorts = [
  ["newest", "Newest"],
  ["novelty", "Highest novelty"],
  ["momentum", "Highest momentum"],
  ["breadth", "Highest breadth"],
  ["confidence", "Highest confidence"],
] as const;

export default async function DiscoveriesPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string; stage?: string; q?: string }>;
}) {
  const params = await searchParams;
  const sort = sorts.some(([id]) => id === params.sort) ? params.sort! : "newest";
  const stage = params.stage ?? "all";
  const q = (params.q ?? "").trim().toLowerCase();
  const matchedNarratives = q
    ? new Set(
        (
          await all<{ narrative_id: string }>(
            `SELECT na.narrative_id FROM narrative_assets na
             JOIN assets a ON a.id = na.asset_id
             WHERE lower(a.symbol) LIKE ? OR lower(a.name) LIKE ?`,
            [`%${q}%`, `%${q}%`],
          )
        ).map((row) => row.narrative_id),
      )
    : null;
  const rows = (await listDiscoveries(sort)).filter((row) => {
    if (stage !== "all" && row.stage !== stage) return false;
    if (!q) return true;
    const text = `${row.title} ${row.description ?? ""}`.toLowerCase();
    return text.includes(q) || (row.narrativeId ? matchedNarratives?.has(row.narrativeId) : false);
  });

  return (
    <div className="space-y-6">
      <header>
        <p className="kicker">Discoveries</p>
        <h1 className="mt-2 text-3xl font-medium">Candidate clusters</h1>
        <p className="mt-2 max-w-2xl text-sm text-[#91a09f]">
          Sorted by {sorts.find(([id]) => id === sort)?.[1].toLowerCase()}.
          {q ? ` Showing matches for “${q}”.` : " Each card is a stored detection, not a trade idea."}
        </p>
      </header>
      <div className="flex flex-wrap gap-2">
        {sorts.map(([id, label]) => (
          <Link key={id} href={`/discoveries?sort=${id}&stage=${stage}${q ? `&q=${encodeURIComponent(q)}` : ""}`} className={`pill ${sort === id ? "mint" : ""}`}>
            {label}
          </Link>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {["all", "birth", "emergence", "expansion", "saturation", "decay"].map((item) => (
          <Link key={item} href={`/discoveries?sort=${sort}&stage=${item}${q ? `&q=${encodeURIComponent(q)}` : ""}`} className={`pill ${stage === item ? "violet" : ""}`}>
            {item === "all" ? "All stages" : stageLabel(item)}
          </Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="panel p-6 text-sm text-[#91a09f]">No discoveries match this filter.</p>
      ) : (
        <div className="grid gap-3">
          {rows.map((row) => (
            <Link key={row.id} href={`/discoveries/${row.id}`} className="panel grid gap-4 p-5 sm:grid-cols-[1.5fr_1fr]">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-medium">{row.title}</h2>
                  <span className="pill">{stageLabel(row.stage)}</span>
                  <span className="pill">{row.classificationStatus ?? "unclassified"}</span>
                </div>
                <p className="mt-2 text-sm text-[#91a09f]">{row.description}</p>
              </div>
              <dl className="num grid grid-cols-2 gap-2 text-sm text-[#91a09f]">
                <div>Assets {row.assetCount}</div>
                <div>Novelty {row.novelty?.toFixed(0) ?? "—"}</div>
                <div>Momentum {row.momentum?.toFixed(0) ?? "—"}</div>
                <div>Confidence {row.confidence?.toFixed(0) ?? "—"}</div>
                <div className="col-span-2">Detected {formatTime(row.detectedAt)}</div>
              </dl>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
