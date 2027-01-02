import assert from "node:assert";
import { describeTimes, findRoutines, splitSessions, suggestNow } from "../lib/patterns.js";

const at = (day, hour, minute = 0) => new Date(2027, 0, day, hour, minute).getTime(); // January 4, 2027 is a Monday
const entry = (toolId, when) => ({ toolId, at: when });

// Suggestions follow the time of day
const log = [4, 5, 6, 7].flatMap((d) => [entry("mail", at(d, 8)), entry("mail", at(d, 8, 20)), entry("news", at(d, 20))]);
log.push(entry("once", at(7, 8)));
log.sort((a, b) => a.at - b.at);
const morning = suggestNow(log, at(8, 8, 10));
assert.deepStrictEqual(morning.map((s) => s.toolId), ["mail"]);
assert.strictEqual(morning[0].reason, "Opened on 4 weekday mornings");
assert.deepStrictEqual(suggestNow(log, at(8, 20)).map((s) => s.toolId), ["news"]);
assert.deepStrictEqual(suggestNow(log, at(8, 14)), []);

// A tool opened a moment ago is not suggested again, and future entries are ignored
assert.deepStrictEqual(suggestNow([...log, entry("mail", at(8, 8, 5))], at(8, 8, 10)), []);
assert.deepStrictEqual(suggestNow(log, at(1, 8)), []);

// Midnight does not split a habit
const late = [4, 5, 6].map((d) => entry("sleep", at(d, 23, 50)));
assert.strictEqual(suggestNow(late, at(8, 0, 10))[0].toolId, "sleep");

// The same weekday outranks other days
const mixed = [
  ...[4, 11, 18].map((d) => entry("monday", at(d, 9))),
  ...[5, 12, 19].map((d) => entry("tuesday", at(d, 9))),
].sort((a, b) => a.at - b.at);
assert.strictEqual(suggestNow(mixed, at(25, 9))[0].toolId, "monday");
assert.strictEqual(suggestNow(mixed, at(25, 9))[0].reason, "Opened on 3 Monday mornings");

assert.strictEqual(describeTimes([new Date(2027, 0, 9, 9), new Date(2027, 0, 10, 9)]), "weekend mornings");
assert.strictEqual(describeTimes([new Date(2027, 0, 8, 9), new Date(2027, 0, 9, 9)]), "mornings");

// Sessions end after ten quiet minutes
assert.strictEqual(splitSessions([entry("a", 0), entry("b", 600_000), entry("c", 1_200_001)]).length, 2);

// A routine is found with its usual order, and stray tools stay out of it
const routine = [4, 5, 6].flatMap((d) => [entry("mail", at(d, 8)), entry("cal", at(d, 8, 1)), entry(`odd${d}`, at(d, 8, 2)), entry("tasks", at(d, 8, 3))]);
const [found, ...rest] = findRoutines(routine);
assert.deepStrictEqual(found.toolIds, ["mail", "cal", "tasks"]);
assert.strictEqual(found.when, "weekday mornings");
assert.strictEqual(found.days, 3);
assert.deepStrictEqual(rest, []);

// Two days are not a habit; saved or dismissed ones, and parts of them, are not offered again
assert.deepStrictEqual(findRoutines(routine.slice(0, 8)), []);
assert.deepStrictEqual(findRoutines(routine, { skip: new Set([found.key]) }), []);

// A full log stays fast
const big = Array.from({ length: 1500 }, (_, i) => entry(`t${i % 23}`, at(1, 0) + i * 7 * 60_000));
const start = Date.now();
findRoutines(big);
suggestNow(big, at(20, 9));
assert.ok(Date.now() - start < 1000, "pattern search took too long");
