// Static site: docs/index.html (dashboard), docs/embed/*.html (cards for writers), docs/verify.js.
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const usd = (x) => {
  if (x === null || x === undefined) return "n/a";
  const a = Math.abs(x), sg = x < 0 ? "-" : "";
  return sg + (a >= 1e9 ? `$${(a / 1e9).toFixed(2)}B` : a >= 1e6 ? `$${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `$${(a / 1e3).toFixed(0)}K` : `$${a.toFixed(0)}`);
};
const px = (x) => (x === null || x === undefined ? "n/a" : `$${x.toFixed(2)}`);
const num = (x) => (x === null || x === undefined ? "n/a" : Math.round(x).toLocaleString("en-US"));
const pct = (x, sign = false) => (x === null || x === undefined ? "n/a" : `${sign && x > 0 ? "+" : ""}${x.toFixed(1)}%`);
export const slug = (h) => (h.symbol || h.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
const PALETTE = ["#2563eb", "#dc2626", "#059669", "#d97706", "#7c3aed", "#0891b2", "#db2777", "#65a30d", "#ea580c", "#4f46e5"];

function breakevenChart(rows, price) {
  const list = rows.filter((x) => x.breakeven_price && x.holdings_sol > 0).sort((a, b) => b.breakeven_price - a.breakeven_price);
  const W = 760, rowH = 30, left = 150, right = 70, top = 28, H = top + list.length * rowH + 30;
  const max = Math.max(price, ...list.map((x) => x.breakeven_price)) * 1.08;
  const X = (v) => left + (v / max) * (W - left - right);
  const bars = list
    .map((x, i) => {
      const y = top + i * rowH;
      const under = x.breakeven_price > price;
      return `<text x="${left - 8}" y="${y + 18}" text-anchor="end" class="lbl">${esc(x.symbol)}${x.cost.status === "partial" ? "*" : ""}</text>
<rect x="${left}" y="${y + 6}" width="${(X(x.breakeven_price) - left).toFixed(1)}" height="16" rx="3" fill="${under ? "#fca5a5" : "#86efac"}"/>
<text x="${(X(x.breakeven_price) + 6).toFixed(1)}" y="${y + 19}" class="val">${px(x.breakeven_price)}</text>`;
    })
    .join("\n");
  const lx = X(price).toFixed(1);
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Break-even SOL price per holder versus SOL today">
<style>.lbl{font:12px system-ui;fill:#334155}.val{font:11px system-ui;fill:#475569}.now{font:600 12px system-ui;fill:#1d4ed8}</style>
${bars}
<line x1="${lx}" x2="${lx}" y1="${top - 6}" y2="${H - 22}" stroke="#1d4ed8" stroke-width="2" stroke-dasharray="4 3"/>
<text x="${lx}" y="${top - 10}" text-anchor="middle" class="now">SOL today ${px(price)}</text>
</svg>`;
}

function timelineChart(chart, rows) {
  const W = 760, H = 300, L = 48, R = 12, T = 14, B = 28;
  const pts = chart.map(([d, p]) => [Date.parse(d), p]);
  const t0 = pts[0][0], t1 = pts[pts.length - 1][0];
  const pmax = Math.max(...pts.map((p) => p[1])) * 1.05;
  const X = (t) => L + ((t - t0) / (t1 - t0)) * (W - L - R);
  const Y = (p) => T + (1 - p / pmax) * (H - T - B);
  const line = pts.map(([t, p], i) => `${i ? "L" : "M"}${X(t).toFixed(1)},${Y(p).toFixed(1)}`).join("");
  const maxSol = Math.max(...rows.flatMap((x) => x.timeline.map((b) => b.sol)));
  const top = rows.filter((x) => x.timeline.length).slice(0, PALETTE.length);
  const dots = top
    .flatMap((x, k) =>
      x.timeline
        .filter((b) => Date.parse(b.date) >= t0)
        .map((b) => {
          const t = Date.parse(b.date);
          const near = pts.reduce((a, c) => (Math.abs(c[0] - t) < Math.abs(a[0] - t) ? c : a));
          const rad = 3 + 14 * Math.sqrt(b.sol / maxSol);
          return `<circle cx="${X(t).toFixed(1)}" cy="${Y(near[1]).toFixed(1)}" r="${rad.toFixed(1)}" fill="${PALETTE[k]}" fill-opacity="0.55" stroke="${PALETTE[k]}"><title>${esc(x.symbol)} bought ${num(b.sol)} SOL on ${b.date} (SOL ${px(near[1])})</title></circle>`;
        }),
    )
    .join("");
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const p = pmax * f;
    return `<line x1="${L}" x2="${W - R}" y1="${Y(p)}" y2="${Y(p)}" stroke="#e2e8f0"/><text x="${L - 6}" y="${Y(p) + 4}" text-anchor="end" class="ax">$${p.toFixed(0)}</text>`;
  });
  const years = [];
  for (let y = new Date(t0).getUTCFullYear(); y <= new Date(t1).getUTCFullYear() + 1; y++) {
    const t = Date.UTC(y, 0, 1);
    if (t > t0 && t < t1) years.push(`<text x="${X(t)}" y="${H - 8}" text-anchor="middle" class="ax">${y}</text><line x1="${X(t)}" x2="${X(t)}" y1="${T}" y2="${H - B}" stroke="#e2e8f0"/>`);
  }
  const legend = top.map((x, k) => `<span><i style="background:${PALETTE[k]}"></i>${esc(x.symbol)}</span>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="SOL price with treasury purchases"><style>.ax{font:11px system-ui;fill:#64748b}</style>${ticks.join("")}${years.join("")}<path d="${line}" fill="none" stroke="#0f172a" stroke-width="1.6"/>${dots}</svg><div class="legend">${legend}</div>`;
}

