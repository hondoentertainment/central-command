import { Buffer } from "node:buffer";
import { test, expect } from "@playwright/test";

const tool = (id, name) => ({
  id, name, url: `https://example.com/${id}`, category: "Work", description: name, accent: "amber",
  pinned: false, surfaces: [], iconKey: "auto", shortcutLabel: "", openMode: "new-tab",
});
const DAY = 86_400_000;

/** A deck of three tools where mail, then calendar, were opened at this hour on the last three days. */
async function seed(page, { habit = true, routines = [] } = {}) {
  await page.context().route("https://example.com/**", (r) => r.fulfill({ contentType: "text/html", body: "ok" }));
  await page.addInitScript(({ tools, log, routines }) => {
    if (localStorage.getItem("seeded")) return;
    localStorage.setItem("seeded", "1");
    localStorage.setItem("central-command.tools.v2", JSON.stringify(tools));
    localStorage.setItem("central-command.launch-log.v1", JSON.stringify(log));
    localStorage.setItem("central-command.routines.v1", JSON.stringify(routines));
  }, {
    tools: [tool("mail", "Mail"), tool("cal", "Calendar"), tool("news", "News")],
    log: habit ? [3, 2, 1].flatMap((d) => [["mail", Date.now() - d * DAY], ["cal", Date.now() - d * DAY + 60_000]]) : [],
    routines,
  });
  await page.goto("/");
  await expect(page.locator("#rightNow")).not.toBeEmpty();
}

test("suggests what is usually open at this hour, until it has been opened", async ({ page }) => {
  await seed(page);
  const links = page.locator(".now-link");
  await expect(links).toHaveCount(2);
  await expect(links.filter({ hasText: "Mail" })).toContainText(/Opened on 3 .*s/);
  const popup = page.waitForEvent("popup");
  await links.filter({ hasText: "Mail" }).click();
  await expect(await popup).toHaveURL("https://example.com/mail");
  await expect(links).toHaveCount(1);
});

test("a noticed routine can be saved, opened in one click and deleted with undo", async ({ page, context }) => {
  await seed(page);
  const found = page.locator(".routine--found");
  await expect(found).toContainText("Mail, Calendar");
  await found.getByRole("button", { name: "Save as routine" }).click();
  await expect(found).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: /^Open routine/ }).click();
  await expect.poll(() => context.pages().map((p) => new URL(p.url()).pathname).sort()).toEqual(["/", "/cal", "/mail"]);
  await page.getByRole("button", { name: /^Delete routine/ }).click();
  await expect(page.locator(".routine:not(.routine--found)")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".routine:not(.routine--found)")).toHaveCount(1);
});

test("when the browser allows one tab per click, the rest are offered one at a time", async ({ page }) => {
  await seed(page, { habit: false, routines: [{ id: "r", name: "Start", toolIds: ["mail", "cal", "news"] }] });
  await page.evaluate(() => {
    let allowed = 0;
    window.opened = [];
    document.addEventListener("click", () => { allowed = 1; }, true);
    window.open = (url) => (allowed-- > 0 ? window.opened.push(url) && {} : null);
  });
  const card = page.locator("#routine-r");
  await card.getByRole("button", { name: "Open routine: Start" }).click();
  await expect(card).toContainText("1 of 3 open");
  await card.getByRole("button", { name: "Open Calendar" }).click();
  await card.getByRole("button", { name: "Open News" }).click();
  await expect(card.getByRole("button", { name: "Open routine: Start" })).toBeVisible();
  expect(await page.evaluate(() => window.opened)).toEqual(["mail", "cal", "news"].map((t) => `https://example.com/${t}`));
});

test("a routine can be built by hand, in the order the tools are ticked", async ({ page }) => {
  await seed(page, { habit: false });
  await expect(page.locator("#rightNow")).toContainText("After three days");
  await page.getByRole("button", { name: "New routine" }).click();
  await page.getByLabel("Name", { exact: true }).fill("<b>Mine</b>");
  await page.getByRole("button", { name: "Save routine" }).click();
  await expect(page.getByRole("alert")).toHaveText("Tick at least one tool.");
  await page.getByRole("checkbox", { name: /News/ }).check();
  await page.getByRole("checkbox", { name: /Calendar/ }).check();
  await page.getByRole("button", { name: "Save routine" }).click();
  await expect(page.locator(".routine h3")).toHaveText("<b>Mine</b>");
  await expect(page.locator(".routine p")).toHaveText("News, Calendar");
});

test("bookmarks come in by folder, without repeats", async ({ page }) => {
  await seed(page, { habit: false });
  const html = `<DL><DT><H3>Reading</H3><DL>
    <DT><A HREF="https://a.test/">Paper A</A><DT><A HREF="https://a.test">Again</A>
    <DT><A HREF="https://example.com/mail">Mail</A></DL>
    <DT><H3>Later</H3><DL><DT><A HREF="https://b.test/">Paper B</A></DL></DL>`;
  await page.locator("#bookmarksInput").setInputFiles({ name: "bookmarks.html", mimeType: "text/html", buffer: Buffer.from(html) });
  await expect(page.locator("#bookmarkFolders label")).toHaveText([/Reading \(1\)/, /Later \(1\)/]);
  await expect(page.locator("#bookmarksAddBtn")).toBeDisabled();
  await page.getByRole("checkbox", { name: /Reading/ }).check();
  await page.getByRole("button", { name: "Add 1 to deck" }).click();
  await expect(page.locator(".tool-card").filter({ hasText: "Paper A" })).toBeVisible();
  await expect(page.locator(".tool-card").filter({ hasText: "Paper B" })).toHaveCount(0);
  await page.locator("#bookmarksInput").setInputFiles({ name: "x.html", mimeType: "text/html", buffer: Buffer.from("hello") });
  await expect(page.getByText("No bookmarks found.")).toBeVisible();
});

test("launches from the command palette count too", async ({ page }) => {
  await seed(page, { habit: false });
  await page.locator("body").press("Control+k");
  await page.keyboard.type("News");
  const popup = page.waitForEvent("popup");
  await page.locator(".command-palette-item").filter({ hasText: "News" }).first().click();
  await popup;
  await expect(page.locator("#recentLaunchCount")).toHaveText("1");
  await expect(page.locator(".today-card__stat-row").filter({ hasText: "Tools launched today" })).toContainText("1");
});

test("a shortcut opens its tool once, and Select turns select mode on", async ({ page }) => {
  await seed(page, { habit: false });
  await page.evaluate(() => {
    const key = "central-command.tools.v2";
    const tools = JSON.parse(localStorage.getItem(key));
    Object.assign(tools[0], { pinned: true, pinRank: 1, shortcutLabel: "M" });
    localStorage.setItem(key, JSON.stringify(tools));
  });
  await page.reload();
  await expect(page.locator(".tool-card").first()).toBeVisible();
  await page.evaluate(() => { window.opened = 0; window.open = () => { window.opened++; return null; }; });
  await page.locator("body").press("Control+m");
  expect(await page.evaluate(() => window.opened)).toBe(1);
  await expect(page.locator("#recentLaunchCount")).toHaveText("1");
  await page.getByRole("button", { name: "More actions" }).first().click();
  await page.locator("#selectModeBtn").click();
  await expect(page.locator("#batchActionBar")).toBeVisible();
});

test("Right Now fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await seed(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
