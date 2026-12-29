// @ts-check
import { test, expect } from "@playwright/test";

test("installed pages open offline, with and without .html", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  for (const path of ["/tasks.html", "/status"]) {
    await page.goto(path);
    await expect(page.locator("#pageNav .topbar__brand")).toBeVisible();
  }
});
