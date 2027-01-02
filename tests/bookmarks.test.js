import assert from "node:assert";
import { bookmarkToTool, groupNewBookmarks, parseBookmarks } from "../lib/bookmarks.js";

const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DL><p>
  <DT><H3 PERSONAL_TOOLBAR_FOLDER="true">Bookmarks bar</H3>
  <DL><p>
    <DT><A HREF="https://mail.test/?a=1&amp;b=2" ICON="data:x">Mail &amp; more</A>
    <DT><H3>Work</H3>
    <DL><p>
      <DT><A HREF="https://docs.test/">Docs</A>
      <DT><A HREF="https://docs.test">Docs again</A>
      <DT><A HREF="javascript:alert(1)">Bad</A>
      <DT><A HREF="https://img.test/"><img src=x onerror=alert(1)></A>
    </DL><p>
    <DT><A HREF='https://after.test/'>After</A>
  </DL><p>
</DL>`;

const links = parseBookmarks(html);
assert.deepStrictEqual(links.map((l) => [l.name, l.folder]), [
  ["Mail & more", "Bookmarks"], ["Docs", "Work"], ["Docs again", "Work"], ["img.test", "Work"], ["After", "Bookmarks"],
]);
assert.strictEqual(links[0].url, "https://mail.test/?a=1&b=2");

const groups = groupNewBookmarks(links, [{ url: "https://after.test" }]);
assert.deepStrictEqual(groups.map((g) => [g.name, g.items.length]), [["Work", 2], ["Bookmarks", 1]]);

const tool = bookmarkToTool(links[1]);
assert.deepStrictEqual([tool.name, tool.category, tool.description, tool.pinned], ["Docs", "Work", "docs.test", false]);
assert.deepStrictEqual(parseBookmarks("not bookmarks"), []);
