import fs from "node:fs";
import path from "node:path";
import { CONFIG } from "@/lib/config";
import { log } from "@/lib/log";

function loadLocalEnv() {
  const file = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const index = trimmed.indexOf("=");
    const key = trimmed.slice(0, index);
    if (process.env[key]) continue;
    let value = trimmed.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

loadLocalEnv();

type CacheEntry = { expires: number; body: unknown };

const cache = new Map<string, CacheEntry>();
let queue: Promise<void> = Promise.resolve();
let lastRequestAt = 0;

export class CoinGeckoError extends Error {
  status: number;
  retryable: boolean;

  constructor(message: string, status: number, retryable: boolean) {
    super(message);
    this.status = status;
    this.retryable = retryable;
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function headers(): Record<string, string> {
  const result: Record<string, string> = { accept: "application/json;version=20230302" };
  const key = process.env.COINGECKO_API_KEY;
  if (!key) return result;
  const type = (process.env.COINGECKO_API_KEY_TYPE || "demo").toLowerCase();
  result[type === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key"] = key;
  return result;
}

function coinGeckoBase(): string {
  return (process.env.COINGECKO_API_BASE_URL || "https://api.coingecko.com/api/v3").replace(/\/$/, "");
}

async function execute(url: string): Promise<{ status: number; body: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(url, { headers: headers(), signal: controller.signal, cache: "no-store" });
    const text = await response.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = { raw: text.slice(0, 500) };
    }
    return { status: response.status, body };
  } finally {
    clearTimeout(timer);
  }
}

export async function coinGeckoGet(path: string, ttlMs = 60_000): Promise<unknown> {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  const cached = cache.get(normalized);
  if (cached && cached.expires > Date.now()) return cached.body;

  const run = async () => {
    const gap = process.env.COINGECKO_API_KEY ? 400 : CONFIG.requestGapMs;
    const wait = Math.max(0, lastRequestAt + gap - Date.now());
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();

    const hasKey = Boolean(process.env.COINGECKO_API_KEY);
    const primary = !hasKey && normalized.startsWith("/onchain/")
      ? `https://api.geckoterminal.com/api/v2${normalized.replace(/^\/onchain/, "")}`
      : `${coinGeckoBase()}${normalized}`;
    let attempt = 0;
    let lastError: CoinGeckoError | null = null;
    while (attempt < 2) {
      attempt += 1;
      try {
        const result = await execute(primary);
        if (result.status === 200) {
          cache.set(normalized, { expires: Date.now() + ttlMs, body: result.body });
          return result.body;
        }
        const message = errorMessage(result.body) || `Market data request failed (${result.status})`;
        if (result.status === 401 && normalized.startsWith("/onchain/") && primary.includes("api.coingecko.com")) {
          const fallback = `https://api.geckoterminal.com/api/v2${normalized.replace(/^\/onchain/, "")}`;
          log("warn", "CoinGecko route requires an API key; trying GeckoTerminal mirror", { path: normalized });
          const mirrored = await execute(fallback);
          if (mirrored.status === 200) {
            cache.set(normalized, { expires: Date.now() + ttlMs, body: mirrored.body });
            return mirrored.body;
          }
        }
        const retryable = result.status === 429 || result.status >= 500;
        lastError = new CoinGeckoError(message, result.status, retryable);
        if (!retryable) throw lastError;
        log("warn", "Market data request retry", { path: normalized, status: result.status, attempt });
        await sleep(8_000);
        lastRequestAt = Date.now();
      } catch (error) {
        if (error instanceof CoinGeckoError && !error.retryable) throw error;
        lastError =
          error instanceof CoinGeckoError
            ? error
            : new CoinGeckoError(error instanceof Error ? error.message : "Market data request failed", 0, true);
        if (attempt >= 2) break;
        await sleep(2_000);
      }
    }
    throw lastError ?? new CoinGeckoError("Market data request failed", 0, true);
  };

  const task = queue.then(run, run);
  queue = task.then(
    () => undefined,
    () => undefined,
  );
  return task;
}

function errorMessage(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const status = (body as { status?: { error_message?: string } }).status;
  return status?.error_message ?? null;
}

export function coinGeckoConfigured(): { hasKey: boolean; baseUrl: string; keyType: string } {
  return {
    hasKey: Boolean(process.env.COINGECKO_API_KEY),
    baseUrl: coinGeckoBase(),
    keyType: process.env.COINGECKO_API_KEY_TYPE || "demo",
  };
}
