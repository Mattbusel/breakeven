#!/usr/bin/env node
// Build the signed dataset and the static site into docs/.  node src/build.js [--data-only]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fetchAll, sources } from "./data.js";
import { headlines, holderRow, summarize } from "./metrics.js";
import { envelope, publicKey, verifyEnvelope } from "./sign.js";
import { renderSite } from "./site.js";

const envFile = new URL("../.env", import.meta.url);
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

const DOCS = new URL("../docs/", import.meta.url);
const t0 = Date.now();
const raw = await fetchAll();
const solPrice = raw.sol.price;
const rows = raw.holders.map((h) => holderRow(h, solPrice, raw.sol.chart, raw.staking)).sort((a, b) => b.holdings_sol - a.holdings_sol);
const summary = summarize(rows, solPrice, raw.staking);
const payload = {
  kind: "breakeven-sol-treasuries",
  as_of: new Date().toISOString(),
  sol: { price_usd: solPrice, change_24h_pct: raw.sol.change24, chart: raw.sol.chart.map(([t, p]) => [new Date(t).toISOString().slice(0, 10), Math.round(p * 100) / 100]) },
  staking: raw.staking,
  summary,
  headlines: headlines(summary, solPrice, raw.staking),
  holders: rows,
  sources: sources.map((s) => ({ ...s, path: s.path.length > 140 ? s.path.slice(0, 140) + "..." : s.path })),
  method: {
    cost_basis: "disclosed = Coingecko total_entry_value_usd; partial = sum of purchases with a disclosed USD amount; unknown otherwise",
    breakeven: "cost basis / SOL held (disclosed) or average price of disclosed purchases (partial)",
    market_avg_price_on_buy_days: "SOL's daily price on each purchase date, weighted by SOL bought (Coingecko market_chart)",
    staking_yield: "Solana validator inflation x total supply / active stake, from getInflationRate, getSupply and getVoteAccounts; before validator commission",
    m_nav: "Coingecko public treasury m_nav (market value of the company / value of its crypto)",
  },
  attribution: "Data provided by CoinGecko (public treasury and coin APIs) and Solana mainnet RPC.",
};
const env = envelope(payload);
if (!verifyEnvelope(env)) throw new Error("self-verification failed");
mkdirSync(new URL("history/", DOCS), { recursive: true });
writeFileSync(new URL("data.json", DOCS), JSON.stringify(env));
writeFileSync(new URL(`history/${payload.as_of.slice(0, 10)}.json`, DOCS), JSON.stringify(env));
writeFileSync(new URL("key.json", DOCS), JSON.stringify(publicKey(), null, 1));
if (!process.argv.includes("--data-only")) renderSite(payload, env, publicKey(), DOCS);
console.log(JSON.stringify({ holders: rows.length, calls: sources.length, sign_ms: env.sign_ms, bytes: JSON.stringify(env).length, seconds: (Date.now() - t0) / 1000 }));
for (const h of payload.headlines) console.log("-", h);
