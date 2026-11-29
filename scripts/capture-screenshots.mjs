// README screenshots from a dev server with the demo seed loaded:
//   npm run db:seed && npm run dev && npm run screenshots
import { chromium } from "@playwright/test";

const BASE = process.env.BASE_URL ?? "http://localhost:3120";
const WS = `${BASE}/w/lumen-cycles`;
const OUT = "docs/screenshots";
const PASSWORD = "helpdeskx-demo-2026";
const browser = await chromium.launch();

async function login(ctx, email) {
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForFunction(() => !location.pathname.startsWith("/login"), null, { timeout: 120_000 });
  return page;
}
async function shot(page, name, opts = {}) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/${name}.png`, ...opts });
  console.log("saved", name);
}

const staffCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await login(staffCtx, "demo@helpdeskx.dev");
await page.goto(WS);
await shot(page, "queue");
await page.locator('main a[href*="/tickets/"]:not([href$="/new"])').first().click();
await page.waitForURL(/\/tickets\/\d+$/);
await shot(page, "ticket", { fullPage: true });
await page.goto(`${WS}/analytics`);
await shot(page, "analytics", { fullPage: true });
await page.goto(`${WS}/agents`);
await shot(page, "agents", { fullPage: true });

const custCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const cust = await login(custCtx, "kavya.raman@example.com");
await cust.goto(`${BASE}/support/lumen-cycles/tickets`);
await shot(cust, "portal");

const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await phone.addCookies(await staffCtx.cookies());
const m = await phone.newPage();
await m.goto(WS);
await shot(m, "mobile-queue");
await browser.close();
