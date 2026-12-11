# Progress

## Completed

- Repository was empty except for `knowledge.md`.
- CoinGecko Solana endpoints probed with real requests. Limits recorded in `docs/api-feasibility.md`.
- Next.js app, SQLite store, ingestion, feature engine, clustering, scoring, lifecycle, research briefs, and terminal UI.
- Unit tests for returns, volume acceleration, liquidity change, volatility, robust z, cosine, clusters, scores, lifecycle, and report hashing.
- One live ingestion stored 20 eligible Solana assets from trending and new pools.

## Decisions

- No Supabase project or service key was available. Local persistence is SQLite. `supabase/migrations/001_init.sql` is the Postgres schema for when `DATABASE_URL` is provisioned. The running app does not yet switch on `DATABASE_URL`.
- No CoinGecko key was available. Public CoinGecko list routes work. Routes that return 401 are read from GeckoTerminal v2, the same on-chain dataset, and the coverage panel says so.
- Similarity ignores log liquidity and log activity so pool size does not glue unrelated movers together.
- Research interpretations use OpenRouter (`OPENROUTER_API_KEY`, model `openai/gpt-4o-mini`). Discoveries still render if that call fails.
- Solana receipts default to devnet. A mainnet signature has not been submitted from this environment.

## Known limits

- Historical analogues stay empty until a later cluster is comparable. The UI states that coverage is insufficient.
- Token info and hourly candles are best-effort and often rate limited.
- Wallet signing requires a person with a devnet wallet. The memo, hash, and verification code are in the app and covered by the hash unit test. An on-chain receipt has not been confirmed yet.
- Production hosting, a public GitHub remote, screenshots, and the three-minute demo are not done.

## Acceptance snapshot

Data ingestion, feature math, anomaly flags, clustering, unclassified labels, scores, Birth lifecycle, dashboard, discovery detail, narratives, methodology, and evidence briefs are implemented against live data.

Not yet checked off: hosted deployment, confirmed wallet transaction, AI report from a live model call in this session, historical analogue with real prior clusters, demo video.
