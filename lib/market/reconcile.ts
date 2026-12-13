export type CandlePrint = {
  candle_at: string;
  open?: number | null;
  close: number | null;
};

export type ReturnCheck = {
  reported: number | null;
  recomputed: number | null;
  basePrice: number | null;
  baseAt: string | null;
  lastClose: number | null;
  snapshotGap: number | null;
  method: string;
  status: "agrees" | "near" | "diverges" | "unchecked";
};

const AGREE = 0.08;
const NEAR = 0.25;

function positive(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function reconcileReturn(input: {
  reported: number | null;
  snapshotPrice: number | null;
  observedAt: string | null;
  poolCreatedAt: string | null;
  candles: CandlePrint[];
}): ReturnCheck {
  const empty = (method: string): ReturnCheck => ({
    reported: input.reported,
    recomputed: null,
    basePrice: null,
    baseAt: null,
    lastClose: null,
    snapshotGap: null,
    method,
    status: "unchecked",
  });

  const prints = input.candles
    .filter((candle) => positive(candle.close) && Number.isFinite(Date.parse(candle.candle_at)))
    .sort((a, b) => Date.parse(a.candle_at) - Date.parse(b.candle_at));
  if (!positive(input.snapshotPrice) || prints.length === 0) {
    return empty("No snapshot price or hourly candles are stored for this asset.");
  }

  const observed = input.observedAt ? Date.parse(input.observedAt) : Date.parse(prints[prints.length - 1].candle_at);
  const last = [...prints].reverse().find((candle) => Date.parse(candle.candle_at) <= observed) ?? prints[prints.length - 1];
  const lastClose = last.close as number;
  const snapshotGap = (input.snapshotPrice - lastClose) / lastClose;

  const ageHours = input.poolCreatedAt ? (observed - Date.parse(input.poolCreatedAt)) / 36e5 : null;
  const young = ageHours !== null && Number.isFinite(ageHours) && ageHours >= 0 && ageHours < 24;
  const first = prints[0];
  const firstOpen = positive(first.open) ? first.open : null;

  let basePrice: number | null = null;
  let baseAt: string | null = null;
  let method = "";
  if (young) {
    basePrice = firstOpen ?? (positive(first.close) ? first.close : null);
    baseAt = first.candle_at;
    method = firstOpen
      ? "Pool is under 24h old, so the base is the first hourly open, compared with the snapshot price."
      : "Pool is under 24h old. The first hourly open is missing, so the base is the first hourly close.";
  } else {
    const cutoff = observed - 24 * 36e5;
    const prior = [...prints].reverse().find((candle) => Date.parse(candle.candle_at) <= cutoff);
    if (!prior) {
      return {
        ...empty("Hourly candles do not reach 24 hours before the snapshot, so the reported return cannot be recomputed."),
        lastClose,
        snapshotGap,
      };
    }
    basePrice = prior.close as number;
    baseAt = prior.candle_at;
    method = "Base is the hourly close at or just before 24 hours prior to the snapshot.";
  }

  if (!positive(basePrice)) return { ...empty(method), lastClose, snapshotGap };
  const recomputed = input.snapshotPrice / basePrice - 1;
  let status: ReturnCheck["status"] = "diverges";
  if (input.reported === null || !Number.isFinite(input.reported)) status = "unchecked";
  else {
    const gap = Math.abs(1 + input.reported - (1 + recomputed)) / Math.abs(1 + recomputed);
    if (gap <= AGREE) status = "agrees";
    else if (gap <= NEAR) status = "near";
  }

  return { reported: input.reported, recomputed, basePrice, baseAt, lastClose, snapshotGap, method, status };
}
