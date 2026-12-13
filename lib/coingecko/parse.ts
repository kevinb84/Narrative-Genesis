import { CONFIG } from "@/lib/config";
import { finiteNumber } from "@/lib/engine/math";

export type ParsedToken = {
  address: string;
  name: string;
  symbol: string;
  imageUrl: string | null;
  coingeckoCoinId: string | null;
};

export type ParsedPool = {
  poolAddress: string;
  dexName: string | null;
  name: string;
  poolCreatedAt: string | null;
  priceUsd: number | null;
  liquidityUsd: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  volume: Record<string, number | null>;
  priceChange: Record<string, number | null>;
  buys24h: number | null;
  sells24h: number | null;
  transactions24h: number | null;
  asset: ParsedToken;
  quote: ParsedToken | null;
  raw: unknown;
};

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as JsonRecord;
}

function tokenFromIncluded(included: JsonRecord[], id: string | null): ParsedToken | null {
  if (!id) return null;
  const match = included.find((item) => item.type === "token" && item.id === id);
  const attributes = asRecord(match?.attributes);
  if (!attributes) return null;
  const address = typeof attributes.address === "string" ? attributes.address : "";
  if (!address) return null;
  return {
    address,
    name: typeof attributes.name === "string" && attributes.name ? attributes.name : "Unknown",
    symbol: typeof attributes.symbol === "string" && attributes.symbol ? attributes.symbol : "UNKNOWN",
    imageUrl: typeof attributes.image_url === "string" ? attributes.image_url : null,
    coingeckoCoinId:
      typeof attributes.coingecko_coin_id === "string" && attributes.coingecko_coin_id
        ? attributes.coingecko_coin_id
        : null,
  };
}

function windowMap(value: unknown): Record<string, number | null> {
  const record = asRecord(value);
  if (!record) return {};
  const result: Record<string, number | null> = {};
  for (const [key, entry] of Object.entries(record)) {
    result[key] = finiteNumber(entry);
  }
  return result;
}

function isQuote(token: ParsedToken): boolean {
  const symbols: readonly string[] = CONFIG.quoteSymbols;
  const addresses: readonly string[] = CONFIG.quoteAddresses;
  return symbols.includes(token.symbol.toUpperCase()) || addresses.includes(token.address);
}

export function parsePoolList(payload: unknown): ParsedPool[] {
  const root = asRecord(payload);
  const data = Array.isArray(root?.data) ? root.data : [];
  const included: JsonRecord[] = Array.isArray(root?.included)
    ? root.included.flatMap((item) => {
        const record = asRecord(item);
        return record ? [record] : [];
      })
    : [];
  const pools: ParsedPool[] = [];

  for (const item of data) {
    const record = asRecord(item);
    const attributes = asRecord(record?.attributes);
    if (!record || !attributes) continue;
    const poolAddress = typeof attributes.address === "string" ? attributes.address : "";
    if (!poolAddress) continue;
    const relationships = asRecord(record.relationships);
    const baseId = asRecord(asRecord(relationships?.base_token)?.data)?.id;
    const quoteId = asRecord(asRecord(relationships?.quote_token)?.data)?.id;
    const dexId = asRecord(asRecord(relationships?.dex)?.data)?.id;
    const base = tokenFromIncluded(included, typeof baseId === "string" ? baseId : null);
    const quote = tokenFromIncluded(included, typeof quoteId === "string" ? quoteId : null);
    if (!base) continue;

    let asset = base;
    let quoteToken = quote;
    const baseIsAsset = !(isQuote(base) && quote && !isQuote(quote));
    if (!baseIsAsset && quote) {
      asset = quote;
      quoteToken = base;
    }
    if (isQuote(asset)) continue;

    const tx = asRecord(asRecord(attributes.transactions)?.h24);
    const buys = finiteNumber(tx?.buys);
    const sells = finiteNumber(tx?.sells);
    pools.push({
      poolAddress,
      dexName: typeof dexId === "string" ? dexId : null,
      name: typeof attributes.name === "string" ? attributes.name : asset.symbol,
      poolCreatedAt: typeof attributes.pool_created_at === "string" ? attributes.pool_created_at : null,
      priceUsd: finiteNumber(baseIsAsset ? attributes.base_token_price_usd : attributes.quote_token_price_usd),
      liquidityUsd: finiteNumber(attributes.reserve_in_usd),
      marketCapUsd: baseIsAsset ? finiteNumber(attributes.market_cap_usd) : null,
      fdvUsd: baseIsAsset ? finiteNumber(attributes.fdv_usd) : null,
      volume: windowMap(attributes.volume_usd),
      priceChange: baseIsAsset ? windowMap(attributes.price_change_percentage) : {},
      buys24h: buys,
      sells24h: sells,
      transactions24h: buys === null && sells === null ? null : (buys ?? 0) + (sells ?? 0),
      asset,
      quote: quoteToken,
      raw: {
        id: record.id,
        name: attributes.name,
        pool_created_at: attributes.pool_created_at,
      },
    });
  }
  return pools;
}

