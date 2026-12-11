import Link from "next/link";
import { notFound } from "next/navigation";
import { ActivityChart } from "@/components/charts";
import { getNarrative } from "@/lib/db/read";
import { formatTime, formatUsd, stageLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function NarrativeDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = getNarrative(id);
  if (!data) notFound();
  const narrative = data.narrative as {
    proposed_label: string;
    description: string | null;
    classification_status: string;
    lifecycle_stage: string;
    current_confidence: number | null;
    current_breadth: number | null;
    current_momentum: number | null;
    first_detected_at: string;
    metadata: string | null;
  };
  const metadata = narrative.metadata ? (JSON.parse(narrative.metadata) as { contradictory?: string[] }) : {};
  const assets = data.assets as Array<{
    id: string;
    symbol: string;
    name: string;
    token_address: string;
    membership_status: string;
    membership_reason: string | null;
    first_associated_at: string;
    price_usd: number | null;
    volume_usd: number | null;
    liquidity_usd: number | null;
    observed_at: string | null;
  }>;
  const snapshots = data.snapshots as Array<{
    id: string;
    snapshot_at: string;
    lifecycle_stage: string;
    breadth: number | null;
    momentum: number | null;
    volume: number | null;
    liquidity: number | null;
    evidence: string | null;
  }>;

  return (
    <div className="space-y-6">
      <header>
        <p className="kicker">{narrative.classification_status}</p>
        <h1 className="mt-2 text-3xl font-medium">{narrative.proposed_label}</h1>
        <p className="mt-3 max-w-3xl text-sm text-[#91a09f]">{narrative.description}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <span className="pill mint">{stageLabel(narrative.lifecycle_stage)}</span>
          <span className="pill">Confidence {narrative.current_confidence?.toFixed(0) ?? "—"}</span>
          <span className="pill">Since {formatTime(narrative.first_detected_at)}</span>
        </div>
      </header>
      <section className="panel overflow-x-auto p-5">
        <h2 className="text-sm font-medium">Lifecycle flow</h2>
        <p className="mt-1 text-xs text-[#91a09f]">Each node is a stored snapshot. The line is time, not a forecast.</p>
        <div className="mt-4 flex gap-3 overflow-x-auto pb-2">
          {snapshots.map((snapshot, index) => {
            const reason = snapshot.evidence ? (JSON.parse(snapshot.evidence) as { reason?: string }).reason : "";
            return (
              <div key={snapshot.id} className="flex items-stretch gap-3">
                <article className="w-56 shrink-0 rounded-2xl border border-[#273238] bg-[#10161a] p-3">
                  <span className="pill mint">{stageLabel(snapshot.lifecycle_stage)}</span>
                  <p className="num mt-2 text-xs text-[#91a09f]">{formatTime(snapshot.snapshot_at)}</p>
                  <p className="mt-2 text-sm">Breadth {snapshot.breadth?.toFixed(0) ?? "—"}</p>
                  <p className="text-sm text-[#91a09f]">Momentum {snapshot.momentum?.toFixed(0) ?? "—"}</p>
                  <p className="text-sm text-[#91a09f]">Liquidity {formatUsd(snapshot.liquidity)}</p>
                  <p className="mt-2 text-xs leading-5 text-[#91a09f]">{reason}</p>
                </article>
                {index < snapshots.length - 1 ? <span className="self-center text-[#8be4b4]">→</span> : null}
              </div>
            );
          })}
        </div>
      </section>
      <section className="panel overflow-x-auto">
        <table>
          <thead>
            <tr>
              <th>Asset</th>
              <th>Status</th>
              <th>Price</th>
              <th>Volume</th>
              <th>Liquidity</th>
              <th>Joined</th>
            </tr>
          </thead>
          <tbody>
            {assets.map((asset) => (
              <tr key={asset.id}>
                <td>
                  <strong>{asset.symbol}</strong>
                  <div className="text-xs text-[#91a09f]">{asset.name}</div>
                </td>
                <td>{asset.membership_status}</td>
                <td className="num">{formatUsd(asset.price_usd)}</td>
                <td className="num">{formatUsd(asset.volume_usd)}</td>
                <td className="num">{formatUsd(asset.liquidity_usd)}</td>
                <td className="text-xs text-[#91a09f]">{formatTime(asset.first_associated_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="panel p-5">
        <h2 className="text-lg">Liquidity across snapshots</h2>
        <p className="mb-2 mt-1 text-xs text-[#91a09f]">Each point is a stored lifecycle snapshot, not a fabricated history.</p>
        <ActivityChart
          data={snapshots.map((snapshot, index) => ({
            symbol: `#${index + 1}`,
            volumeAcceleration: snapshot.liquidity ? snapshot.liquidity / 1000 : null,
          }))}
        />
        <p className="text-xs text-[#91a09f]">Bars show snapshot liquidity in thousands of USD, labeled by snapshot order.</p>
      </section>
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="panel p-5">
          <h2 className="text-lg">Lifecycle timeline</h2>
          <ol className="mt-3 space-y-3 text-sm">
            {snapshots.map((snapshot) => {
              const reason = snapshot.evidence ? (JSON.parse(snapshot.evidence) as { reason?: string }).reason : "";
              return (
                <li key={snapshot.id}>
                  <span className="pill">{stageLabel(snapshot.lifecycle_stage)}</span>
                  <span className="num ml-2 text-[#91a09f]">{formatTime(snapshot.snapshot_at)}</span>
                  <p className="text-[#91a09f]">Breadth {snapshot.breadth?.toFixed(0) ?? "—"} · momentum {snapshot.momentum?.toFixed(0) ?? "—"} · volume {formatUsd(snapshot.volume)}</p>
                  <p className="text-[#91a09f]">{reason}</p>
                </li>
              );
            })}
          </ol>
        </div>
        <div className="panel p-5">
          <h2 className="text-lg">Contradictions and research</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-[#f3bd69]">
            {(metadata.contradictory ?? ["No contradictory metadata was stored."]).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          {data.discoveryId ? (
            <Link className="mt-4 inline-block text-sm text-[#8be4b4]" href={`/discoveries/${data.discoveryId}`}>
              Latest discovery evidence
            </Link>
          ) : null}
          <p className="mt-4 text-xs text-[#91a09f]">Membership changes are the active and inactive rows in the table above.</p>
        </div>
      </section>
    </div>
  );
}
