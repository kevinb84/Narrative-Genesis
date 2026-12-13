export function formatUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `$${(value / 1_000).toFixed(1)}k`;
  if (abs >= 1) return `$${value.toFixed(2)}`;
  if (abs >= 0.0001) return `$${value.toPrecision(3)}`;
  return `$${value.toExponential(2)}`;
}

export function formatPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const pct = value * 100;
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(1)}%`;
}

export function formatNumber(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toLocaleString("en-US", { maximumFractionDigits: digits });
}

export function formatAgo(value: string | null | undefined, now = Date.now()): string {
  if (!value) return "not yet";
  const then = Date.parse(value);
  if (Number.isNaN(then)) return "not yet";
  const seconds = Math.max(0, Math.floor((now - then) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  return formatTime(value);
}

export function formatTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  });
}

export const FRESH_MINUTES = 30;

export type Freshness = { state: "fresh" | "stale" | "failed" | "empty"; label: string; ageMinutes: number | null };

export function freshness(finishedAt: string | null | undefined, status: string | null | undefined, now = Date.now()): Freshness {
  if (status === "failed") return { state: "failed", label: "Last read failed", ageMinutes: null };
  if (!finishedAt) return { state: "empty", label: "No data yet", ageMinutes: null };
  const age = (now - Date.parse(finishedAt)) / 60000;
  if (!Number.isFinite(age)) return { state: "empty", label: "No data yet", ageMinutes: null };
  return age <= FRESH_MINUTES
    ? { state: "fresh", label: "Fresh", ageMinutes: age }
    : { state: "stale", label: "Stale", ageMinutes: age };
}

export function poolAgeHours(poolCreatedAt: string | null | undefined, observedAt: string | null | undefined): number | null {
  if (!poolCreatedAt || !observedAt) return null;
  const hours = (Date.parse(observedAt) - Date.parse(poolCreatedAt)) / 36e5;
  return Number.isFinite(hours) && hours >= 0 ? hours : null;
}

export function returnWindowNote(poolCreatedAt: string | null | undefined, observedAt: string | null | undefined): string | null {
  const hours = poolAgeHours(poolCreatedAt, observedAt);
  if (hours === null || hours >= 24) return null;
  return `since launch · pool ${Math.max(1, Math.round(hours))}h old`;
}

export function windowNotes(
  assets: Array<{ symbol: string; pool_created_at: string | null; observed_at: string | null }>,
): Record<string, string> {
  const notes: Record<string, string> = {};
  for (const asset of assets) {
    const note = returnWindowNote(asset.pool_created_at, asset.observed_at);
    if (note) notes[asset.symbol] = note;
  }
  return notes;
}

export function stageLabel(stage: string | null | undefined): string {
  if (!stage) return "Unstaged";
  return stage.slice(0, 1).toUpperCase() + stage.slice(1);
}
