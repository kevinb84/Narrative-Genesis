import { PROMPT_VERSION } from "@/lib/config";
import { get, parseJson, run } from "@/lib/db";
import { reportFingerprint, type CanonicalReport } from "@/lib/solana/hash";

type AiDraft = {
  summary: string;
  interpretation: string;
  alternative_explanations: string[];
  confidence_explanation: string;
  speculative_label: string | null;
};

export async function generateAiReport(discoveryId: string): Promise<{ ok: true; reportId: string } | { ok: false; error: string }> {
  const key = process.env.OPENROUTER_API_KEY || process.env.AI_API_KEY;
  if (!key) {
    return { ok: false, error: "No OpenRouter key is configured. The evidence brief is still available." };
  }
  const discovery = get<{
    id: string;
    narrative_id: string | null;
    title: string;
    description: string | null;
    evidence: string;
    limitations: string;
    novelty_score: number | null;
    momentum_score: number | null;
    breadth_score: number | null;
    persistence_score: number | null;
    confidence_score: number | null;
    methodology_version: string;
  }>(`SELECT * FROM discoveries WHERE id = ?`, [discoveryId]);
  if (!discovery) return { ok: false, error: "Discovery not found." };

  const evidence = parseJson<Record<string, unknown>>(discovery.evidence, {});
  const payload = {
    title: discovery.title,
    description: discovery.description,
    scores: {
      novelty: discovery.novelty_score,
      momentum: discovery.momentum_score,
      breadth: discovery.breadth_score,
      persistence: discovery.persistence_score,
      confidence: discovery.confidence_score,
    },
    evidence,
    limitations: parseJson(discovery.limitations, []),
  };

  const model = openRouterModel(process.env.AI_MODEL);
  let draft: AiDraft | null = null;
  let lastError = "The model response failed validation.";
  for (let attempt = 0; attempt < 2 && !draft; attempt += 1) {
    try {
      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          authorization: `Bearer ${key}`,
          "content-type": "application/json",
          "http-referer": process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
          "x-title": "Narrative Genesis",
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content:
                "You write research interpretations for Narrative Genesis. Use only the JSON payload. Do not invent prices, volumes, tokens, history, or transactions. Do not predict prices. Call labels hypotheses. Return JSON with keys summary, interpretation, alternative_explanations (array of strings), confidence_explanation, speculative_label (string or null).",
            },
            { role: "user", content: JSON.stringify(payload) },
          ],
        }),
      });
      if (!response.ok) {
        lastError = `OpenRouter returned ${response.status}.`;
        continue;
      }
      const body = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const content = body.choices?.[0]?.message?.content;
      if (!content) {
        lastError = "OpenRouter returned an empty response.";
        continue;
      }
      draft = validateDraft(parseModelJson(content));
      if (!draft) lastError = "AI response did not match the required structure.";
    } catch (error) {
      lastError = error instanceof Error ? error.message : "AI request failed.";
    }
  }
  if (!draft) return { ok: false, error: lastError };

  const reportId = crypto.randomUUID();
  const generatedAt = new Date().toISOString();
  const members = Array.isArray(evidence.members) ? evidence.members : [];
  const canonical: CanonicalReport = {
    app: "narrative-genesis",
    methodology_version: discovery.methodology_version,
    prompt_version: PROMPT_VERSION,
    report_id: reportId,
    discovery_id: discovery.id,
    narrative_id: discovery.narrative_id,
    generated_at: generatedAt,
    model,
    summary: draft.summary,
    proposed_label: discovery.title,
    classification_status: "hypothesis",
    scores: payload.scores,
    asset_addresses: members.map((member) => String((member as { address?: string }).address ?? "")),
    supporting_evidence: members,
    contradictory_evidence: evidence.contradictory ?? [],
    historical_context: evidence,
    invalidation_conditions: [
      "Eligible membership falls below 3 assets.",
      "Mean feature cosine falls below 0.62.",
      "Later ingestion rejects the cluster as a universe-wide move.",
    ],
  };
  const finger = reportFingerprint(canonical);
  run(
    `INSERT INTO research_reports (
      id, discovery_id, narrative_id, generated_at, model, prompt_version, summary, supporting_evidence,
      contradictory_evidence, historical_context, invalidation_conditions, confidence_explanation, full_report, content_hash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      reportId,
      discovery.id,
      discovery.narrative_id,
      generatedAt,
      model,
      PROMPT_VERSION,
      draft.summary,
      JSON.stringify(members),
      JSON.stringify(evidence.contradictory ?? []),
      JSON.stringify({ note: "Historical context is taken from stored analogues, not from the model." }),
      JSON.stringify(canonical.invalidation_conditions),
      draft.confidence_explanation,
      JSON.stringify({
        kind: "ai-interpretation",
        canonical,
        interpretation: draft.interpretation,
        alternativeExplanations: draft.alternative_explanations,
        speculativeLabel: draft.speculative_label,
        engineTitle: discovery.title,
        disclaimer: "Quantitative scores were computed by the deterministic engine and were not modified.",
      }),
      finger.sha256,
    ],
  );
  return { ok: true, reportId };
}

function openRouterModel(value: string | undefined): string {
  const model = value?.trim() || "openai/gpt-4o-mini";
  return model.includes("/") ? model : `openai/${model}`;
}

function parseModelJson(content: string): unknown {
  const trimmed = content.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  return JSON.parse(fenced?.[1] ?? trimmed);
}

function validateDraft(value: unknown): AiDraft | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.summary !== "string" || record.summary.trim().length < 20) return null;
  if (typeof record.interpretation !== "string" || record.interpretation.trim().length < 20) return null;
  if (!Array.isArray(record.alternative_explanations)) return null;
  if (!record.alternative_explanations.every((item) => typeof item === "string")) return null;
  if (typeof record.confidence_explanation !== "string") return null;
  const label = record.speculative_label;
  if (!(label === null || typeof label === "string")) return null;
  return {
    summary: record.summary.trim(),
    interpretation: record.interpretation.trim(),
    alternative_explanations: record.alternative_explanations,
    confidence_explanation: record.confidence_explanation.trim(),
    speculative_label: label,
  };
}
