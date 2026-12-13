# Narrative Genesis

Discover what the market hasn't named yet.

Narrative Genesis watches Solana pool behaviour, flags unusual assets, and groups the ones that are actually moving together. A narrative name is added only when token metadata agrees. If it does not, the cluster stays unclassified. Historical comparison uses clusters this app has stored. It does not invent a track record.

This is research software. It is not a trading bot and it does not predict prices.

## What is working

- Live Solana pool ingestion from CoinGecko on-chain routes.
- When no API key is configured, those routes are read through the GeckoTerminal v2 API, which serves the same on-chain dataset. `/onchain/networks` and `/onchain/pools/megafilter` return 401 without a key and are not used.
- Feature extraction, robust-z anomalies, cosine clustering, rejection rules, scores, and lifecycle stages.
- Overview, discoveries, discovery detail, narratives, narrative rotation, research briefs, and methodology.
- Optional OpenAI interpretation that cannot change engine scores.
- Solana Memo receipt signing and verification. The default network is devnet.

## Stack

- Next.js (App Router), React, TypeScript, Tailwind CSS
- Recharts
- SQLite via Node's `node:sqlite` for local runs (`data/narrative-genesis.db`)
- PostgreSQL migration in `supabase/migrations/001_init.sql` for a Supabase project
- Solana wallet adapter (Phantom) and the SPL Memo program

## Local setup

```bash
npm install
cp .env.example .env.local
npm run pipeline
npm run dev
```

Open http://localhost:3000. The first page load also ingests data if the database is empty.

```bash
npm test
```

## Environment

See `.env.example`.

- `COINGECKO_API_KEY` is optional. Demo keys use `x-cg-demo-api-key`. Pro keys use `x-cg-pro-api-key` and `https://pro-api.coingecko.com/api/v3`.
- `OPENROUTER_API_KEY` enables the research agent through OpenRouter. `AI_MODEL` defaults to `openai/gpt-4o-mini`. Discoveries still render without a key.
- `NEXT_PUBLIC_SOLANA_NETWORK` defaults to `devnet`.
- Do not commit `.env` or `.env.local`.

## CoinGecko endpoints

Used:

- `GET /onchain/networks/solana/trending_pools`
- `GET /onchain/networks/solana/new_pools`
- `GET /onchain/networks/solana/tokens/{address}/info` when the plan allows it
- `GET /onchain/networks/solana/pools/{address}/ohlcv/hour` when the plan allows it

Confirmed unavailable without a key:

- `GET /onchain/networks` (401)
- `GET /onchain/pools/megafilter` (401)

Public rate limits are tight. Ingestion is serialized, cached, and not run on every page view after the first successful run. New Solana pools often have fewer than seven daily candles, so 7-day returns are frequently empty. That gap is shown as missing data, not zero.

`/coins/markets?category=solana-ecosystem` was not used as the universe. A live call returned assets that are not Solana pool tokens.

## Method

Version 1.0.0. The in-app methodology page is the operator-facing description. Short version:

1. Keep pools with at least $8,000 liquidity and $5,000 of 24h volume. Drop SOL, wSOL, USDC, and USDT as the asset.
2. Compute 1h, 6h, and 24h returns from CoinGecko percent changes. Volume acceleration is 1h volume divided by the 24h hourly baseline, and it is withheld when that baseline is under $1.
3. Relative strength is the asset's 24h return minus the eligible-universe median.
4. Robust z-scores use median and MAD, clipped at ±3. Missing values stay missing.
5. An anomaly is a watched z-score at or beyond ±1.75 versus this eligible set, not versus the whole market.
6. Clusters connect anomalous assets with cosine similarity of at least 0.62 on behaviour features. Liquidity level and raw activity are not similarity inputs.
7. Reject clusters smaller than 3, clusters where one pool holds more than 75% of liquidity, and clusters that cover more than 45% of a universe of 8 or more assets.
8. Labels require a shared category or keyword on at least 60% of members. Otherwise the title is "Unclassified Solana market cluster".
9. The first detection is Birth. Emergence needs a later run. One snapshot cannot skip a stage.

## Narrative rotation

Method 1.0.0. The Rotation page reads `lifecycle_snapshots` written during ingestion. Volume is the sum of member 24h pool volume. Liquidity is the sum of member pool liquidity. Share uses only narratives stored in that run, so it is a share of the tracked set, not of Solana.

- Change versus the first stored snapshot is shown when two snapshots exist.
- Week-over-week change requires a snapshot within 36 hours of seven days before the latest run. Until then the page says coverage is insufficient.
- 7-day and 30-day retention stay blank until the stored span covers those windows. A missing snapshot is not treated as a token disappearing.
- A 15% move in volume or liquidity marks gaining or declining. Disagreement between the two is mixed.
- One pool above 75% of cluster liquidity is labeled concentrated and is not counted as narrative rotation.
- Market-cap share is included only when a positive cap is stored for at least half of the active members.
- The model reading restates the measured brief. A reading that introduces a number absent from the brief is discarded.

`GET /api/rotation` returns the same measured report.

## Solana receipts

A research receipt is a wallet-signed Memo transaction:

```json
{"app":"narrative-genesis","version":"1","report_id":"...","sha256":"..."}
```

The app never asks for a seed phrase or private key. Verification recomputes the canonical hash and reads the confirmed memo. Devnet is labeled devnet.

## Data limitations

- The universe is page 1 of trending pools plus page 1 of new pools after filters. It is not every Solana token.
- Historical analogues do not exist until this application has stored more than one comparable cluster. The UI says so.
- Anomaly scores are relative to the eligible slice, which is already a trending slice.

## Deployment

The app runs locally with `npm run build` and `npm start`. Production is https://narrative-genesis.vercel.app, with Postgres and the Solana network set by environment. Scheduled ingestion should call `POST /api/pipeline`. Set `INGEST_TOKEN` and send it as `x-ingest-token` before exposing that route.

Market data by [CoinGecko](https://www.coingecko.com/).
