// @ts-check
import { test, expect } from "@playwright/test";

const MOBILE_VIEWPORT = { width: 390, height: 844 };

test.describe("Mobile navigation", () => {
  test("header pages collapse into a menu drawer", async ({ page }) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    await page.goto("/profile.html");
    await page.waitForLoadState("domcontentloaded");

    const menuButton = page.locator(".page-nav__menu-btn");
    await expect(menuButton).toBeVisible();
    await menuButton.click();

    await expect(page.locator(".page-nav-bar.is-open #pageNav")).toBeVisible();
    await expect(page.locator("#pageNav [data-key='settings']")).toBeVisible();
    await expect(page.locator("#pageNav .topbar__search-btn")).toBeVisible();
  });

  test("hamburger menu: nav links and command palette button are visible and usable", async ({ page }) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    await page.goto("/registry.html");
    await page.waitForLoadState("domcontentloaded");

    const menuButton = page.locator(".page-nav__menu-btn");
    await expect(menuButton).toBeVisible();
    await menuButton.click();

    const nav = page.locator(".page-nav-bar.is-open #pageNav");
    await expect(nav).toBeVisible();
    await expect(nav.locator("[data-key='registry']")).toBeVisible();
    await expect(nav.locator("[data-key='profile']")).toBeVisible();
    const paletteBtn = nav.locator(".topbar__search-btn");
    await expect(paletteBtn).toBeVisible();
    await page.keyboard.press("Control+K");
    await expect(page.locator(".command-palette-overlay")).toBeVisible();
  });

  test("home page opens the same menu, including Browse", async ({ page }) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    await page.goto("/");
    await page.locator(".page-nav__menu-btn").click();
    await expect(page.locator("#pageNav [data-key='tasks']")).toBeVisible();
    await page.locator(".topbar__browse > summary").click();
    await page.locator("#pageNav [data-key='sports']").click();
    await expect(page).toHaveURL(/sports/);
  });
});
