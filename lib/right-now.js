import { bookmarkToTool, groupNewBookmarks, parseBookmarks } from "./bookmarks.js";
import { getIconMarkup } from "./icons.js";
import { readLaunchLog } from "./launch-log.js";
import { findRoutines, suggestNow } from "./patterns.js";
import { dismissRoutine, knownKeys, loadRoutines, MAX_ROUTINES, openInOrder, saveRoutines } from "./routines.js";
import { normalizeUrl, sortTools } from "./tool-model.js";
import { showToast } from "./toast.js";

const MAX_IMPORT = 500;
const MAX_FILE = 20_000_000;
const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(className, text, onClick, label) {
  const node = el("button", className, text);
  node.type = "button";
  if (label) node.setAttribute("aria-label", label);
  node.addEventListener("click", onClick);
  return node;
}

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * "Right Now" on Home: tools usually opened at this hour, saved routines, and
 * routines noticed in the launch log. Everything is worked out in the browser.
 *
 * @param {Object} opts
 * @param {() => Array} opts.getTools
 * @param {(tool: Object) => void} opts.recordLaunch
 * @param {(tools: Array) => Promise<void>} opts.addTools
 */
export function setupRightNow({ getTools, recordLaunch, addTools }) {
  const root = $("rightNow");
  /** Tools a browser refused to open, by routine id. */
  const waiting = new Map();

  function open(tool) {
    // "noreferrer" would hide whether the tab opened, so the link back is cut by hand.
    const url = normalizeUrl(tool.url);
    if (!/^https?:/i.test(url)) {
      // Apps and local files never report back, so there is nothing to wait for.
      const link = el("a");
      link.href = url;
      link.click();
      recordLaunch(tool);
      return true;
    }
    const tab = window.open(url, "_blank");
    if (!tab) return false;
    try {
      tab.opener = null;
    } catch {
      // Already on another site, which cannot reach back.
    }
    recordLaunch(tool);
    return true;
  }

  function startRoutine(routine, tools) {
    const { opened, left } = openInOrder(tools, open);
    if (left.length) waiting.set(routine.id, left.map((t) => t.id));
    else waiting.delete(routine.id);
    if (left.length && !opened.length) showToast("Your browser blocked the new tab. Allow pop-ups for this site.", "error");
    render();
    $(`routine-${routine.id}`)?.querySelector("button")?.focus();
  }

  function suggestionLink(tool, reason) {
    const a = el("a", "now-link");
    a.href = normalizeUrl(tool.url);
    a.rel = "noreferrer";
    if (tool.openMode !== "same-tab") a.target = "_blank";
    const icon = el("span", "now-link__icon");
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = getIconMarkup(tool);
    const text = el("span", "now-link__text");
    text.append(el("strong", "", tool.name), el("span", "", reason));
    a.append(icon, text);
    a.addEventListener("click", () => {
      recordLaunch(tool);
      // Let the browser follow the link before it is taken off the page.
      setTimeout(render);
    });
    return a;
  }

  function routineCard(routine, byId) {
    const tools = routine.toolIds.map((id) => byId.get(id)).filter(Boolean);
    if (!tools.length) return null;
    const card = el("article", "routine");
    card.id = `routine-${routine.id}`;
    card.append(el("h3", "", routine.name), el("p", "", tools.map((t) => t.name).join(", ")));
    const actions = el("div", "routine__actions");
    const left = (waiting.get(routine.id) ?? []).map((id) => byId.get(id)).filter(Boolean);
    if (left.length) {
      const done = tools.length - left.length;
      card.append(el("p", "routine__note", `${done} of ${tools.length} open. Your browser opens one tab per click; allow pop-ups for this site to open all at once.`));
      actions.append(
        button("primary-button", `Open ${left[0].name}`, () => startRoutine(routine, left)),
        button("ghost-button", "Stop here", () => { waiting.delete(routine.id); render(); })
      );
    } else {
      actions.append(
        button("primary-button", `Open ${tools.length === 1 ? "it" : `all ${tools.length}`}`, () => startRoutine(routine, tools), `Open routine: ${routine.name}`),
        button("ghost-button", "Delete", () => {
          const before = loadRoutines();
          saveRoutines(before.filter((r) => r.id !== routine.id));
          render();
          showToast(`${routine.name} deleted.`, "info", {
            actionLabel: "Undo",
            onAction: () => { saveRoutines(before); render(); },
          });
        }, `Delete routine: ${routine.name}`)
      );
    }
    card.append(actions);
    return card;
  }

  function foundCard(found, byId) {
    const names = found.toolIds.map((id) => byId.get(id).name);
    const card = el("article", "routine routine--found");
    card.append(
      el("h3", "", "You open these together"),
      el("p", "", names.join(", ")),
      el("p", "routine__note", `On ${found.days} ${found.when}.`)
    );
    const actions = el("div", "routine__actions");
    actions.append(
      button("primary-button", "Save as routine", () => {
        add(capitalize(found.when), found.toolIds);
        render();
      }),
      button("ghost-button", "No thanks", () => { dismissRoutine(found.toolIds); render(); }, `Do not suggest ${names.join(", ")}`)
    );
    card.append(actions);
    return card;
  }

  function add(name, toolIds) {
    const routines = loadRoutines();
    if (routines.length >= MAX_ROUTINES) {
      showToast(`You can keep ${MAX_ROUTINES} routines. Delete one first.`, "error");
      return false;
    }
    const saved = saveRoutines([...routines, { id: crypto.randomUUID(), name, toolIds }]);
    showToast(saved ? `${name} saved.` : "The browser would not save this routine.", saved ? "success" : "error");
    return saved;
  }

  function render() {
    const byId = new Map(getTools().map((t) => [t.id, t]));
    const log = readLaunchLog().filter((e) => byId.has(e.toolId));
    const routines = loadRoutines();
    const suggestions = suggestNow(log).map((s) => suggestionLink(byId.get(s.toolId), s.reason));
    const cards = [
      ...routines.map((r) => routineCard(r, byId)).filter(Boolean),
      ...findRoutines(log, { skip: knownKeys(routines) }).map((f) => foundCard(f, byId)),
    ];
    const parts = [];
    if (suggestions.length) {
      const row = el("div", "now-links");
      row.append(...suggestions);
      parts.push(row);
    }
    if (cards.length) {
      const grid = el("div", "routines");
      grid.append(...cards);
      parts.push(grid);
    }
    if (!suggestions.length) {
      const days = new Set(log.map((e) => new Date(e.at).toDateString())).size;
      parts.unshift(el("p", "right-now__hint", days < 3
        ? "Open tools as usual. After three days, the ones you open at this hour show up here, with groups you open together. This is worked out in your browser and never leaves it."
        : "Nothing you usually open around this hour."));
    }
    root.replaceChildren(...parts);
  }

  // --- New routine ---
  const picked = [];
  function openRoutineDialog() {
    picked.length = 0;
    $("routineForm").reset();
    $("routineError").textContent = "";
    $("routineTools").replaceChildren(
      ...sortTools(getTools()).map((tool) => {
        const label = el("label", "checkbox");
        const box = el("input");
        box.type = "checkbox";
        const order = el("span", "sheet__order");
        box.addEventListener("change", () => {
          if (box.checked) picked.push(tool.id);
          else picked.splice(picked.indexOf(tool.id), 1);
          for (const other of $("routineTools").querySelectorAll("[data-id]")) {
            const place = picked.indexOf(other.dataset.id);
            other.textContent = place === -1 ? "" : String(place + 1);
          }
        });
        order.dataset.id = tool.id;
        label.append(box, ` ${tool.name}`, order);
        return label;
      })
    );
    $("routineDialog").showModal();
  }
  $("newRoutineBtn").addEventListener("click", openRoutineDialog);
  $("routineForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const name = $("routineName").value.trim();
    if (!name || !picked.length || picked.length > 10) {
      $("routineError").textContent = !name ? "Give the routine a name." : picked.length ? "A routine can hold ten tools." : "Tick at least one tool.";
      return;
    }
    if (add(name, [...picked])) $("routineDialog").close();
    render();
  });

  // --- Bookmarks ---
  let folders = [];
  $("importBookmarksBtn").addEventListener("click", () => $("bookmarksInput").click());
  $("bookmarksInput").addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > MAX_FILE) return showToast("That file is too large to be a bookmarks export.", "error");
    const links = parseBookmarks(await file.text());
    if (!links.length) {
      return showToast("No bookmarks found. Use the HTML file from your browser's bookmark manager, under Export.", "error");
    }
    folders = groupNewBookmarks(links, getTools());
    if (!folders.length) return showToast("Your deck already has all of these.", "info");
    $("bookmarksSummary").textContent = `${links.length} bookmarks read. Repeats and ones already in your deck are left out. Each folder becomes a category.`;
    $("bookmarkFolders").replaceChildren(
      ...folders.map((folder, i) => {
        const label = el("label", "checkbox");
        const box = el("input");
        box.type = "checkbox";
        box.value = String(i);
        box.addEventListener("change", countPicked);
        label.append(box, ` ${folder.name} (${folder.items.length})`);
        return label;
      })
    );
    countPicked();
    $("bookmarksDialog").showModal();
  });

  const pickedLinks = () =>
    [...$("bookmarkFolders").querySelectorAll("input:checked")].flatMap((box) => folders[Number(box.value)].items);

  function countPicked() {
    const count = pickedLinks().length;
    const over = count > MAX_IMPORT;
    $("bookmarksAddBtn").disabled = !count || over;
    $("bookmarksAddBtn").textContent = over ? `Choose ${MAX_IMPORT} or fewer` : count ? `Add ${count} to deck` : "Choose a folder";
  }

  $("bookmarksForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const tools = pickedLinks().map(bookmarkToTool).filter(Boolean);
    $("bookmarksDialog").close();
    await addTools(tools);
    showToast(`${tools.length} bookmarks added to your deck.`, "success");
  });

  for (const dialog of [$("routineDialog"), $("bookmarksDialog")]) {
    dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
  }

  // The hour moves on while the page stays open.
  window.setInterval(() => { if (!document.hidden && !root.contains(document.activeElement)) render(); }, 5 * 60_000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });

  return { render };
}
