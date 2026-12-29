/** Every page and every module it loads must be precached, or it breaks offline. */
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path), "utf8");

const precached = new Set(
  [...read("service-worker.js").matchAll(/^ {2}BASE \+ "\/([^"]+)",$/gm)].map((match) => match[1])
);

const needed = new Set();
function addModule(path) {
  // Generated or local-only files (Firebase config) are absent from the repo and optional.
  if (needed.has(path) || !existsSync(join(root, path))) return;
  needed.add(path);
  for (const [, specifier] of read(path).matchAll(/^(?:import|export)\s[^;]*?["'](\.[^"']+)["'];?/gm)) {
    addModule(normalize(join(dirname(path), specifier)));
  }
}

for (const page of readdirSync(root).filter((name) => name.endsWith(".html"))) {
  needed.add(page);
  for (const [, src] of read(page).matchAll(/<script[^>]+src="\.?\/?([^":]+\.js)"/g)) addModule(src);
}

const missing = [...needed].filter((path) => !precached.has(path)).sort();
assert.deepEqual(missing, [], `Add to PRECACHE in service-worker.js: ${missing.join(", ")}`);

const stale = [...precached].filter((path) => !existsSync(join(root, path)));
assert.deepEqual(stale, [], `PRECACHE lists missing files: ${stale.join(", ")}`);

console.log("service-worker.test.js passed");
