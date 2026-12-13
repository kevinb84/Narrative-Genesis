"use client";

import { createContext, useContext, useEffect, useSyncExternalStore } from "react";
import { FRESH_MINUTES, formatAgo, freshness } from "@/lib/format";

type Run = { finishedAt: string | null; status: string | null };

const RenderedAtContext = createContext(0);

export function FreshnessClock({ renderedAt, children }: { renderedAt: number; children: React.ReactNode }) {
  return <RenderedAtContext.Provider value={renderedAt}>{children}</RenderedAtContext.Provider>;
}

let clientNow: number | null = null;
const clockListeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function subscribeClock(listener: () => void) {
  clockListeners.add(listener);
  if (!timer) {
    timer = setInterval(() => {
      clientNow = Date.now();
      clockListeners.forEach((notify) => notify());
    }, 15_000);
  }
  return () => {
    clockListeners.delete(listener);
    if (clockListeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
      clientNow = null;
    }
  };
}

function useNow() {
  const renderedAt = useContext(RenderedAtContext);
  return useSyncExternalStore(
    subscribeClock,
    () => clientNow ?? renderedAt,
    () => renderedAt,
  );
}

let sharedRun: Run | null = null;
const runListeners = new Set<() => void>();

function subscribeRun(listener: () => void) {
  runListeners.add(listener);
  return () => runListeners.delete(listener);
}

function newer(current: Run | null, next: Run): boolean {
  if (!current?.finishedAt) return Boolean(next.finishedAt);
  if (!next.finishedAt) return false;
  return Date.parse(next.finishedAt) > Date.parse(current.finishedAt);
}

function useRun(own: Run): Run {
  const shared = useSyncExternalStore(subscribeRun, () => sharedRun, () => null);
  useEffect(() => {
    if (newer(sharedRun, own)) {
      sharedRun = own;
      runListeners.forEach((notify) => notify());
    }
  }, [own.finishedAt, own.status]);
  return shared && !newer(shared, own) ? shared : own;
}

const TONE = { fresh: "mint", stale: "amber", failed: "rose", empty: "amber" } as const;
const RULE = `Fresh means the last CoinGecko ingestion finished within ${FRESH_MINUTES} minutes. It is not a streaming feed.`;

export function FreshnessPill({ finishedAt, status }: Run) {
  const run = useRun({ finishedAt, status });
  const state = freshness(run.finishedAt, run.status, useNow());
  return (
    <span className={`pill ${TONE[state.state]}`} title={RULE}>
      {state.label}
    </span>
  );
}

export function UpdatedAgo({ finishedAt, status }: Run) {
  const run = useRun({ finishedAt, status });
  return <span>{formatAgo(run.finishedAt, useNow())}</span>;
}

export function FreshnessIndicator({ finishedAt, status }: Run) {
  const run = useRun({ finishedAt, status });
  const now = useNow();
  const state = freshness(run.finishedAt, run.status, now);
  const label =
    state.state === "fresh"
      ? "Fresh discovery"
      : state.state === "failed"
        ? "Last read failed"
        : state.state === "empty"
          ? "No ingestion yet"
          : "Stored discovery · stale";
  return (
    <p className={`live-indicator ${state.state === "fresh" ? "on" : ""}`} title={RULE}>
      <span className="live-dot" />
      {label}
      <span className="text-[#91a09f]">· updated {formatAgo(run.finishedAt, now)}</span>
    </p>
  );
}
