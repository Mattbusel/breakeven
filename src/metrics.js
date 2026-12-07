// Pure computations over fetched data (tested in test/metrics.test.js).

const r = (x, d = 2) => (x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d);

/** Cost basis of one holder's SOL: disclosed total, else the disclosed purchases, else unknown. */
export function costBasis(h) {
  const holdings = Number(h.total_holdings) || 0;
  const disclosed = Number(h.total_entry_value_usd) || 0;
  if (disclosed > 0 && holdings > 0) {
    return { status: "disclosed", cost_usd: disclosed, covered_sol: holdings, avg_price: disclosed / holdings };
  }
  const buys = (h.transactions ?? []).filter((t) => t.type === "buy" && Number(t.transaction_value_usd) > 0 && Number(t.holding_net_change) > 0);
  const cost = buys.reduce((s, t) => s + Number(t.transaction_value_usd), 0);
  const sol = buys.reduce((s, t) => s + Number(t.holding_net_change), 0);
  if (holdings <= 0) return { status: "exited", cost_usd: null, covered_sol: 0, avg_price: cost > 0 && sol > 0 ? cost / sol : null };
  if (cost > 0 && sol > 0) return { status: "partial", cost_usd: (cost / sol) * Math.min(sol, holdings), covered_sol: Math.min(sol, holdings), avg_price: cost / sol };
  return { status: "unknown", cost_usd: null, covered_sol: 0, avg_price: null };
}

/** SOL price on a given day from a [[ms, price], ...] daily series (nearest earlier point). */
export function priceOn(chart, ms) {
  let best = null;
  for (const [t, p] of chart) {
    if (t <= ms + 12 * 3600e3) best = p;
    else break;
  }
  return best;
}

export function holderRow(h, solPrice, chart, staking) {
  const holdings = Number(h.total_holdings) || 0;
  const value = holdings * solPrice;
  const cb = costBasis(h);
  const ent = h.entity ?? {};
  const sol = (ent.holdings ?? []).find((x) => x.coin_id === "solana") ?? {};
  const buys = (h.transactions ?? []).filter((t) => t.type === "buy" && Number(t.holding_net_change) > 0);
  const first = buys[0]?.date ?? null;
  const last = buys[buys.length - 1]?.date ?? null;
  // Price SOL traded at on each purchase day, weighted by SOL bought (works even when the USD amount is undisclosed).
  let wSol = 0, wUsd = 0;
  for (const b of buys) {
    const p = priceOn(chart, b.date);
    if (p) {
      wSol += Number(b.holding_net_change);
      wUsd += Number(b.holding_net_change) * p;
    }
  }
  const marketAvg = wSol > 0 ? wUsd / wSol : null;
  const breakeven = cb.status === "exited" ? null : cb.avg_price;
  const pnl = cb.status === "disclosed" ? value - cb.cost_usd : cb.status === "partial" ? cb.covered_sol * solPrice - cb.cost_usd : null;
  const yearlySol = holdings * staking.staking_yield;
  return {
    name: h.name,
    symbol: h.symbol,
    kind: h.kind,
    country: h.country ?? null,
    entity_id: h.entity_id,
    website: ent.website_url ?? null,
    holdings_sol: holdings,
    supply_pct: r(Number(h.percentage_of_total_supply), 3),
    value_usd: r(value, 0),
    cost: { status: cb.status, cost_usd: r(cb.cost_usd, 0), covered_sol: r(cb.covered_sol, 0), avg_price: r(cb.avg_price) },
    breakeven_price: r(breakeven),
    move_to_breakeven_pct: breakeven ? r((breakeven / solPrice - 1) * 100, 1) : null,
    unrealized_pnl_usd: r(pnl, 0),
    unrealized_pnl_pct: pnl !== null && cb.cost_usd ? r((pnl / cb.cost_usd) * 100, 1) : null,
    cost_coverage_pct: holdings > 0 ? r((cb.covered_sol / holdings) * 100, 0) : null,
    purchases: buys.length,
    first_purchase: first ? new Date(first).toISOString().slice(0, 10) : null,
    last_purchase: last ? new Date(last).toISOString().slice(0, 10) : null,
    market_avg_price_on_buy_days: r(marketAvg),
    m_nav: ent.m_nav ?? null,
    sol_per_share: sol.amount_per_share ?? null,
    treasury_value_usd: r(ent.total_treasury_value_usd, 0),
    sol_share_of_treasury_pct: sol.entity_value_usd_percentage ?? null,
    staking: { sol_per_year: r(yearlySol, 0), usd_per_year: r(yearlySol * solPrice, 0), years_to_close_gap: pnl !== null && pnl < 0 && yearlySol > 0 ? r(-pnl / (yearlySol * solPrice), 1) : null },
    timeline: buys.map((b) => ({ date: new Date(b.date).toISOString().slice(0, 10), sol: Number(b.holding_net_change), usd: Number(b.transaction_value_usd) || null, source: b.source_url ?? null })),
  };
}

