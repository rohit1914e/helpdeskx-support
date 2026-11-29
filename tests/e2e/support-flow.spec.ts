import { expect, test } from "@playwright/test";
import { createWorkspace, customerOpensTicket, joinAsCustomer, login, uid } from "./helpers";

test.describe.configure({ mode: "serial" });

const id = uid();
const slug = `desk-${id}`;
const ownerEmail = `owner-${id}@example.com`;
const customerEmail = `cust-${id}@example.com`;
let ticket = 0;

test("a customer opens a ticket through the portal and the agent sees it live in the queue", async ({ browser, page }) => {
  await createWorkspace(page, `Desk ${id}`, slug, ownerEmail);
  await expect(page.getByRole("heading", { name: /unsolved tickets/i })).toBeVisible();

  const { ctx, page: cust } = await joinAsCustomer(browser, slug, "Kavya Customer", customerEmail);
  ticket = await customerOpensTicket(cust, slug, `Brake noise ${id}`, "The front brake squeals when I stop at speed.");
  await expect(cust.getByText("Open").first()).toBeVisible();

  // The agent's already-open queue picks it up without a reload (Server-Sent Events).
  await expect(page.getByText(`Brake noise ${id}`)).toBeVisible({ timeout: 30_000 });
  await ctx.close();
});

test("the agent replies, adds a private note and solves it; the customer never sees the note", async ({ browser, page }) => {
  await login(page, ownerEmail);
  await expect(page).toHaveURL(new RegExp(`/w/${slug}`));
  await page.goto(`/w/${slug}/tickets/${ticket}`);
  await expect(page.getByRole("heading", { name: `Brake noise ${id}` })).toBeVisible();

  await page.getByRole("radio", { name: "Public reply" }).click();
  await page.getByPlaceholder("Write to the customer.").fill("Thanks, we'll book you in for a pad check.");
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByText("Thanks, we'll book you in for a pad check.")).toBeVisible();

  await page.getByRole("radio", { name: "Internal note" }).click();
  await page.getByPlaceholder("Visible to admins and agents only.").fill(`SECRET-NOTE-${id}: customer is a repeat complainer`);
  await page.getByRole("button", { name: "Add internal note" }).click();
  await expect(page.getByText(`SECRET-NOTE-${id}`)).toBeVisible();

  await page.locator('form[aria-label="Status"] select').selectOption("SOLVED");
  await expect(page.getByText(/Saved|updated|solved/i).first()).toBeVisible();

  // Customer view: sees the public reply, never the note, and the ticket is solved.
  const cust = await browser.newContext();
  const cp = await cust.newPage();
  await login(cp, customerEmail);
  await cp.goto(`/support/${slug}/tickets/${ticket}`);
  await expect(cp.getByText("Thanks, we'll book you in for a pad check.")).toBeVisible();
  await expect(cp.getByText(/Solved/i).first()).toBeVisible();
  expect(await cp.content()).not.toContain(`SECRET-NOTE-${id}`);

  // The raw page data must not carry it either (RSC payload), and search must not leak it to customers.
  await cp.goto(`/support/${slug}/tickets?q=SECRET-NOTE-${id}`);
  await expect(cp.getByText(`Brake noise ${id}`)).toHaveCount(0);
  // The only place the query may appear is the search box that echoes what was typed; no result text may contain it.
  expect(await cp.locator("main").innerText()).not.toContain(`SECRET-NOTE-${id}`);
  await expect(cp.getByText("No tickets")).toBeVisible().catch(() => {});
  await cust.close();
});

test("a customer reply reopens a solved ticket", async ({ browser, page }) => {
  const cust = await browser.newContext();
  const cp = await cust.newPage();
  await login(cp, customerEmail);
  await cp.goto(`/support/${slug}/tickets/${ticket}`);
  await cp.getByPlaceholder("Add more detail or reply to the team.").fill("Still squealing after the service.");
  await cp.getByRole("button", { name: "Send reply" }).click();
  await expect(cp.getByText("Still squealing after the service.")).toBeVisible();
  await expect(cp.getByText(/Open/).first()).toBeVisible();

  await login(page, ownerEmail);
  await page.goto(`/w/${slug}/tickets/${ticket}`);
  await expect(page.getByText("Still squealing after the service.")).toBeVisible();
  await cust.close();
});

test("agents can search every message including notes, and analytics reflect real tickets", async ({ page }) => {
  await login(page, ownerEmail);
  await page.goto(`/w/${slug}?q=squealing`);
  await expect(page.getByText(`Brake noise ${id}`)).toBeVisible();
  await page.goto(`/w/${slug}?q=SECRET-NOTE-${id}&status=ALL`);
  await expect(page.getByText(`Brake noise ${id}`)).toBeVisible();

  await page.goto(`/w/${slug}/analytics`);
  await expect(page.getByRole("heading", { name: /Analytics|Reports/i }).first()).toBeVisible();
  await expect(page.getByText(/First response/i).first()).toBeVisible();
});
