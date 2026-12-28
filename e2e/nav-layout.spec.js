// @ts-check
import { test, expect } from "@playwright/test";

test.describe("Navigation", () => {
  for (const route of ["/", "/registry.html", "/profile.html", "/settings.html", "/agents.html", "/music.html"]) {
    test(`${route} shows the top bar`, async ({ page }) => {
      await page.goto(route);
      const nav = page.locator("#pageNav");
      await expect(nav.locator(".topbar__brand")).toBeVisible();
      await expect(nav.locator("[data-action='open-palette']")).toBeVisible();
      for (const key of ["tasks", "status", "registry", "profile", "settings", "admin"]) {
        await expect(nav.locator(`[data-key='${key}']`)).toBeVisible();
      }
    });
  }

  for (const width of [960, 1100, 1280]) {
    test(`every category is reachable from Browse at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/registry.html");
      await page.locator(".topbar__browse > summary").click();
      for (const key of ["agents", "sports", "parties"]) {
        await expect(page.locator(`#pageNav [data-key='${key}']`)).toBeInViewport({ ratio: 1 });
      }
      await page.keyboard.press("Escape");
      await expect(page.locator("#pageNav [data-key='sports']")).toBeHidden();
    });
  }
});
