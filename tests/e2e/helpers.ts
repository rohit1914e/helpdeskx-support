import { expect, type Browser, type Page } from "@playwright/test";

export const uid = () => Math.random().toString(36).slice(2, 8);
export const PASSWORD = "correct-horse-1";

export async function register(page: Page, name: string, email: string, next?: string) {
  await page.goto(next ? `/register?next=${encodeURIComponent(next)}` : "/register");
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
}

export async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  // Wait for the session to be set; navigating away early would cancel the sign-in.
  await expect(page).not.toHaveURL(/\/login/);
}

/** Registers an owner and creates a workspace; returns once the agent queue is showing. */
export async function createWorkspace(page: Page, name: string, slug: string, ownerEmail: string) {
  await register(page, "Olivia Owner", ownerEmail);
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByLabel("Team or company name").fill(name);
  await page.getByLabel("Workspace address").fill(slug);
  await page.getByLabel("Timezone").selectOption("Asia/Kolkata");
  await page.getByRole("button", { name: /Create/ }).click();
  await expect(page).toHaveURL(new RegExp(`/w/${slug}`));
}

/** A customer signs up through the public portal and lands on their ticket list. */
export async function joinAsCustomer(browser: Browser, slug: string, name: string, email: string) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(`/support/${slug}`);
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(new RegExp(`/support/${slug}/tickets`));
  return { ctx, page };
}

export async function customerOpensTicket(page: Page, slug: string, subject: string, body: string, file?: { name: string; mimeType: string; buffer: Buffer }) {
  await page.goto(`/support/${slug}/tickets/new`);
  await page.getByLabel("Subject").fill(subject);
  await page.getByLabel("Description").fill(body);
  if (file) await page.locator('input[name="files"]').setInputFiles(file);
  await page.getByRole("button", { name: "Submit ticket" }).click();
  await expect(page).toHaveURL(new RegExp(`/support/${slug}/tickets/[0-9]+$`));
  return Number(page.url().split("/").pop());
}
