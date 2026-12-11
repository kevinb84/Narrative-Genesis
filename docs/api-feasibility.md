# API feasibility

Checked against live responses on 10 December 2026. No CoinGecko API key was configured.

| Request | Result |
| --- | --- |
| `GET https://api.coingecko.com/api/v3/ping` | 200 |
| `GET /api/v3/onchain/networks` | 401 without a key |
| `GET /api/v3/onchain/networks/solana/trending_pools` | 200, 20 pools, includes price, reserve, volume windows, price-change windows, transactions |
| `GET /api/v3/onchain/networks/solana/new_pools` | 200, 20 pools |
| `GET /api/v3/onchain/pools/megafilter?networks=solana` | 401 without a key |
| `GET /api/v3/search/trending` | 200 |
| `GET /api/v3/coins/markets?category=solana-ecosystem` | 200, but the first rows were not Solana pool tokens (Tether led the page). Not used as the universe. |
| Pool detail, token info, and OHLCV on `api.coingecko.com` | Not reliably available without a key. Calls returned 401 or 429. |
| `GET https://api.geckoterminal.com/api/v2/networks/solana/pools/{address}` | 200. Same pool schema, including `pool_created_at`, FDV, market cap, transactions, volume, reserve. |
| Hourly OHLCV on GeckoTerminal | 200. A newly trending pool returned 36 hourly bars, not a deep history. |
| Daily OHLCV on that pool | 200 with 2 bars. A 7-day return could not be calculated. |
| Token info on GeckoTerminal | 200 for some tokens (`description`, `categories`, `gt_score`, websites, honeypot flag). Other token info calls returned the CoinGecko 401 body. |

GeckoTerminal and CoinGecko on-chain share a rate-limit bucket. The public tier exhausted within a handful of calls and answered with CoinGecko's 429 pricing message. The client waits between requests and retries a 429 once.

Network id confirmed in successful URLs: `solana`.

Fields used from a pool snapshot: `base_token_price_usd`, `quote_token_price_usd`, `reserve_in_usd`, `volume_usd` (`m5` through `h24`), `price_change_percentage`, `transactions.h24.buys/sells`, `market_cap_usd`, `fdv_usd`, `pool_created_at`, token `address`, `name`, `symbol`, `image_url`, `coingecko_coin_id`, dex id.

Snapshot `observed_at` is the retrieval time. Candle `observed_at` is the candle timestamp. Those are stored separately.
