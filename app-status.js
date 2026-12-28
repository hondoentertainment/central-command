import { renderNav } from "./lib/nav.js";
import { showToast } from "./lib/toast.js";
import { loadStoredTools, saveStoredToolsSynced } from "./lib/storage.js";
import { createFallbackMetadataMap, hydrateTools, normalizePinRanks } from "./lib/tool-model.js";
import { ALL_PRESET_TOOLS, DEFAULT_TOOLS } from "./data/presets.js";
import { describeFreshness, loadRepoStatus, siteToTool } from "./lib/repo-status.js";

const SITE_STATE = {
  up: "Up",
  down: "Down",
  protected: "Asks for a sign-in",
  unknown: "Did not answer",
};

const fallbackMetadata = createFallbackMetadataMap(ALL_PRESET_TOOLS);
const note = document.querySelector("#statusNote");
const eventList = document.querySelector("#statusEvents");
const siteList = document.querySelector("#statusSites");

let sites = [];
let tools = loadStoredTools((value) => hydrateTools(value, fallbackMetadata), DEFAULT_TOOLS);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function openLink(href, label, name) {
  const a = el("a", "ghost-button", label);
  a.href = href;
  a.target = "_blank";
  a.rel = "noreferrer";
  a.setAttribute("aria-label", `${label}: ${name}`);
  return a;
}

function row(title, detail, actions, level) {
  const li = el("li", "repo-status__row");
  if (level) li.append(el("span", `repo-status__level repo-status__level--${level}`, level));
  const body = el("div", "repo-status__body");
  body.append(el("strong", "", title), el("p", "", detail));
  const buttons = el("div", "repo-status__actions");
  buttons.append(...actions);
  li.append(body, buttons);
  return li;
}

function renderSites(query = "") {
  const q = query.trim().toLowerCase();
  const shown = sites.filter((s) => `${s.name} ${s.description}`.toLowerCase().includes(q));
  siteList.replaceChildren(
    ...shown.map((site) => {
      const add = el("button", "ghost-button", "Add to deck");
      add.type = "button";
      add.setAttribute("aria-label", `Add to deck: ${site.name}`);
      const markAdded = () => {
        add.disabled = true;
        add.textContent = "In your deck";
      };
      if (!siteToTool(site, tools)) markAdded();
      add.addEventListener("click", async () => {
        const tool = siteToTool(site, tools);
        if (!tool) return;
        tools = normalizePinRanks([...tools, tool]);
        await saveStoredToolsSynced(tools);
        markAdded();
        showToast(`${site.name} added to your deck.`, "success");
      });
      const detail = [SITE_STATE[site.state], site.description].filter(Boolean).join(". ");
      return row(site.name, detail, [openLink(site.url, "Open", site.name), add]);
    })
  );
  if (!shown.length) siteList.append(el("li", "inline-empty-state", "No live sites match."));
}

async function init() {
  renderNav("status");
  const result = await loadRepoStatus();
  if (!result) {
    note.textContent = "Could not load the latest check. Try again later, or open the full dashboard.";
    return;
  }
  note.textContent = describeFreshness(result);
  const { events } = result.feed;
  eventList.replaceChildren(
    ...events.map((e) => row(e.title, e.detail, [openLink(e.link, "Open", e.title)], e.severity))
  );
  if (!events.length) eventList.append(el("li", "inline-empty-state", "Nothing needs attention."));

  sites = result.feed.sites;
  document.querySelector("#sitesPanel").hidden = false;
  document.querySelector("#siteSearch").addEventListener("input", (e) => renderSites(e.target.value));
  renderSites();
}

init();
