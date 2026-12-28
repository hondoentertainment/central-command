import { getToolSignature, normalizeUrl, sanitizeTool } from "./tool-model.js";

/** Written daily by github.com/hondoentertainment/portfolio-ops. */
export const FEED_URL =
  "https://raw.githubusercontent.com/hondoentertainment/portfolio-ops/main/public/data/portfolio-context.json";
export const CACHE_KEY = "central-command.repo-status.v1";
export const STALE_HOURS = 36;

const isWebUrl = (value) => typeof value === "string" && /^https?:\/\//i.test(value);

/** Keep only the fields this page uses. Returns null for anything that is not a version 2 feed. */
export function parseFeed(data) {
  if (data?.version !== 2 || !Array.isArray(data.events) || !Array.isArray(data.repos)) return null;
  return {
    generatedAt: data.generatedAt,
    events: data.events
      .filter((e) => typeof e?.title === "string" && isWebUrl(e.link))
      .map(({ title, detail, severity, link }) => ({ title, detail: detail ?? "", severity, link })),
    sites: data.repos
      .filter((r) => isWebUrl(r?.site?.url))
      .map((r) => ({ name: r.name, description: r.description ?? "", url: r.site.url, state: r.site.state }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

function readCache(storage) {
  try {
    return JSON.parse(storage.getItem(CACHE_KEY));
  } catch {
    return null;
  }
}

/** Latest feed, or the copy from the last visit when it cannot be reached. Null when there is neither. */
export async function loadRepoStatus({ fetchImpl = fetch, storage = localStorage } = {}) {
  try {
    const res = await fetchImpl(FEED_URL);
    if (!res.ok) throw new Error(`Feed answered ${res.status}`);
    const feed = parseFeed(await res.json());
    if (!feed) throw new Error("Unexpected feed format");
    try {
      storage.setItem(CACHE_KEY, JSON.stringify(feed));
    } catch {
      // A full or blocked store only costs the offline copy.
    }
    return { feed, fromCache: false };
  } catch {
    const feed = readCache(storage);
    return feed ? { feed, fromCache: true } : null;
  }
}

export function describeFreshness({ feed, fromCache }, now = Date.now()) {
  const when = new Date(feed.generatedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  if (fromCache) return `Could not reach the latest check. Showing the copy from ${when}.`;
  if (now - new Date(feed.generatedAt) > STALE_HOURS * 3_600_000) {
    return `Last checked ${when}. The daily check has missed a run, so this may be out of date.`;
  }
  return `Checked ${when}.`;
}

/** A repo's site as a deck tool, or null when the deck already has that address. */
export function siteToTool(site, tools) {
  const tool = sanitizeTool({
    name: site.name,
    url: site.url,
    category: "Workspace",
    description: site.description || "Live site from your repos.",
  });
  if (!tool) return null;
  const address = (url) => normalizeUrl(url).replace(/\/+$/, "").toLowerCase();
  const taken = tools.some(
    (t) => address(t.url) === address(tool.url) || getToolSignature(t) === getToolSignature(tool)
  );
  return taken ? null : tool;
}
