import { formatPct, formatTime, formatUsd } from "@/lib/format";
import { reconcileReturn, type CandlePrint, type ReturnCheck } from "@/lib/market/reconcile";

export type CheckedAsset = {
  asset_id: string;
  symbol: string;
  return_24h: number | null;
  price_usd: number | null;
  observed_at: string | null;
  pool_created_at: string | null;
};

const STATUS = {
  agrees: { label: "Agrees", tone: "mint" },
  near: { label: "Close", tone: "amber" },
  diverges: { label: "Diverges", tone: "rose" },
  unchecked: { label: "Unchecked", tone: "amber" },
} as const;

function gapLabel(check: ReturnCheck): string {
  if (check.snapshotGap === null) return "—";
  const pct = check.snapshotGap * 100;
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(1)}%`;
}

export function ReturnCheckPanel({ assets, candles }: { assets: CheckedAsset[]; candles: Array<CandlePrint & { asset_id: string }> }) {
  const rows = assets.map((asset) => ({
    asset,
    check: reconcileReturn({
      reported: asset.return_24h,
      snapshotPrice: asset.price_usd,
      observedAt: asset.observed_at,
      poolCreatedAt: asset.pool_created_at,
      candles: candles.filter((candle) => candle.asset_id === asset.asset_id),
    }),
  }));
  const agreed = rows.filter((row) => row.check.status === "agrees").length;
  const checked = rows.filter((row) => row.check.status !== "unchecked").length;

  return (
    <section className="panel p-5 sm:p-6" id="return-check">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <p className="kicker">Data check</p>
          <h2 className="mt-1 text-xl font-medium">
            {checked === 0 ? "Returns could not be recomputed" : `${agreed} of ${rows.length} reported returns agree with the candles`}
          </h2>
          <p className="mt-2 text-sm leading-6 text-[#c5d0ce]">
            CoinGecko&apos;s 24h figure is recomputed here from the hourly candles stored for this cluster. For a pool younger than a day, the base is the first hourly open.
            Agreement means the two price multiples are within 8%. This does not predict what the price does next.
          </p>
        </div>
        <span className={`pill ${agreed === rows.length && rows.length > 0 ? "mint" : "amber"}`}>
          {agreed === rows.length && rows.length > 0 ? "Checked" : "Review"}
        </span>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="compact-table">
          <thead>
            <tr>
              <th>Asset</th>
              <th className="text-right">CoinGecko 24h</th>
              <th className="text-right">From candles</th>
              <th className="text-right">Base</th>
              <th className="text-right">Snapshot vs last close</th>
              <th>Check</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ asset, check }) => (
              <tr key={asset.asset_id}>
                <td>
                  <strong>{asset.symbol}</strong>
                  <div className="text-[10px] text-[#91a09f]">{formatTime(asset.observed_at)}</div>
                </td>
                <td className="num text-right">{formatPct(check.reported)}</td>
                <td className="num text-right">{formatPct(check.recomputed)}</td>
                <td className="num text-right">
                  {formatUsd(check.basePrice)}
                  {check.baseAt ? <div className="text-[10px] font-normal text-[#91a09f]">{formatTime(check.baseAt)}</div> : null}
                </td>
                <td className="num text-right">{gapLabel(check)}</td>
                <td>
                  <span className={`pill ${STATUS[check.status].tone}`}>{STATUS[check.status].label}</span>
                  <div className="mt-1 max-w-xs text-[10px] leading-4 text-[#91a09f]">{check.method}</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