const CSS = `*{box-sizing:border-box}body{margin:0;font:16px/1.55 system-ui,Segoe UI,sans-serif;color:#0f172a;background:#f8fafc}
.wrap{max-width:980px;margin:0 auto;padding:28px 20px 60px}h1{font-size:34px;margin:0 0 4px}h2{margin:42px 0 10px;font-size:22px}
.sub{color:#475569;margin:0 0 18px}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin:18px 0}
.card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:14px}.card b{display:block;font-size:24px}.card span{color:#64748b;font-size:13px}
.red{color:#b91c1c}.green{color:#047857}ul.h li{margin:6px 0}svg{width:100%;height:auto;background:#fff;border:1px solid #e2e8f0;border-radius:12px}
table{width:100%;border-collapse:collapse;background:#fff;font-size:13.5px}th,td{padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:right;white-space:nowrap}
th:first-child,td:first-child{text-align:left}th{background:#f1f5f9;position:sticky;top:0}.tbl{overflow-x:auto;border:1px solid #e2e8f0;border-radius:12px}
.badge{display:inline-block;padding:4px 10px;border-radius:999px;font-size:13px;background:#e2e8f0}.badge.ok{background:#d1fae5;color:#065f46}.badge.bad{background:#fee2e2;color:#991b1b}
.legend{display:flex;flex-wrap:wrap;gap:10px;font-size:12px;margin:6px 0}.legend i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:4px}
code,pre{background:#f1f5f9;border-radius:6px;padding:2px 5px;font-size:13px}pre{padding:10px;overflow:auto}.m{color:#64748b;font-size:13px}a{color:#1d4ed8}`;

