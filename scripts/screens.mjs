// Screenshots of the live site for the README and the demo video (run in GitHub Actions).
import { chromium } from "playwright";
const SITE = process.env.SITE || "https://mattbusel.github.io/breakeven/";
const out = process.argv[2] || "screens";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(SITE, { waitUntil: "networkidle" });
await page.waitForFunction(() => /verified/.test(document.getElementById("vbadge")?.textContent ?? ""), null, { timeout: 30000 });
const at = async (name, i, extra = 0) => {
  await page.evaluate(([i, extra]) => { const e = document.querySelectorAll("h2")[i]; window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 12 + extra); }, [i, extra]);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/${name}.png` });
};
await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/p1.png` });
await at("p2", 0, -230); await at("p3", 1); await at("p4", 2); await at("p5", 3); await at("p6", 4); await at("p8", 6, -40);
await page.setViewportSize({ width: 1280, height: 900 });
await page.evaluate(() => window.scrollTo(0, 0)); await page.screenshot({ path: `${out}/readme-top.png` });
await at("readme-charts", 1);
await page.setViewportSize({ width: 1280, height: 720 });
await page.goto(SITE + "embed/upxi-us.html", { waitUntil: "networkidle" });
await page.screenshot({ path: `${out}/p7.png` });
await browser.close();
console.log("screens done");
