import assert from "node:assert";
import { CACHE_KEY, describeFreshness, loadRepoStatus, parseFeed, siteToTool } from "../lib/repo-status.js";

const feed = {
  version: 2,
  generatedAt: "2026-12-28T12:00:00Z",
  events: [
    { title: "pulse: live site is down", detail: "Error 500", severity: "critical", link: "https://p.test" },
    { title: "bad link", severity: "high", link: "javascript:alert(1)" },
  ],
  repos: [
    { name: "pulse", description: "Nightlife", site: { url: "https://p.test/", state: "down" } },
    { name: "lib", site: { url: null, state: "none" } },
  ],
};
const memory = (initial = {}) => {
  const data = { ...initial };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
};

const parsed = parseFeed(feed);
assert.deepStrictEqual(parsed.events.map((e) => e.title), ["pulse: live site is down"]);
assert.deepStrictEqual(parsed.sites.map((s) => s.name), ["pulse"]);
assert.strictEqual(parseFeed({ version: 1, events: [] }), null);
assert.strictEqual(parseFeed(null), null);

// A good answer is cached, and the copy is used when the feed cannot be reached.
const storage = memory();
const ok = await loadRepoStatus({ storage, fetchImpl: async () => ({ ok: true, json: async () => feed }) });
assert.strictEqual(ok.fromCache, false);
assert.ok(storage.data[CACHE_KEY]);
const offline = await loadRepoStatus({ storage, fetchImpl: async () => { throw new Error("offline"); } });
assert.strictEqual(offline.fromCache, true);
assert.strictEqual(offline.feed.sites.length, 1);
assert.strictEqual(await loadRepoStatus({ storage: memory(), fetchImpl: async () => ({ ok: false, status: 404 }) }), null);

const at = (iso) => new Date(iso).getTime();
assert.match(describeFreshness(ok, at("2026-12-28T13:00:00Z")), /^Checked /);
assert.match(describeFreshness(ok, at("2026-12-31T13:00:00Z")), /may be out of date/);
assert.match(describeFreshness(offline, at("2026-12-28T13:00:00Z")), /Could not reach/);

// The same address is never added twice, with or without a trailing slash.
const tool = siteToTool(parsed.sites[0], []);
assert.strictEqual(tool.name, "pulse");
assert.strictEqual(siteToTool(parsed.sites[0], [{ ...tool, name: "Other", url: "https://P.test" }]), null);

console.log("repo-status.test.js: all assertions passed");
