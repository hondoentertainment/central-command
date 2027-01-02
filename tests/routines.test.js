import assert from "node:assert";
import { dismissRoutine, knownKeys, loadRoutines, openInOrder, sanitizeRoutines, saveRoutines } from "../lib/routines.js";
import { clearLaunchLog, LAUNCH_LOG_KEY, logLaunch, MAX_LOG, readLaunchLog } from "../lib/launch-log.js";

const store = () => {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
};

// Routines survive storage and lose anything malformed
const s = store();
saveRoutines([{ id: "r1", name: " Morning ", toolIds: ["a", "a", "b", 3] }, { name: "", toolIds: ["a"] }, { name: "x" }, null], s);
assert.deepStrictEqual(loadRoutines(s), [{ id: "r1", name: "Morning", toolIds: ["a", "b"] }]);
assert.deepStrictEqual(sanitizeRoutines("nope"), []);
dismissRoutine(["z", "y"], s);
assert.deepStrictEqual([...knownKeys(loadRoutines(s), s)], ["a|b", "y|z"]);

// Opening stops where the browser does
const tools = ["a", "b", "c"];
assert.deepStrictEqual(openInOrder(tools, () => true), { opened: tools, left: [] });
let n = 0;
assert.deepStrictEqual(openInOrder(tools, () => n++ === 0), { opened: ["a"], left: ["b", "c"] });

// The log is bounded, sorted and tolerant
const l = store();
l.setItem(LAUNCH_LOG_KEY, JSON.stringify([["b", 2], ["a", 1], "junk", [1, 2]]));
assert.deepStrictEqual(readLaunchLog(l).map((e) => e.toolId), ["a", "b"]);
l.setItem(LAUNCH_LOG_KEY, JSON.stringify(Array.from({ length: MAX_LOG }, (_, i) => ["t", i])));
logLaunch("new", MAX_LOG, l);
assert.strictEqual(readLaunchLog(l).length, MAX_LOG);
assert.strictEqual(readLaunchLog(l).at(-1).toolId, "new");
clearLaunchLog(l);
assert.deepStrictEqual(readLaunchLog(l), []);
l.setItem(LAUNCH_LOG_KEY, "{broken");
assert.deepStrictEqual(readLaunchLog(l), []);
