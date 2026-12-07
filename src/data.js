// Fetch everything Breakeven needs: Coingecko public-treasury data for every company and government
// that holds SOL, SOL's price history, xStock prices on Solana, and Solana's staking economics
// read straight from mainnet RPC.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function cgEndpoint() {
  if (process.env.CG_PRO_API_KEY) return { base: "https://pro-api.coingecko.com/api/v3", header: "x-cg-pro-api-key", key: process.env.CG_PRO_API_KEY };
  if (process.env.CG_DEMO_API_KEY) return { base: "https://api.coingecko.com/api/v3", header: "x-cg-demo-api-key", key: process.env.CG_DEMO_API_KEY };
  throw new Error("Set CG_PRO_API_KEY or CG_DEMO_API_KEY");
}

export const sources = [];

export async function cg(path, params = {}) {
  const { base, header, key } = cgEndpoint();
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
  const shown = path + (qs ? "?" + qs : "");
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(base + shown, { headers: { [header]: key, accept: "application/json" } });
    if (res.status === 429 || res.status >= 500) {
      await sleep(1500 * (attempt + 1));
      continue;
    }
    sources.push({ api: "coingecko", path: shown, status: res.status });
    return res.status === 200 ? res.json() : null;
  }
  sources.push({ api: "coingecko", path: shown, status: "retries exhausted" });
  return null;
}

const RPC = () => process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
export async function rpc(method, params = []) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(RPC(), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    if (res.status === 429 || res.status >= 500) {
      await sleep(1500 * (attempt + 1));
      continue;
    }
    const j = await res.json();
    if (j.error) throw new Error(`${method}: ${j.error.message}`);
    sources.push({ api: "solana-rpc", path: method, status: 200 });
    return j.result;
  }
  throw new Error(`${method}: rate limited`);
}

/** Network staking yield before commission: validator inflation x total supply / active stake. */
export async function stakingEconomics() {
  const [infl, supply, votes, epoch] = await Promise.all([
    rpc("getInflationRate"),
    rpc("getSupply", [{ excludeNonCirculatingAccountsList: true }]),
    rpc("getVoteAccounts"),
    rpc("getEpochInfo"),
  ]);
  const total = supply.value.total / 1e9;
  const active = votes.current.reduce((s, v) => s + v.activatedStake, 0) / 1e9;
  return {
    epoch: epoch.epoch,
    validator_inflation: infl.validator,
    total_inflation: infl.total,
    total_supply_sol: total,
    active_stake_sol: active,
    staked_share: active / total,
    staking_yield: (infl.validator * total) / active,
    validators: votes.current.length,
  };
}

export async function fetchAll() {
  const [companies, governments, ents1, ents2, solNow, solChart] = await Promise.all([
    cg("/companies/public_treasury/solana"),
    cg("/governments/public_treasury/solana"),
    cg("/entities/list", { per_page: 250, page: 1 }),
    cg("/entities/list", { per_page: 250, page: 2 }),
    cg("/simple/price", { ids: "solana", vs_currencies: "usd", include_24hr_change: true, include_last_updated_at: true }),
    cg("/coins/solana/market_chart", { vs_currency: "usd", days: 730, interval: "daily" }),
  ]);
  const entities = [...(ents1 ?? []), ...(ents2 ?? [])];
  const holders = [
    ...(companies?.companies ?? []).map((c) => ({ ...c, kind: "company" })),
    ...(governments?.governments ?? governments?.companies ?? []).map((c) => ({ ...c, kind: "government" })),
  ];
  for (const h of holders) {
    const e = entities.find((x) => x.symbol && h.symbol && x.symbol === h.symbol) ?? entities.find((x) => x.name === h.name);
    h.entity_id = e?.id ?? null;
  }
  // Per-entity detail and SOL transaction history, a few at a time.
  for (let i = 0; i < holders.length; i += 4) {
    await Promise.all(
      holders.slice(i, i + 4).map(async (h) => {
        if (!h.entity_id) return;
        h.entity = await cg(`/public_treasury/${h.entity_id}`);
        const tx = await cg(`/public_treasury/${h.entity_id}/transaction_history`, { coin_ids: "solana", per_page: 250, order: "date_asc" });
        h.transactions = tx?.transactions ?? [];
      }),
    );
  }
  const staking = await stakingEconomics();
  return { holders, sol: { price: solNow?.solana?.usd, change24: solNow?.solana?.usd_24h_change, updated: solNow?.solana?.last_updated_at, chart: solChart?.prices ?? [] }, staking };
}
