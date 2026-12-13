import { PROMPT_VERSION } from "@/lib/config";
import { all, asJson, get, parseJson, run } from "@/lib/db";
import { reportFingerprint, type CanonicalReport } from "@/lib/solana/hash";

type DiscoveryRow = {
  id: string;
  narrative_id: string | null;
  title: string;
  description: string | null;
  detection_timestamp: string;
  novelty_score: number | null;
  momentum_score: number | null;
  breadth_score: number | null;
  persistence_score: number | null;
  confidence_score: number | null;
  evidence: string;
  limitations: string;
};

export async function buildDeterministicReport(discoveryId: string): Promise<string | null> {
  const discovery = await get<DiscoveryRow>(`SELECT * FROM discoveries WHERE id = ?`, [discoveryId]);
  if (!discovery) return null;
  const evidence = parseJson<Record<string, unknown>>(discovery.evidence, {});
  const limitations = parseJson<string[]>(discovery.limitations, []);
  const members = Array.isArray(evidence.members) ? evidence.members : [];
  const contradictory = Array.isArray(evidence.contradictory) ? evidence.contradictory : [];
  const analogues = await getAnalogues(discoveryId);
  const summary = [
    discovery.title + ".",
    String(evidence.lifecycleReason ?? "The cluster was detected from stored market features."),
    `${members.length} assets cleared the anomaly and similarity rules in methodology ${String(evidence.methodologyVersion ?? "1.0.0")}.`,
    "This brief restates stored measurements. It is not a price forecast.",
  ].join(" ");

  const generatedAt = new Date().toISOString();
  const existingBrief = await get<{ id: string }>(
    `SELECT id FROM research_reports WHERE discovery_id = ? AND model = 'deterministic-v1' ORDER BY generated_at DESC LIMIT 1`,
    [discoveryId],
  );
  const reportId = existingBrief?.id ?? crypto.randomUUID();

  const canonical: CanonicalReport = {
    app: "narrative-genesis",
    methodology_version: String(evidence.methodologyVersion ?? "1.0.0"),
    prompt_version: PROMPT_VERSION,
    report_id: reportId,
    discovery_id: discovery.id,
    narrative_id: discovery.narrative_id,
    generated_at: generatedAt,
    model: "deterministic-v1",
    summary,
    proposed_label: discovery.title,
    classification_status: discovery.description?.includes("Hypothesis") ? "hypothesis" : "unclassified",
    scores: {
      novelty: discovery.novelty_score,
      momentum: discovery.momentum_score,
      breadth: discovery.breadth_score,
      persistence: discovery.persistence_score,
      confidence: discovery.confidence_score,
    },
    asset_addresses: members.map((member) => String((member as { address?: string }).address ?? "")),
    supporting_evidence: evidence.members ?? [],
    contradictory_evidence: contradictory,
    historical_context: analogues,
    invalidation_conditions: [
      "Eligible membership falls below 3 assets.",
      "Mean feature cosine falls below 0.62.",
      "One pool exceeds 75% of cluster liquidity.",
      "The move is reclassified as universe-wide on a later run.",
      "Required price, volume, or liquidity fields become unavailable.",
    ],
  };
  const finger = reportFingerprint(canonical);
  const full = {
    kind: "evidence-brief",
    canonical,
    summary,
    discoveryExplanation: discovery.description,
    lifecycle: evidence.lifecycleReason ?? null,
    relationship: evidence.relationship ?? null,
    benchmark: evidence.benchmark ?? null,
    sharedMetadata: evidence.sharedMetadata ?? [],
    alternativeExplanations: [
      "The assets can look related because they all trade against SOL in the same short window.",
      "A single liquidity event can move several thin pools without a shared product theme.",
    ],
    limitations,
  };

  const existing = await get<{ id: string }>(`SELECT id FROM research_reports WHERE id = ?`, [reportId]);
  const params = [
    discovery.narrative_id,
    generatedAt,
    summary,
    asJson(evidence.members ?? []),
    asJson(contradictory),
    asJson(analogues),
    asJson(canonical.invalidation_conditions),
    "Confidence is the engine's evidence score, not a model estimate and not a probability.",
    asJson(full),
    finger.sha256,
    reportId,
  ];
  if (existing) {
    await run(
      `UPDATE research_reports SET narrative_id = ?, generated_at = ?, summary = ?, supporting_evidence = ?,
       contradictory_evidence = ?, historical_context = ?, invalidation_conditions = ?, confidence_explanation = ?,
       full_report = ?, content_hash = ? WHERE id = ?`,
      params,
    );
  } else {
    await run(
      `INSERT INTO research_reports (
        id, discovery_id, narrative_id, generated_at, model, prompt_version, summary, supporting_evidence,
        contradictory_evidence, historical_context, invalidation_conditions, confidence_explanation, full_report, content_hash
      ) VALUES (?, ?, ?, ?, 'deterministic-v1', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        reportId,
        discoveryId,
        discovery.narrative_id,
        generatedAt,
        PROMPT_VERSION,
        summary,
        asJson(evidence.members ?? []),
        asJson(contradictory),
        asJson(analogues),
        asJson(canonical.invalidation_conditions),
        "Confidence is the engine's evidence score, not a model estimate and not a probability.",
        asJson(full),
        finger.sha256,
      ],
    );
  }
  return reportId;
}

async function getAnalogues(discoveryId: string) {
  return await all(
    `SELECT historical_narrative_id, similarity_score, outcome, observed_duration, supporting_features, limitations
     FROM historical_analogues WHERE discovery_id = ? ORDER BY similarity_score DESC`,
    [discoveryId],
  );
}
