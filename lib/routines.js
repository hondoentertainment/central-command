import { routineKey } from "./patterns.js";

/** Saved routines: a name and the tools it opens, in order. Kept in this browser. */
export const ROUTINES_KEY = "central-command.routines.v1";
const DISMISSED_KEY = "central-command.routines-dismissed.v1";
export const MAX_ROUTINES = 20;
export const MAX_TOOLS = 10;

const read = (key, storage) => {
  try {
    const value = JSON.parse(storage.getItem(key));
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
};
const write = (key, value, storage) => {
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};

/** Anything from storage or a backup file passes through here. */
export function sanitizeRoutines(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((r) => {
      const name = typeof r?.name === "string" ? r.name.trim().slice(0, 60) : "";
      const toolIds = Array.isArray(r?.toolIds)
        ? [...new Set(r.toolIds.filter((id) => typeof id === "string" && id))].slice(0, MAX_TOOLS)
        : [];
      if (!name || !toolIds.length) return null;
      return { id: typeof r.id === "string" && r.id ? r.id : crypto.randomUUID(), name, toolIds };
    })
    .filter(Boolean)
    .slice(0, MAX_ROUTINES);
}

export const loadRoutines = (storage = localStorage) => sanitizeRoutines(read(ROUTINES_KEY, storage));
export const saveRoutines = (routines, storage = localStorage) =>
  write(ROUTINES_KEY, sanitizeRoutines(routines), storage);

export const dismissRoutine = (toolIds, storage = localStorage) =>
  write(DISMISSED_KEY, [...new Set([...read(DISMISSED_KEY, storage), routineKey(toolIds)])].slice(-100), storage);

/** Keys that should not be suggested again. */
export const knownKeys = (routines, storage = localStorage) =>
  new Set([...routines.map((r) => routineKey(r.toolIds)), ...read(DISMISSED_KEY, storage)]);

/**
 * Open tools one after another from a single click. Browsers often allow only
 * the first new tab, so this stops at the first refusal and returns what is
 * left for the page to offer one at a time.
 */
export function openInOrder(tools, open) {
  const opened = [];
  for (const tool of tools) {
    if (!open(tool)) break;
    opened.push(tool);
  }
  return { opened, left: tools.slice(opened.length) };
}
