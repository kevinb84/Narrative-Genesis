export const METHODOLOGY_VERSION = "1.0.0";
export const FEATURE_VERSION = "1.0.0";
export const PROMPT_VERSION = "1.0.0";
export const PRODUCT_ID = "narrative-genesis";

export const CONFIG = {
  network: "solana",
  minLiquidityUsd: 8_000,
  minVolume24hUsd: 5_000,
  minClusterSize: 3,
  minCosine: 0.62,
  minFeatureOverlap: 4,
  anomalyZ: 1.75,
  maxMemberLiquidityShare: 0.75,
  maxUniverseShare: 0.45,
  robustZClip: 3,
  staleAfterMinutes: 30,
  pipelineCooldownMs: 3 * 60 * 1000,
  requestGapMs: 2_600,
  maxTokenInfoPerRun: 8,
  maxOhlcvPerRun: 5,
  quoteSymbols: ["SOL", "WSOL", "USDC", "USDT"],
  quoteAddresses: [
    "So11111111111111111111111111111111111111112",
    "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  ],
  featureNames: [
    "return_1h",
    "return_6h",
    "return_24h",
    "return_7d",
    "volume_acceleration",
    "liquidity_change",
    "volatility_24h",
    "relative_strength",
    "log_activity",
    "log_liquidity",
  ],
} as const;

export const THEME_KEYWORDS = [
  "ai",
  "agent",
  "depin",
  "rwa",
  "gaming",
  "game",
  "restaking",
  "staking",
  "meme",
  "dog",
  "cat",
  "trump",
  "political",
  "infrastructure",
  "defi",
  "perp",
  "oracle",
  "privacy",
  "payments",
] as const;
