import { test } from "node:test";
import assert from "node:assert/strict";
import { costBasis, holderRow, priceOn, stressAt, summarize } from "../src/metrics.js";

const chart = [[Date.UTC(2025, 0, 1), 200], [Date.UTC(2025, 0, 2), 100], [Date.UTC(2025, 0, 3), 50]];
const staking = { staking_yield: 0.05, total_supply_sol: 600e6 };

test("cost basis: disclosed, partial, exited, unknown", () => {
  assert.deepEqual(costBasis({ total_holdings: 100, total_entry_value_usd: 15000 }).avg_price, 150);
  const partial = costBasis({ total_holdings: 100, total_entry_value_usd: 0, transactions: [{ type: "buy", holding_net_change: 50, transaction_value_usd: 10000 }, { type: "buy", holding_net_change: 50, transaction_value_usd: 0 }] });
  assert.equal(partial.status, "partial");
  assert.equal(partial.avg_price, 200);
  assert.equal(partial.covered_sol, 50);
  assert.equal(costBasis({ total_holdings: 0, transactions: [{ type: "buy", holding_net_change: 5, transaction_value_usd: 500 }] }).status, "exited");
  assert.equal(costBasis({ total_holdings: 10 }).status, "unknown");
});

test("price on a purchase day uses the latest daily point at or before it", () => {
  assert.equal(priceOn(chart, Date.UTC(2025, 0, 2, 9)), 100);
  assert.equal(priceOn(chart, Date.UTC(2024, 11, 1)), null);
});

test("holder row: break-even, P/L, staking years", () => {
  const h = { name: "A", symbol: "A.US", total_holdings: 100, total_entry_value_usd: 15000, transactions: [{ type: "buy", holding_net_change: 100, transaction_value_usd: 15000, date: Date.UTC(2025, 0, 2) }] };
  const row = holderRow(h, 50, chart, staking);
  assert.equal(row.breakeven_price, 150);
  assert.equal(row.move_to_breakeven_pct, 200);
  assert.equal(row.unrealized_pnl_usd, -10000);
  assert.equal(row.market_avg_price_on_buy_days, 100);
  assert.equal(row.staking.sol_per_year, 5);
  assert.equal(row.staking.years_to_close_gap, 40); // 10000 / (5 SOL * $50)
});

test("stress and summary over disclosed holders only", () => {
  const rows = [
    holderRow({ name: "A", symbol: "A", total_holdings: 100, total_entry_value_usd: 15000 }, 50, chart, staking),
    holderRow({ name: "B", symbol: "B", total_holdings: 100, total_entry_value_usd: 5000 }, 50, chart, staking),
    holderRow({ name: "C", symbol: "C", total_holdings: 100 }, 50, chart, staking),
  ];
  assert.deepEqual(stressAt(rows, 100), { price: 100, pnl_usd: 0, underwater: 1, of: 2 });
  const s = summarize(rows, 50, staking);
  assert.equal(s.cost_disclosed, 2);
  assert.equal(s.median_breakeven, 100);
  assert.equal(s.all_breakeven_price, 150);
  assert.equal(s.avg_price_paid, 100);
});
