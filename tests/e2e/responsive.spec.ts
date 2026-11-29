import { expect, test } from "@playwright/test";
import { createWorkspace, customerOpensTicket, joinAsCustomer, uid } from "./helpers";

test("agent console and portal fit a phone with no sideways scroll", async ({ browser }) => {
  const id = uid();
  const slug = `mob-${id}`;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await createWorkspace(page, `Mob ${id}`, slug, `mob-${id}@example.com`);
  const c = await joinAsCustomer(browser, slug, "Mia", `mia-${id}@example.com`);
  const n = await customerOpensTicket(c.page, slug, "Phone ticket", "Seen on a phone");

  for (const path of ["", `/tickets/${n}`, "/analytics", "/team", "/settings"]) {
    await page.goto(`/w/${slug}${path}`);
    await expect(page.locator("main")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `sideways scroll on ${path || "/"}`).toBeLessThanOrEqual(0);
  }
  await page.goto(`/w/${slug}`);
  await page.getByRole("button", { name: /menu/i }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await Promise.all([ctx.close(), c.ctx.close()]);
});
