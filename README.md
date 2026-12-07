# Breakeven

**How far is every public SOL treasury from breaking even?** A dashboard, rebuilt every six hours, that follows every listed company that holds SOL: what they paid, what it is worth now, the SOL price where each one breaks even, when they bought, how the market values them (mNAV), and how long staking would take to close the gap.

**Live:** https://mattbusel.github.io/breakeven/

From the first build (December 7, 2026, SOL at $62.45):

- 24 public companies hold 18,822,495 SOL (2.95% of supply), worth $1.18B.
- The 8 that disclose their cost paid $936M for SOL now worth $342M. All 8 are underwater; they paid $170.68 per SOL on average.
- The median holder breaks even at $148.82, 138% above the current price; SOL has to reach $220.44 for all 8 to break even.
- 2 of 10 companies with an mNAV trade below the value of their crypto.
- At Solana's current network staking rate (5.42% before commission, read from mainnet), all of that SOL would earn about 1.02M SOL a year.

Built for Long Tail, the Coingecko API x Superteam Solana hackathon (Analytics, Data & Media track). Everything here was written during the hackathon (repo created December 7, 2026).

## What's on the page

- **Headline cards and auto-written findings**: totals, paid vs worth now, median break-even, the price where everyone breaks even, mNAV discounts, staking income. Regenerated from the data on every build.
- **Break-even price vs SOL today**: one bar per holder.
- **When they bought**: SOL's daily price with each disclosed purchase of the ten largest holders (dot size = SOL bought).
- **Stress test**: combined unrealized result and number underwater if SOL moved -50% to +200%.
- **Every holder**: SOL held, value, cost basis (disclosed / partial / unknown / exited), break-even, SOL move needed, unrealized P/L, mNAV, SOL's price on their purchase days, purchase count and dates, years of staking to close the gap.
- **Embeds for writers**: a live card per company (`/embed/<symbol>.html`) and a summary card, for newsletters and blogs; they update with every build.
- **Signed data**: `data.json` and a daily archive in `history/`, each signed (see below).

![Breakeven dashboard](sample/screenshot-top.png)
![Break-even bars and purchase timeline](sample/screenshot-charts.png)

## How Coingecko API is used

Coingecko is the data source for every holder, price and purchase:

- `GET /companies/public_treasury/solana` (and `/governments/...`): every public holder of SOL, holdings, share of supply, disclosed total entry value.
- `GET /entities/list`: entity ids for each holder.
- `GET /public_treasury/{entity_id}`: mNAV, SOL per share, treasury value and the share of it in SOL.
- `GET /public_treasury/{entity_id}/transaction_history?coin_ids=solana`: every disclosed purchase with date, SOL amount, USD value and source link.
- `GET /coins/solana/market_chart?days=730&interval=daily` and `GET /simple/price`: SOL's price today and on each purchase day.

About 58 calls per build. Works with an Analyst/Pro key or a free Demo key. "Data provided by CoinGecko" is shown on the page and on every embed.

## How Solana is used

Solana's own economics come straight from mainnet RPC on every build: `getInflationRate` (validator inflation), `getSupply` and `getVoteAccounts` (total active stake). Network staking yield = validator inflation x total supply / active stake (5.42% on December 7, 2026, before validator commission). It turns each treasury's SOL into a yearly staking income and the number of years it would take to earn back the unrealized loss at today's price. Total supply from RPC is also the denominator for "share of supply".

## Signed data (qstate)

Each build signs the exact JSON behind the page with [qstate](https://github.com/Mattbusel/qstate), Tensorust's Rust library for hybrid post-quantum signatures: FIPS 204 ML-DSA combined with FIPS 205 SLH-DSA, so the signature holds as long as either scheme does. Its CI validates both halves against NIST ACVP test vectors and fuzzes its decoders on every run; it supports 51 parameter suites. Breakeven uses the WebAssembly build with `ML-DSA-65 + SLH-DSA-SHA2-128s` (signing takes about 0.4 s in Node).

The page verifies the signature in your browser with [`@noble/post-quantum`](https://github.com/paulmillr/noble-post-quantum) against the published key (`key.json`) and shows the result next to the date. Because every day's dataset is archived with its signature, a screenshot or quote of these numbers can always be checked against what was published that day. To check one yourself: `node -e` with [`src/pqverify.js`](src/pqverify.js), or see `docs/verify.js` on the live site.

## Run it

```bash
cp .env.example .env     # a Coingecko key (CG_DEMO_API_KEY works) and a 64-hex BREAKEVEN_QSTATE_SEED
npm install
npm test                 # metric tests
node src/build.js        # writes docs/ (index.html, data.json, history/, embed/)
npx serve docs           # or any static server; the signature check needs http, not file://
```

GitHub Actions ([`.github/workflows/build.yml`](.github/workflows/build.yml)) rebuilds every six hours and deploys to GitHub Pages, carrying the signed history forward from the live site. Set `CG_PRO_API_KEY` (or `CG_DEMO_API_KEY`) and `BREAKEVEN_QSTATE_SEED` as repository secrets.

## Method notes

- Cost basis: *disclosed* = Coingecko's total entry value; *partial* = only purchases with a disclosed USD amount (the average price of those is used as break-even, marked with *); *unknown* when nothing is priced; *exited* when the holder reports 0 SOL now. Only *disclosed* holders count in the totals and the stress test.
- "SOL price on buy days" uses SOL's daily price on each purchase date weighted by SOL bought, so it exists even when the amount paid is not disclosed. It can differ from the disclosed cost (purchase timing within the day, fees, locked or discounted SOL).
- mNAV is Coingecko's (company market value / value of its crypto).
- Staking yield is the network rate before commission; it ignores MEV, commission and whether each company actually stakes.
- Sample output: [`sample/2026-12-07-data.json`](sample/2026-12-07-data.json) (signed envelope). Research, not investment advice.

License: MIT. Built by [Tensorust](https://github.com/Mattbusel).
