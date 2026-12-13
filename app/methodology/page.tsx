import { CONFIG, FEATURE_VERSION, METHODOLOGY_VERSION, PROMPT_VERSION } from "@/lib/config";
import { ROTATION_METHOD } from "@/lib/rotation/analyze";

export const dynamic = "force-dynamic";

export default function MethodologyPage() {
  return (
    <article className="max-w-3xl space-y-8 text-sm leading-6 text-[#c5d0ce]">
      <header>
        <p className="kicker">Methodology {METHODOLOGY_VERSION}</p>
        <h1 className="mt-2 text-3xl font-medium text-[#f0f5f3]">How a discovery is produced</h1>
        <p className="mt-3">
          The quantitative engine is deterministic. The AI research agent may explain a stored result. It does not create the result, and it does not change scores.
        </p>
      </header>
      <section>
        <h2 className="text-lg text-[#f0f5f3]">Data</h2>
        <p className="mt-2">
          Solana pools come from CoinGecko on-chain trending pools and new pools, page 1, with base token, quote token, and DEX included.
          An asset must have at least ${CONFIG.minLiquidityUsd.toLocaleString()} liquidity, ${CONFIG.minVolume24hUsd.toLocaleString()} of 24h volume, and a positive price.
          SOL, wSOL, USDC, and USDT are quote assets, not cluster members. Snapshot time is the retrieval time. Candle time is the exchange candle timestamp.
          Data is read in ingestion runs, not streamed. The status reads Fresh when the last completed run finished within {CONFIG.staleAfterMinutes} minutes and Stale after that.
        </p>
      </section>
      <section>
        <h2 className="text-lg text-[#f0f5f3]">Features · version {FEATURE_VERSION}</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Return = price change percentage ÷ 100 for 1h, 6h, and 24h. Missing windows stay empty.</li>
          <li>4h and 7d returns are computed from hourly closes only when enough candles exist.</li>
          <li>Volume acceleration = 1h volume / (24h volume / 24). The result is empty when the hourly baseline is under $1.</li>
          <li>Liquidity change uses the previous stored snapshot. It is empty on the first observation.</li>
          <li>Relative strength = asset 24h return minus the median 24h return of the eligible universe.</li>
          <li>Robust z = 0.6745 × (value − median) / MAD, clipped to ±{CONFIG.robustZClip}. Missing coordinates are skipped, never treated as zero.</li>
        </ul>
      </section>
      <section id="outliers">
        <h2 className="text-lg text-[#f0f5f3]">Return windows and outliers</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>
            The 24h return is CoinGecko&apos;s pool price change. When a pool is younger than 24 hours, that figure runs from the pool&apos;s first trade, so the interface marks it
            “since launch” with the pool age taken from <code>pool_created_at</code>.
          </li>
          <li>
            Extreme returns stay in the data exactly as reported. The median and MAD do not move with one outlier, and the ±{CONFIG.robustZClip} clip caps its influence on similarity and
            momentum.
          </li>
          <li>Candle timestamps are UTC hour starts from CoinGecko. The hour still open at ingestion is excluded from the volume acceleration chart.</li>
        </ul>
      </section>
      <section>
        <h2 className="text-lg text-[#f0f5f3]">Anomalies and clusters</h2>
        <p className="mt-2">
          An asset is anomalous when any watched robust z reaches ±{CONFIG.anomalyZ} against the eligible universe, not against the whole crypto market.
          Anomalous assets are connected when cosine similarity is at least {CONFIG.minCosine} on at least {CONFIG.minFeatureOverlap} shared features.
          A component needs {CONFIG.minClusterSize} assets. It is rejected if one pool holds more than {Math.round(CONFIG.maxMemberLiquidityShare * 100)}% of liquidity, or if it covers more than {Math.round(CONFIG.maxUniverseShare * 100)}% of an eligible set of 8 or more assets.
        </p>
      </section>
      <section>
        <h2 className="text-lg text-[#f0f5f3]">Labels, scores, lifecycle</h2>
        <p className="mt-2">
          A hypothesis label requires the same CoinGecko category, or the same theme keyword, on at least 60% of members. Otherwise the title is “Unclassified Solana market cluster”.
          Scores are 0–100 evidence indicators. Persistence starts low and rises only when a later run matches the narrative at Jaccard 0.4 or higher.
          Confidence = 0.30 × data completeness + 0.22 × breadth + 0.18 × persistence + 0.18 × feature agreement (mean pairwise cosine × 100) + 0.12 × metadata agreement.
          It grades the evidence. It is not a probability of success, and price direction is not an input.
          Lifecycle begins at Birth. Emergence requires a second detection. Expansion requires a third detection, five members, and sustained breadth and momentum. A single noisy snapshot cannot skip a stage.
        </p>
      </section>
      <section>
        <h2 className="text-lg text-[#f0f5f3]">Narrative rotation</h2>
        <p className="mt-2">
          Method {ROTATION_METHOD}. Rotation reads lifecycle snapshots already written at ingestion. It does not call CoinGecko again and it does not invent a second history.
          A narrative&apos;s volume is the sum of member 24h pool volume at that run. Liquidity is the sum of member pool liquidity. Share is that sum divided by the same field across narratives snapshotted in the run. The denominator is tracked narratives, not the Solana market.
          Change versus the first stored snapshot is shown whenever two snapshots exist. A week-over-week figure is shown only when some snapshot falls within 36 hours of seven days before the latest run. Seven-day and 30-day retention stay blank until the stored span actually covers those windows.
          A 15% move in volume or liquidity is the activity threshold. If the two fields disagree, the reading is mixed. Emerging means a birth or emergence cluster that is gaining on that threshold, with at least three members. A single snapshot is a first observation, not an emerging narrative. A narrative is concentrated, and is not called rotation, when one active member holds more than 75% of the cluster&apos;s latest stored liquidity.
          Market-cap share is included only when a positive cap is stored for at least half of the active members. A blank heatmap cell means that narrative was not snapshotted in that run. It is not zero and it is not evidence the tokens disappeared.
          The model reading may only restate this brief. A reading that introduces a number absent from the brief is discarded.
        </p>
      </section>
      <section>
        <h2 className="text-lg text-[#f0f5f3]">History and AI</h2>
        <p className="mt-2">
          Historical analogues are earlier clusters stored by this application, compared by cosine similarity of feature centroids. If none exist, the product says coverage is insufficient. That is a real result, not a missing feature.
          Prompt version {PROMPT_VERSION}. Model text is validated as JSON and discarded if the shape is wrong. Supporting numbers shown in the interface come from the database.
        </p>
      </section>
      <section>
        <h2 className="text-lg text-[#f0f5f3]">Solana receipts</h2>
        <p className="mt-2">
          A receipt is a Memo Program transaction containing the report id and the SHA-256 of a canonical JSON document. The wallet owner signs it. Verification recomputes the hash, reads the memo, and checks the transaction on the network named in the interface. Devnet is never presented as mainnet.
        </p>
      </section>
      <section>
        <h2 className="text-lg text-[#f0f5f3]">Limits</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Without an API key, network list and megafilter return 401. The free on-chain pool routes are rate limited.</li>
          <li>New Solana pools often have less than seven days of candles, so 7-day returns are frequently unavailable.</li>
          <li>This is not a forecast, not a complete history of failed tokens, and not investment advice.</li>
        </ul>
      </section>
    </article>
  );
}
