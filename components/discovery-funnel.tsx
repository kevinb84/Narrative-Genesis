import { CONFIG } from "@/lib/config";
import { formatUsd } from "@/lib/format";

export type FunnelCoverage = {
  universe?: string;
  rawPools?: number;
  eligibleAssets?: number;
  screen?: { lowLiquidity: number; lowVolume: number; noPrice: number; duplicateToken: number };
  anomalyThreshold?: number;
  anomalies?: number;
  acceptedClusters?: number;
  rejected?: Array<{ reason?: string; memberIds?: string[] }> | number;
};

export function DiscoveryFunnel({
  coverage,
  leadMembers,
  leadTitle,
  storedAssets,
}: {
  coverage: FunnelCoverage;
  leadMembers: number;
  leadTitle: string | null;
  storedAssets: number;
}) {
  const rejected = Array.isArray(coverage.rejected) ? coverage.rejected : [];
  const rejectedCount = Array.isArray(coverage.rejected) ? coverage.rejected.length : (coverage.rejected ?? 0);
  const raw = coverage.rawPools ?? null;
  const eligible = coverage.eligibleAssets ?? null;
  const screen = coverage.screen;
  const excluded = raw !== null && eligible !== null ? raw - eligible : null;

  const steps: Array<{ value: string; label: string; rule: string; detail?: string }> = [
    {
      value: raw === null ? "—" : String(raw),
      label: "Pools read",
      rule: "CoinGecko Solana trending pools (page 1) plus new pools (page 1). Pairs where both sides are SOL, USDC, or USDT are dropped.",
    },
    {
      value: eligible === null ? "—" : String(eligible),
      label: "Eligible assets",
      rule: `Liquidity ≥ ${formatUsd(CONFIG.minLiquidityUsd)}, 24h volume ≥ ${formatUsd(CONFIG.minVolume24hUsd)}, a positive price, and one pool per token (the deepest).`,
      detail: screen
        ? `${excluded ?? "—"} excluded: ${screen.lowLiquidity} thin liquidity · ${screen.lowVolume} low volume · ${screen.noPrice} no price · ${screen.duplicateToken} duplicate pools of the same token`
        : excluded !== null
          ? `${excluded} excluded by these rules`
          : undefined,
    },
    {
      value: coverage.anomalies === undefined ? "—" : String(coverage.anomalies),
      label: "Unusual assets",
      rule: `At least one feature at |robust z| ≥ ${coverage.anomalyThreshold ?? CONFIG.anomalyZ} versus the eligible set. Only these can seed a cluster. z is clipped at ±${CONFIG.robustZClip}.`,
    },
    {
      value: coverage.acceptedClusters === undefined ? "—" : String(coverage.acceptedClusters),
      label: "Accepted clusters",
      rule: `Members link at cosine ≥ ${CONFIG.minCosine} on ≥ ${CONFIG.minFeatureOverlap} shared features. At least ${CONFIG.minClusterSize} members, at most ${Math.round(CONFIG.maxUniverseShare * 100)}% of the eligible set, and no pool above ${Math.round(CONFIG.maxMemberLiquidityShare * 100)}% of cluster liquidity.`,
      detail: `${rejectedCount} rejected in this run${rejected.length ? `: ${[...new Set(rejected.map((item) => item.reason).filter(Boolean))].join(" ")}` : ""}`,
    },
    {
      value: String(leadMembers),
      label: "Lead cluster members",
      rule: leadTitle
        ? `${leadTitle}. Unusual assets that do not reach the similarity threshold stay outside the cluster and appear under “Unusual assets outside a cluster”.`
        : "No cluster has passed every rule yet.",
    },
  ];

  return (
    <section className="panel p-5 sm:p-6" id="eligibility">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <p className="kicker">Asset eligibility and discovery</p>
          <h2 className="mt-1 text-xl font-medium">From {raw ?? "—"} pools to {leadMembers} cluster members</h2>
          <p className="mt-2 text-sm leading-6 text-[#c5d0ce]">
            Each ingestion run applies the same deterministic rules. A small cluster is the expected result: most assets move independently, and only those with a
            shared, unusual feature profile are grouped.
          </p>
        </div>
        <span className="pill">Latest run</span>
      </div>
      <ol className="mt-5 grid gap-2 lg:grid-cols-5">
        {steps.map((step, index) => (
          <li key={step.label} className="relative rounded-xl border border-[#273238] bg-[#0b1014] p-4">
            <p className="text-[10px] uppercase tracking-[0.14em] text-[#91a09f]">Step {index + 1}</p>
            <p className="num mt-1 text-3xl font-medium text-[#f0f5f3]">{step.value}</p>
            <p className="text-sm font-medium text-[#8be4b4]">{step.label}</p>
            <p className="mt-2 text-[11px] leading-5 text-[#91a09f]">{step.rule}</p>
            {step.detail ? <p className="mt-2 text-[11px] leading-5 text-[#f3bd69]">{step.detail}</p> : null}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[11px] leading-5 text-[#91a09f]">
        {`The database holds ${storedAssets} assets in total because the trending and new-pool lists change between runs. Counts above describe the latest run only.`}
      </p>
    </section>
  );
}
