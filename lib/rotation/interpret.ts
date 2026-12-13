import { sha256Hex } from "@/lib/solana/hash";
import type { RotationReport } from "@/lib/rotation/analyze";

const cache = new Map<string, string>();

export async function interpretRotation(report: Pick<RotationReport, "brief" | "coverage" | "method">): Promise<{
  reading: string | null;
  note: string;
}> {
  const key = process.env.OPENROUTER_API_KEY || process.env.AI_API_KEY;
  if (!key) return { reading: null, note: "No model key is configured. The measured brief is the report." };
  const payload = { method: report.method, coverage: report.coverage, brief: report.brief };
  const hash = sha256Hex(JSON.stringify(payload));
  const cached = cache.get(hash);
  if (cached) return { reading: cached, note: "AI reading of the measured brief. It cannot add statistics." };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
        "http-referer": process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
        "x-title": "Narrative Genesis",
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: process.env.AI_MODEL || "openai/gpt-4o-mini",
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You interpret a Narrative Genesis rotation brief. Use only numbers and names that appear in the JSON. If a volume change or liquidity change is a signed percentage, restate that exact figure. Never say there was no change, no movement, or no significant change when a signed percentage is present. Do not predict prices. Do not treat a missing snapshot as a dead token. Return JSON {\"reading\":\"...\"} of at most 120 words.",
          },
          { role: "user", content: JSON.stringify(payload) },
        ],
      }),
    });
    if (!response.ok) return { reading: null, note: `The model request returned ${response.status}. The measured brief is unchanged.` };
    const body = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = body.choices?.[0]?.message?.content ?? "";
    const parsed = JSON.parse(content) as { reading?: string };
    const reading = typeof parsed.reading === "string" ? parsed.reading.trim() : "";
    if (!reading) return { reading: null, note: "The model returned an empty reading." };
    const allowed = new Set(JSON.stringify(payload).match(/\d+(?:\.\d+)?/g) ?? []);
    const used = reading.match(/\d+(?:\.\d+)?/g) ?? [];
    const measuredMove = /volume change [+-]|liquidity change [+-]/.test(JSON.stringify(payload));
    if (used.some((value) => !allowed.has(value))) {
      return { reading: null, note: "The model reading was discarded because it introduced a number that is not in the measured brief." };
    }
    if (measuredMove && /no significant|no change|unchanged activity|no movement/i.test(reading)) {
      return { reading: null, note: "The model reading was discarded because it denied a change that is present in the measured brief." };
    }
    cache.set(hash, reading);
    return { reading, note: "AI reading of the measured brief. It cannot add statistics." };
  } catch {
    return { reading: null, note: "The model reading did not finish. The measured brief is unchanged." };
  } finally {
    clearTimeout(timer);
  }
}
