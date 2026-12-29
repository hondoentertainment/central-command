// @ts-check
import { test, expect } from "@playwright/test";

const FEED = "https://raw.githubusercontent.com/**/portfolio-context.json";
const feed = {
  version: 2,
  generatedAt: new Date().toISOString(),
  events: [{ title: "pulse: live site is down", detail: "Error 500", severity: "critical", link: "https://example.com/p" }],
  repos: [{ name: "pulse-e2e", description: "Nightlife", site: { url: "https://example.com/pulse", state: "down" } }],
};

test("lists problems and adds a live site to the deck once", async ({ page }) => {
  await page.route(FEED, (route) => route.fulfill({ json: feed }));
  await page.goto("/status");
  await expect(page.locator("#statusEvents")).toContainText("pulse: live site is down");

  await page.getByRole("button", { name: "Add to deck: pulse-e2e" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Add to deck: pulse-e2e" })).toBeDisabled();

  await page.goto("/");
  await page.getByPlaceholder("Search tools or categories").fill("pulse-e2e");
  await expect(page.locator(".tool-card").filter({ hasText: "pulse-e2e" })).toBeVisible();
});

test("says so when the check cannot be loaded", async ({ page }) => {
  await page.route(FEED, (route) => route.abort());
  await page.goto("/status");
  await expect(page.locator("#statusNote")).toContainText("Could not load the latest check");
});
