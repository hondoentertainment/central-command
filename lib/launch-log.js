import { recordLaunch } from "./tool-model.js";

/**
 * Every launch with its time, kept in this browser only. Launch history keeps
 * just the latest time per tool, which is not enough to learn a habit from.
 */
export const LAUNCH_LOG_KEY = "central-command.launch-log.v1";
export const MAX_LOG = 1500;

/** @returns {Array<{ toolId: string, at: number }>} Oldest first. */
export function readLaunchLog(storage = localStorage) {
  try {
    const raw = JSON.parse(storage.getItem(LAUNCH_LOG_KEY));
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((e) => Array.isArray(e) && typeof e[0] === "string" && Number.isFinite(e[1]))
      .map(([toolId, at]) => ({ toolId, at }))
      .sort((a, b) => a.at - b.at);
  } catch {
    return [];
  }
}

export function logLaunch(toolId, at = Date.now(), storage = localStorage) {
  const entries = [...readLaunchLog(storage), { toolId, at }].slice(-MAX_LOG);
  try {
    storage.setItem(LAUNCH_LOG_KEY, JSON.stringify(entries.map((e) => [e.toolId, e.at])));
  } catch {
    // A full or blocked store only costs the suggestions.
  }
}

export function clearLaunchLog(storage = localStorage) {
  try {
    storage.removeItem(LAUNCH_LOG_KEY);
  } catch {
    // Nothing was stored.
  }
}

/** Record a launch in both places. Returns the new launch history. */
export function trackLaunch(history, toolId) {
  logLaunch(toolId);
  return recordLaunch(history, toolId);
}
