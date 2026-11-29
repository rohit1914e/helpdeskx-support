import { expect, test } from "@playwright/test";
import { createWorkspace, customerOpensTicket, joinAsCustomer, uid } from "./helpers";

test("customers only see their own tickets and files, and can't reach the agent console", async ({ browser, page }) => {
  const id = uid();
  const slug = `iso-${id}`;
  await createWorkspace(page, `Iso ${id}`, slug, `own-${id}@example.com`);

  const a = await joinAsCustomer(browser, slug, "Alice", `alice-${id}@example.com`);
  const b = await joinAsCustomer(browser, slug, "Bob", `bob-${id}@example.com`);
  const file = { name: "receipt.txt", mimeType: "text/plain", buffer: Buffer.from(`private receipt ${id}`) };
  const aliceTicket = await customerOpensTicket(a.page, slug, `Alice private ${id}`, "Order problem", file);

  // Alice downloads her own attachment through the authorised route.
  const link = a.page.getByRole("link", { name: /receipt\.txt/ }).first();
  await expect(link).toBeVisible();
  const href = (await link.getAttribute("href"))!;
  const own = await a.page.request.get(href);
  expect(own.status()).toBe(200);
  expect(await own.text()).toContain(`private receipt ${id}`);
  expect(own.headers()["content-disposition"]).toMatch(/attachment|inline/);
  expect(own.headers()["x-content-type-options"]).toBe("nosniff");

  // Bob can't open Alice's ticket or her file, and the list shows nothing of hers.
  expect((await b.page.goto(`/support/${slug}/tickets/${aliceTicket}`))?.status()).toBe(404);
  expect((await b.page.request.get(href)).status()).toBe(404);
  await b.page.goto(`/support/${slug}/tickets`);
  await expect(b.page.getByText(`Alice private ${id}`)).toHaveCount(0);

  // Customers can't use the agent console. (Their live stream is filtered by canReceive, covered in unit tests.)
  expect((await b.page.goto(`/w/${slug}`))?.status()).toBe(404);

  // A signed-out visitor can't download either.
  const anon = await browser.newContext();
  expect([401, 403, 404, 307]).toContain((await anon.request.get(href, { maxRedirects: 0 })).status());
  await Promise.all([a.ctx.close(), b.ctx.close(), anon.close()]);
});

test("another workspace's staff cannot see this workspace", async ({ browser }) => {
  const id = uid();
  const p1 = await (await browser.newContext()).newPage();
  await createWorkspace(p1, `One ${id}`, `one-${id}`, `one-${id}@example.com`);
  const p2 = await (await browser.newContext()).newPage();
  await createWorkspace(p2, `Two ${id}`, `two-${id}`, `two-${id}@example.com`);
  expect((await p2.goto(`/w/one-${id}`))?.status()).toBe(404);
  expect((await p2.request.get(`/api/live/one-${id}`)).status()).toBe(404);
  expect((await (await browser.newContext()).request.get(`/api/live/one-${id}`)).status()).toBe(401);
});

test("security headers are set and uploads of dangerous types are refused", async ({ browser, request }) => {
  const h = (await request.get("/")).headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-powered-by"]).toBeUndefined();

  const id = uid();
  const p = await (await browser.newContext()).newPage();
  await createWorkspace(p, `Up ${id}`, `up-${id}`, `up-${id}@example.com`);
  const c = await joinAsCustomer(browser, `up-${id}`, "Carl", `carl-${id}@example.com`);
  await c.page.goto(`/support/up-${id}/tickets/new`);
  await c.page.getByLabel("Subject").fill("Bad upload");
  await c.page.getByLabel("Description").fill("Trying an executable");
  await c.page.locator('input[name="files"]').setInputFiles({ name: "malware.exe", mimeType: "application/x-msdownload", buffer: Buffer.from("MZ") });
  await c.page.getByRole("button", { name: "Submit ticket" }).click();
  await expect(c.page).toHaveURL(/tickets\/new/);
  await expect(c.page.getByText(/isn't an allowed type/).first()).toBeVisible();
  await c.ctx.close();
});