export function renderSite(p, env, key, DOCS) {
  const s = p.summary;
  const price = p.sol.price_usd;
  const rows = p.holders;
  const date = p.as_of.slice(0, 16).replace("T", " ") + " UTC";
  const table = rows
    .map((x) => {
      const pnlCls = x.unrealized_pnl_usd === null ? "m" : x.unrealized_pnl_usd < 0 ? "red" : "green";
      return `<tr><td><b>${esc(x.name)}</b> <span class="m">${esc(x.symbol)}${x.country ? " · " + esc(x.country) : ""}</span></td>
<td>${num(x.holdings_sol)}</td><td>${usd(x.value_usd)}</td>
<td>${x.cost.status === "disclosed" ? usd(x.cost.cost_usd) : x.cost.status === "partial" ? usd(x.cost.cost_usd) + "*" : `<span class="m">${x.cost.status}</span>`}</td>
<td>${px(x.breakeven_price)}</td><td class="${x.move_to_breakeven_pct === null ? "m" : x.move_to_breakeven_pct > 0 ? "red" : "green"}">${pct(x.move_to_breakeven_pct, true)}</td>
<td class="${pnlCls}">${usd(x.unrealized_pnl_usd)}</td><td>${x.m_nav ?? "n/a"}</td>
<td>${px(x.market_avg_price_on_buy_days)}</td><td>${x.purchases} <span class="m">${x.first_purchase ?? ""}${x.last_purchase && x.last_purchase !== x.first_purchase ? " to " + x.last_purchase : ""}</span></td>
<td>${x.staking.years_to_close_gap ?? "n/a"}</td><td><a href="embed/${slug(x)}.html">card</a></td></tr>`;
    })
    .join("\n");
  const stress = s.stress
    .map((x) => `<tr><td>${x.multiple === 1 ? "<b>today</b>" : (x.multiple > 1 ? "+" : "") + Math.round((x.multiple - 1) * 100) + "%"}</td><td>${px(x.price)}</td><td class="${x.pnl_usd < 0 ? "red" : "green"}">${usd(x.pnl_usd)}</td><td>${x.underwater} of ${x.of}</td></tr>`)
    .join("");
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Breakeven: how far is every SOL treasury company from breaking even?</title>
<meta name="description" content="${esc(p.headlines[1] ?? p.headlines[0])}">
<meta property="og:title" content="Breakeven: the SOL treasury stress monitor"><meta property="og:description" content="${esc(p.headlines[1] ?? p.headlines[0])}">
<style>${CSS}</style></head><body><div class="wrap">
<h1>Breakeven</h1>
<p class="sub">How far is every public SOL treasury from breaking even? Rebuilt every day from Coingecko's public treasury data and Solana mainnet. Updated ${esc(date)}. <span id="vbadge" class="badge">checking signature...</span></p>
<div class="cards">
<div class="card"><span>SOL held by ${s.holders} public treasuries</span><b>${num(s.total_sol)}</b><span>${s.supply_pct}% of supply · ${usd(s.total_value_usd)}</span></div>
<div class="card"><span>Paid vs worth now (${s.cost_disclosed} that disclose cost)</span><b class="red">${usd(s.pnl_disclosed_usd)}</b><span>${usd(s.cost_disclosed_usd)} paid, ${usd(s.value_of_disclosed_usd)} now</span></div>
<div class="card"><span>Median break-even</span><b>${px(s.median_breakeven)}</b><span>SOL today ${px(price)} (${pct(s.median_move_pct, true)} away)</span></div>
<div class="card"><span>Price where all ${s.cost_disclosed} break even</span><b>${px(s.all_breakeven_price)}</b><span>${s.below_one_mnav} of ${s.with_mnav} trade below their crypto (mNAV&nbsp;&lt;&nbsp;1)</span></div>
</div>
<h2>What the numbers say</h2><ul class="h">${p.headlines.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>
<h2>Break-even price vs SOL today</h2><p class="m">Average price each holder paid per SOL. Red: underwater at today's price. * = from the purchases they priced publicly (partial).</p>
${breakevenChart(rows, price)}
<h2>When they bought</h2><p class="m">SOL's daily price (Coingecko) with every disclosed purchase by the ten largest holders; dot size = SOL bought. Hover a dot for details.</p>
${timelineChart(p.sol.chart, rows)}
<h2>Stress test</h2><p class="m">Combined unrealized result of the ${s.cost_disclosed} holders that disclose their cost, if SOL moved to each price.</p>
<div class="tbl"><table><tr><th>SOL move</th><th>SOL price</th><th>Unrealized P/L</th><th>Underwater</th></tr>${stress}</table></div>
<h2>Every holder</h2>
<div class="tbl"><table><tr><th>Holder</th><th>SOL held</th><th>Value</th><th>Cost basis</th><th>Break-even</th><th>SOL move needed</th><th>Unrealized P/L</th><th>mNAV</th><th>SOL price on buy days</th><th>Purchases</th><th>Years of staking to close gap</th><th></th></tr>
${table}</table></div>
<p class="m">* partial: only purchases with a disclosed USD amount. "SOL price on buy days" = SOL's daily close on each purchase date, weighted by SOL bought, so it is available even when the amount paid is not. Years of staking = unrealized loss / (holdings x network staking yield x SOL price), at the ${(p.staking.staking_yield * 100).toFixed(2)}% network rate read from Solana (epoch ${p.staking.epoch}: validator inflation ${(p.staking.validator_inflation * 100).toFixed(2)}%, ${(p.staking.staked_share * 100).toFixed(1)}% of ${num(p.staking.total_supply_sol)} SOL staked across ${num(p.staking.validators)} validators).</p>
<h2>Embed it</h2><p>Every holder has a live card that updates with the daily rebuild. Paste into a newsletter or blog:</p>
<pre>&lt;iframe src="https://mattbusel.github.io/breakeven/embed/upxi-us.html" width="420" height="190" style="border:0"&gt;&lt;/iframe&gt;</pre>
<p><a href="embed/summary.html">Summary card</a> · <a href="data.json">signed dataset (JSON)</a> · <a href="history/">daily history</a></p>
<h2>Check the data yourself</h2>
<p><code>data.json</code> is a signed envelope: <code>payload</code> (the exact JSON behind this page) and a <a href="https://github.com/Mattbusel/qstate">qstate</a> hybrid post-quantum signature (${esc(key.suite_name)}: FIPS 204 ML-DSA + FIPS 205 SLH-DSA, both must verify). This page re-checks it in your browser against the published key (<a href="key.json">key.json</a>, fingerprint <code>${esc(key.fingerprint.slice(0, 16))}...</code>). Every day's dataset is archived and signed, so a screenshot of these numbers can always be checked against the original.</p>
<h2>Method and sources</h2><ul class="m">${Object.entries(p.method).map(([k, v]) => `<li><b>${esc(k)}</b>: ${esc(v)}</li>`).join("")}<li>${p.sources.length} API calls this build: ${esc([...new Set(p.sources.map((x) => x.api + " " + x.path.split("?")[0].replace(/\/public_treasury\/[^/]+/, "/public_treasury/{entity}")))].join(", "))}</li></ul>
<p class="m">${esc(p.attribution)} <a href="https://www.coingecko.com/en/api">Data provided by CoinGecko</a>. Research, not investment advice. Code: <a href="https://github.com/Mattbusel/breakeven">github.com/Mattbusel/breakeven</a>. Built by Tensorust for the Long Tail hackathon (Coingecko API x Superteam).</p>
</div><script type="module" src="verify.js"></script></body></html>`;
  writeFileSync(new URL("index.html", DOCS), html);
  writeFileSync(new URL("verify.js", DOCS), VERIFY_JS);
  mkdirSync(new URL("embed/", DOCS), { recursive: true });
  const card = (title, lines, bar) => `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;font:14px/1.45 system-ui,sans-serif;color:#0f172a}.c{border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;max-width:400px;background:#fff}b{font-size:16px}.m{color:#64748b;font-size:12px}.bar{height:10px;background:#e2e8f0;border-radius:5px;position:relative;margin:8px 0}.bar i{position:absolute;top:-3px;width:3px;height:16px}</style></head><body><div class="c"><b>${title}</b>${lines.map((l) => `<div>${l}</div>`).join("")}${bar ?? ""}<div class="m">Breakeven · ${esc(date)} · Data provided by CoinGecko · <a href="https://mattbusel.github.io/breakeven/" target="_blank">details</a></div></div></body></html>`;
  for (const x of rows) {
    let bar = "";
    if (x.breakeven_price) {
      const max = Math.max(price, x.breakeven_price) * 1.1;
      bar = `<div class="bar"><i style="left:${((price / max) * 100).toFixed(1)}%;background:#1d4ed8" title="SOL today"></i><i style="left:${((x.breakeven_price / max) * 100).toFixed(1)}%;background:#dc2626" title="break-even"></i></div><div class="m"><span style="color:#1d4ed8">| SOL today ${px(price)}</span> · <span style="color:#dc2626">| break-even ${px(x.breakeven_price)}</span></div>`;
    }
    writeFileSync(
      new URL(`embed/${slug(x)}.html`, DOCS),
      card(`${esc(x.name)} <span class="m">${esc(x.symbol)}</span>`, [
        `${num(x.holdings_sol)} SOL, worth ${usd(x.value_usd)}`,
        x.breakeven_price ? `Breaks even at ${px(x.breakeven_price)}: SOL ${pct(x.move_to_breakeven_pct, true)} away${x.unrealized_pnl_usd !== null ? `, unrealized ${usd(x.unrealized_pnl_usd)}` : ""}` : "Cost basis not disclosed",
        x.m_nav ? `mNAV ${x.m_nav}` : "",
      ], bar),
    );
  }
  writeFileSync(new URL("embed/summary.html", DOCS), card("Public SOL treasuries", p.headlines.slice(0, 3).map(esc)));
  const hist = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Breakeven history</title></head><body style="font:15px system-ui;padding:20px"><h1>Signed daily datasets</h1><p>Each file is the full signed envelope published that day.</p><ul>${readdirSync(new URL("history/", DOCS)).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().reverse().map((f) => `<li><a href="${f}">${f}</a></li>`).join("")}</ul><p><a href="../">back</a></p></body></html>`;
  writeFileSync(new URL("history/index.html", DOCS), hist);
  writeFileSync(new URL("history/list.json", DOCS), JSON.stringify(readdirSync(new URL("history/", DOCS)).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort()));
}

// In-browser check of the dataset signature (pure JS, @noble/post-quantum from a CDN).
const VERIFY_JS = `import { ml_dsa65 } from "https://esm.sh/@noble/post-quantum@0.7.1/ml-dsa.js";
import { slh_dsa_sha2_128s } from "https://esm.sh/@noble/post-quantum@0.7.1/slh-dsa.js";
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const enc = new TextEncoder();
function bound(msg) {
  const pre = enc.encode("qstate/v1/hybrid-sig"); const out = new Uint8Array(pre.length + 11 + msg.length);
  out.set(pre); let o = pre.length; out[o++] = 0; out[o++] = 1; out[o++] = 0x17;
  let n = msg.length; for (let i = 0; i < 8; i++) { out[o++] = n % 256; n = Math.floor(n / 256); }
  out.set(msg, o); return out;
}
const badge = document.getElementById("vbadge");
try {
  const [env, key] = await Promise.all([fetch("data.json").then((r) => r.json()), fetch("key.json").then((r) => r.json())]);
  const pk = b64(key.public_key_b64), sig = b64(env.sig), m = bound(enc.encode(env.payload)), ctx = enc.encode(env.context);
  const t = performance.now();
  const ok = env.key === key.fingerprint && sig[1] === 0x17 &&
    ml_dsa65.verify(sig.subarray(2, 3311), m, pk.subarray(2, 1954), { context: ctx }) &&
    slh_dsa_sha2_128s.verify(sig.subarray(3311), m, pk.subarray(1954), { context: ctx });
  badge.textContent = ok ? "data signature verified in your browser (" + Math.round(performance.now() - t) + " ms)" : "signature check FAILED";
  badge.className = "badge " + (ok ? "ok" : "bad");
} catch (e) { badge.textContent = "signature check unavailable: " + e.message; }
`;
