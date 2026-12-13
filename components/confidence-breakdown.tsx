import { CONFIDENCE_WEIGHTS, type ConfidenceInput } from "@/lib/engine/math";

const MEANING: Record<string, { measures: string; rule: string }> = {
  dataQuality: {
    measures: "How many of the 10 features each member actually has from CoinGecko.",
    rule: "Mean member completeness, 0–100.",
  },
  breadth: {
    measures: "How many assets are in the cluster and how evenly liquidity is spread.",
    rule: "min(members, 8) ÷ 8 × 55 + (1 − liquidity HHI) × 45.",
  },
  persistence: {
    measures: "Whether later ingestion runs found the same cluster again.",
    rule: "18 + 22 for each additional detection.",
  },
  agreement: {
    measures: "How similar the members' standardized feature vectors are.",
    rule: "Mean pairwise cosine × 100.",
  },
  metadata: {
    measures: "Whether CoinGecko metadata points to one shared category.",
    rule: "Share of members in the leading category × 100 (35 when none is listed).",
  },
};

export type ConfidenceSource = {
  confidence: number | null;
  inputs: ConfidenceInput[] | null;
  dataQuality: number | null;
  breadth: number | null;
  persistence: number | null;
  meanCosine: number | null;
};

function rows(source: ConfidenceSource): { items: Array<ConfidenceInput & { stored: boolean }>; complete: boolean } {
  if (source.inputs && source.inputs.length > 0) {
    return { items: source.inputs.map((item) => ({ ...item, stored: true })), complete: true };
  }
  const w = CONFIDENCE_WEIGHTS;
  const known: Array<ConfidenceInput & { stored: boolean }> = [
    { key: "dataQuality", label: "Data completeness", value: source.dataQuality ?? 0, weight: w.dataQuality, stored: true },
    { key: "breadth", label: "Breadth", value: source.breadth ?? 0, weight: w.breadth, stored: true },
    { key: "persistence", label: "Persistence", value: source.persistence ?? 0, weight: w.persistence, stored: true },
    {
      key: "agreement",
      label: "Feature agreement",
      value: source.meanCosine === null ? 40 : source.meanCosine * 100,
      weight: w.agreement,
      stored: true,
    },
  ];
  const partial = known.reduce((sum, item) => sum + item.value * item.weight, 0);
  const implied = source.confidence === null ? 0 : Math.max(0, Math.min(100, (source.confidence - partial) / w.metadata));
  known.push({ key: "metadata", label: "Metadata agreement", value: implied, weight: w.metadata, stored: false });
  return { items: known, complete: false };
}

export function ConfidenceBreakdown({ source, compact = false }: { source: ConfidenceSource; compact?: boolean }) {
  const { items, complete } = rows(source);
  const total = items.reduce((sum, item) => sum + item.value * item.weight, 0);
  const score = source.confidence === null ? null : Math.round(source.confidence);

  return (
    <section className="panel p-5 sm:p-6" id="confidence">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <p className="kicker">How the confidence score is calculated</p>
          <h2 className="mt-1 text-xl font-medium">
            {score === null ? "No score yet" : `${score} / 100 is an evidence-quality score`}
          </h2>
          <p className="mt-2 text-sm leading-6 text-[#c5d0ce]">
            It measures how complete and internally consistent the evidence for this cluster is. It is not a probability of success, and {score ?? "the score"} does not
            mean a {score ?? "—"}% chance that prices rise. Price direction is not an input.
          </p>
        </div>
        <span className="pill violet">Not a probability</span>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="compact-table">
          <thead>
            <tr>
              <th>Input</th>
              {compact ? null : <th>What it measures</th>}
              <th>Formula</th>
              <th className="text-right">Value</th>
              <th className="text-right">Weight</th>
              <th className="text-right">Points</th>
              <th className="w-32" />
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const points = item.value * item.weight;
              const max = item.weight * 100;
              return (
                <tr key={item.key}>
                  <td className="whitespace-nowrap">
                    {item.label}
                    {item.stored ? null : <div className="text-[10px] text-[#f3bd69]">implied, not stored</div>}
                  </td>
                  {compact ? null : <td className="text-[#91a09f]">{MEANING[item.key]?.measures}</td>}
                  <td className="text-[#91a09f]">{MEANING[item.key]?.rule}</td>
                  <td className="num text-right">{item.value.toFixed(1)}</td>
                  <td className="num text-right">× {item.weight.toFixed(2)}</td>
                  <td className="num text-right text-[#8be4b4]">{points.toFixed(1)}</td>
                  <td>
                    <div className="h-1.5 w-full rounded-full bg-[#1b2328]" title={`${points.toFixed(1)} of ${max.toFixed(0)} possible points`}>
                      <div className="h-1.5 rounded-full bg-[#8be4b4]" style={{ width: `${Math.min(100, (points / max) * 100)}%` }} />
                    </div>
                  </td>
                </tr>
              );
            })}
            <tr>
              <td className="font-medium">Total</td>
              {compact ? null : <td />}
              <td className="text-[#91a09f]">Sum of points, clamped to 0–100</td>
              <td />
              <td className="num text-right">1.00</td>
              <td className="num text-right font-medium text-[#f0f5f3]">{total.toFixed(1)}</td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[11px] leading-5 text-[#91a09f]">
        {complete
          ? "Every value above is stored with the discovery. The engine computes the score, and the AI brief cannot change it."
          : "This discovery was stored before input values were saved. Four inputs are stored; metadata agreement is back-solved from the stored total. New ingestion runs store all five."}{" "}
        Momentum and novelty are reported separately and are not part of confidence.
      </p>
    </section>
  );
}