/** Aggregate P/L of the cost-disclosed group if SOL moved to `price`. */
export function stressAt(rows, price) {
  const known = rows.filter((x) => x.cost.status === "disclosed");
  const pnl = known.reduce((s, x) => s + x.holdings_sol * price - x.cost.cost_usd, 0);
  const under = known.filter((x) => x.holdings_sol * price < x.cost.cost_usd).length;
  return { price: r(price), pnl_usd: r(pnl, 0), underwater: under, of: known.length };
}

export function summarize(rows, solPrice, staking) {
  const totalSol = rows.reduce((s, x) => s + x.holdings_sol, 0);
  const maxBe = Math.max(...rows.filter((x) => x.cost.status === "disclosed").map((x) => x.breakeven_price));
  const known = rows.filter((x) => x.cost.status === "disclosed");
  const under = known.filter((x) => x.unrealized_pnl_usd < 0);
  const costKnown = known.reduce((s, x) => s + x.cost.cost_usd, 0);
  const valueKnown = known.reduce((s, x) => s + x.value_usd, 0);
  const be = known.map((x) => x.breakeven_price).sort((a, b) => a - b);
  const median = be.length ? (be.length % 2 ? be[(be.length - 1) / 2] : (be[be.length / 2 - 1] + be[be.length / 2]) / 2) : null;
  const navd = rows.filter((x) => typeof x.m_nav === "number");
  const discount = navd.filter((x) => x.m_nav < 1);
  // SOL-weighted average price paid across holders that disclose cost.
  const avgPaid = known.length ? costKnown / known.reduce((s, x) => s + x.holdings_sol, 0) : null;
  return {
    holders: rows.length,
    companies: rows.filter((x) => x.kind === "company").length,
    governments: rows.filter((x) => x.kind === "government").length,
    total_sol: r(totalSol, 0),
    supply_pct: r((totalSol / staking.total_supply_sol) * 100, 2),
    total_value_usd: r(totalSol * solPrice, 0),
    cost_disclosed: known.length,
    cost_disclosed_sol: r(known.reduce((s, x) => s + x.holdings_sol, 0), 0),
    cost_disclosed_usd: r(costKnown, 0),
    value_of_disclosed_usd: r(valueKnown, 0),
    pnl_disclosed_usd: r(valueKnown - costKnown, 0),
    underwater: under.length,
    avg_price_paid: r(avgPaid),
    median_breakeven: r(median),
    all_breakeven_price: Number.isFinite(maxBe) ? r(maxBe) : null,
    median_move_pct: median ? r((median / solPrice - 1) * 100, 1) : null,
    with_mnav: navd.length,
    below_one_mnav: discount.length,
    staking_sol_per_year: r(totalSol * staking.staking_yield, 0),
    staking_usd_per_year: r(totalSol * staking.staking_yield * solPrice, 0),
    stress: [0.5, 0.75, 1, 1.25, 1.5, 2, 3].map((m) => ({ multiple: m, ...stressAt(rows, solPrice * m) })),
  };
}

export function headlines(s, solPrice, staking) {
  const usd = (x) => (Math.abs(x) >= 1e9 ? `$${(x / 1e9).toFixed(2)}B` : `$${(x / 1e6).toFixed(0)}M`);
  const out = [
    `${s.holders} ${s.governments ? "public companies and governments" : "public companies"} hold ${Math.round(s.total_sol).toLocaleString("en-US")} SOL (${s.supply_pct}% of supply), worth ${usd(s.total_value_usd)} at $${solPrice.toFixed(2)}.`,
  ];
  if (s.cost_disclosed) {
    out.push(
      `${s.cost_disclosed} of them disclose what they paid: ${usd(s.cost_disclosed_usd)} for SOL now worth ${usd(s.value_of_disclosed_usd)}. ${s.underwater} of ${s.cost_disclosed} are underwater; they paid $${s.avg_price_paid.toFixed(2)} per SOL on average.`,
    );
    out.push(`The median holder breaks even at $${s.median_breakeven.toFixed(2)}: SOL has to move ${s.median_move_pct > 0 ? "+" : ""}${s.median_move_pct}% to get there.`);
  }
  if (s.with_mnav) out.push(`${s.below_one_mnav} of ${s.with_mnav} companies with an mNAV trade below the value of their crypto (mNAV under 1).`);
  out.push(
    `Staked at Solana's current network rate (${(staking.staking_yield * 100).toFixed(2)}% before commission, from on-chain inflation and stake), all of it would earn about ${Math.round(s.staking_sol_per_year).toLocaleString("en-US")} SOL a year (${usd(s.staking_usd_per_year)}).`,
  );
  return out;
}