export type TokenInfo = {
  description: string | null;
  imageUrl: string | null;
  websiteUrl: string | null;
  coingeckoCoinId: string | null;
  categories: string[];
  holders: number | null;
  isHoneypot: boolean | null;
  gtScore: number | null;
};

export function parseTokenInfo(payload: unknown): TokenInfo | null {
  const source = asRecord(asRecord(asRecord(payload)?.data)?.attributes);
  if (!source) return null;
  const websites = Array.isArray(source.websites) ? source.websites : [];
  const website = websites.find((item) => typeof item === "string") as string | undefined;
  const categories = Array.isArray(source.categories)
    ? source.categories.filter((item): item is string => typeof item === "string" && item.length > 0)
    : [];
  const honeypot = source.is_honeypot;
  return {
    description: typeof source.description === "string" && source.description.trim() ? source.description.trim() : null,
    imageUrl: typeof source.image_url === "string" ? source.image_url : null,
    websiteUrl: website ?? null,
    coingeckoCoinId:
      typeof source.coingecko_coin_id === "string" && source.coingecko_coin_id ? source.coingecko_coin_id : null,
    categories,
    holders: finiteNumber(source.holders),
    isHoneypot: typeof honeypot === "boolean" ? honeypot : null,
    gtScore: finiteNumber(source.gt_score),
  };
}

export type Candle = {
  candleAt: string;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
  volumeUsd: number | null;
};

export function parseOhlcv(payload: unknown): Candle[] {
  const list = asRecord(asRecord(asRecord(payload)?.data)?.attributes)?.ohlcv_list;
  if (!Array.isArray(list)) return [];
  return list.flatMap((row) => {
    if (!Array.isArray(row) || row.length < 5) return [];
    const timestamp = finiteNumber(row[0]);
    if (timestamp === null) return [];
    return [
      {
        candleAt: new Date(timestamp * 1000).toISOString(),
        open: finiteNumber(row[1]),
        high: finiteNumber(row[2]),
        low: finiteNumber(row[3]),
        close: finiteNumber(row[4]),
        volumeUsd: finiteNumber(row[5]),
      },
    ];
  });
}

export function dedupePools(pools: ParsedPool[]): ParsedPool[] {
  const byAsset = new Map<string, ParsedPool>();
  for (const pool of pools) {
    if ((pool.liquidityUsd ?? 0) < CONFIG.minLiquidityUsd) continue;
    if ((pool.volume.h24 ?? 0) < CONFIG.minVolume24hUsd) continue;
    if (pool.priceUsd === null || pool.priceUsd <= 0) continue;
    const key = pool.asset.address;
    const existing = byAsset.get(key);
    if (!existing || (pool.liquidityUsd ?? 0) > (existing.liquidityUsd ?? 0)) {
      byAsset.set(key, pool);
    }
  }
  return [...byAsset.values()];
}

export type PoolScreen = { lowLiquidity: number; lowVolume: number; noPrice: number; duplicateToken: number };

export function screenPools(pools: ParsedPool[]): PoolScreen {
  const screen: PoolScreen = { lowLiquidity: 0, lowVolume: 0, noPrice: 0, duplicateToken: 0 };
  let passed = 0;
  for (const pool of pools) {
    if ((pool.liquidityUsd ?? 0) < CONFIG.minLiquidityUsd) screen.lowLiquidity += 1;
    else if ((pool.volume.h24 ?? 0) < CONFIG.minVolume24hUsd) screen.lowVolume += 1;
    else if (pool.priceUsd === null || pool.priceUsd <= 0) screen.noPrice += 1;
    else passed += 1;
  }
  screen.duplicateToken = passed - dedupePools(pools).length;
  return screen;
}
