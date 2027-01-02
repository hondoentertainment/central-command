import { collapseWhitespace, normalizeUrl, sanitizeTool } from "./tool-model.js";

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (text) =>
  text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (all, code) => {
    if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? all;
    const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : all;
  });

/** Folders that every browser makes, which say nothing about the links inside. */
const GENERIC = /^(bookmarks?( bar| menu| toolbar)?|favorites( bar)?|other bookmarks|mobile bookmarks|imported.*)$/i;

/**
 * Read the HTML file that Chrome, Edge, Firefox and Safari export. The markup is
 * only scanned for links and folders. It is never added to the page.
 */
export function parseBookmarks(html) {
  const links = [];
  const path = [];
  let pending = null;
  const token = /<h3\b[^>]*>([\s\S]*?)<\/h3>|<(dl)\b[^>]*>|<\/(dl)>|<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  const clean = (text) => collapseWhitespace(decode(text.replace(/<[^>]*>/g, "")));
  for (const [, folder, down, up, attributes, title] of String(html).matchAll(token)) {
    if (folder !== undefined) pending = clean(folder);
    else if (down) {
      path.push(pending);
      pending = null;
    } else if (up) path.pop();
    else if (attributes !== undefined) {
      const href = attributes.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      const url = decode(href?.[1] ?? href?.[2] ?? "").trim();
      if (!/^https?:\/\/\S+$/i.test(url)) continue;
      const named = path.filter((p) => p && !GENERIC.test(p));
      links.push({ name: clean(title) || new URL(url).hostname, url, folder: named.at(-1)?.slice(0, 40) ?? "Bookmarks" });
    }
  }
  return links;
}

const address = (url) => normalizeUrl(url).replace(/\/+$/, "").toLowerCase();

/** Group links by folder and leave out addresses the deck has, or that repeat. */
export function groupNewBookmarks(links, tools) {
  const seen = new Set(tools.map((t) => address(t.url)));
  const folders = new Map();
  for (const link of links) {
    const key = address(link.url);
    if (seen.has(key)) continue;
    seen.add(key);
    folders.set(link.folder, [...(folders.get(link.folder) ?? []), link]);
  }
  return [...folders].map(([name, items]) => ({ name, items })).sort((a, b) => b.items.length - a.items.length);
}

export const bookmarkToTool = (link) =>
  sanitizeTool({
    name: link.name.slice(0, 80),
    url: link.url,
    category: link.folder,
    description: new URL(link.url).hostname.replace(/^www\./, ""),
  });
