import { createHash } from "node:crypto";
import { memoPayload } from "@/lib/solana/memo";

export { memoPayload };

export function canonicalize(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalize(item)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${canonicalize(record[key])}`)
    .join(",")}}`;
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export type CanonicalReport = {
  app: "narrative-genesis";
  methodology_version: string;
  prompt_version: string;
  report_id: string;
  discovery_id: string;
  narrative_id: string | null;
  generated_at: string;
  model: string;
  summary: string;
  proposed_label: string;
  classification_status: string;
  scores: {
    novelty: number | null;
    momentum: number | null;
    breadth: number | null;
    persistence: number | null;
    confidence: number | null;
  };
  asset_addresses: string[];
  supporting_evidence: unknown;
  contradictory_evidence: unknown;
  historical_context: unknown;
  invalidation_conditions: unknown;
};

export function reportFingerprint(report: CanonicalReport): {
  canonical: string;
  sha256: string;
} {
  const canonical = canonicalize(report);
  return { canonical, sha256: sha256Hex(canonical) };
}
