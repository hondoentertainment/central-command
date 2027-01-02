/** Finds habits in the launch log. Pure: the log and the time are passed in. */
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
export const SESSION_GAP = 10 * MINUTE;
const JUST_OPENED = 30 * MINUTE;
const MIN_DAYS = 3;

const isWeekend = (date) => date.getDay() === 0 || date.getDay() === 6;
const dayKey = (at) => new Date(at).toDateString();
const minuteOfDay = (date) => date.getHours() * 60 + date.getMinutes();

export function dayPart(date) {
  const hour = date.getHours();
  if (hour < 5) return "night";
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return hour < 22 ? "evening" : "night";
}

/** "weekday mornings", "Friday evenings", "mornings": the narrowest name that fits every date. */
export function describeTimes(dates) {
  const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const parts = new Map();
  for (const d of dates) parts.set(dayPart(d), (parts.get(dayPart(d)) ?? 0) + 1);
  const part = [...parts].sort((a, b) => b[1] - a[1])[0][0];
  const days = new Set(dates.map((d) => d.getDay()));
  if (days.size === 1) return `${names[[...days][0]]} ${part}s`;
  if (dates.every(isWeekend)) return `weekend ${part}s`;
  if (!dates.some(isWeekend)) return `weekday ${part}s`;
  return `${part}s`;
}

/**
 * Tools usually opened around this time. Closeness in time of day, the kind of
 * day and how recent a launch was all count, and a tool needs three separate
 * days behind it before it is suggested.
 */
export function suggestNow(log, now = Date.now(), { limit = 4 } = {}) {
  const here = new Date(now);
  const byTool = new Map();
  for (const entry of log) {
    if (entry.at > now) continue;
    const then = new Date(entry.at);
    const apart = Math.abs(minuteOfDay(then) - minuteOfDay(here));
    const distance = Math.min(apart, 1440 - apart);
    if (distance > 120) continue;
    const day = then.getDay() === here.getDay() ? 1 : isWeekend(then) === isWeekend(here) ? 0.7 : 0.2;
    const age = 0.5 ** ((now - entry.at) / (21 * DAY));
    const found = byTool.get(entry.toolId) ?? { score: 0, days: new Map() };
    const weight = Math.exp(-((distance / 75) ** 2)) * day * age;
    // Opening a tool ten times in one morning is one habit, not ten.
    const key = dayKey(entry.at);
    const best = found.days.get(key);
    if (!best || best.weight < weight) {
      found.score += weight - (best?.weight ?? 0);
      found.days.set(key, { weight, then });
    }
    byTool.set(entry.toolId, found);
  }
  const justOpened = new Set(log.filter((e) => now - e.at >= 0 && now - e.at < JUST_OPENED).map((e) => e.toolId));
  return [...byTool]
    .filter(([id, f]) => f.days.size >= MIN_DAYS && !justOpened.has(id))
    .sort((a, b) => b[1].score - a[1].score)
    .slice(0, limit)
    .map(([toolId, f]) => ({
      toolId,
      days: f.days.size,
      reason: `Opened on ${f.days.size} ${describeTimes([...f.days.values()].map((d) => d.then))}`,
    }));
}

/** Launches less than ten minutes apart belong together. */
export function splitSessions(log) {
  const sessions = [];
  for (const entry of log) {
    const last = sessions.at(-1);
    if (last && entry.at - last.at(-1).at <= SESSION_GAP) last.push(entry);
    else sessions.push([entry]);
  }
  return sessions;
}

export const routineKey = (toolIds) => [...toolIds].sort().join("|");

/**
 * Groups of two to six tools opened together on three or more days, ordered the
 * way they are usually opened. `skip` holds keys already saved or turned down.
 */
export function findRoutines(log, { skip = new Set(), limit = 2 } = {}) {
  const sessions = splitSessions(log)
    .map((s) => ({ at: s[0].at, ids: [...new Set(s.map((e) => e.toolId))] }))
    .filter((s) => s.ids.length >= 2)
    .slice(-200);

  const candidates = new Map();
  const consider = (ids) => {
    if (ids.length >= 2 && ids.length <= 6) candidates.set(routineKey(ids), ids);
  };
  sessions.forEach((a, i) => {
    consider(a.ids);
    for (const b of sessions.slice(i + 1)) consider(a.ids.filter((id) => b.ids.includes(id)));
  });

  const found = [];
  for (const [key, ids] of candidates) {
    const matches = sessions.filter((s) => ids.every((id) => s.ids.includes(id)));
    const days = new Set(matches.map((m) => dayKey(m.at))).size;
    if (days < MIN_DAYS) continue;
    const place = (id) => matches.reduce((sum, m) => sum + m.ids.indexOf(id), 0);
    found.push({ key, days, toolIds: [...ids].sort((a, b) => place(a) - place(b)), when: describeTimes(matches.map((m) => new Date(m.at))) });
  }
  // A longer routine says more, and a group inside one already listed says nothing new.
  found.sort((a, b) => b.days * (b.toolIds.length - 1) - a.days * (a.toolIds.length - 1) || a.key.localeCompare(b.key));
  const known = [...skip].map((k) => k.split("|"));
  const kept = [];
  for (const r of found) {
    const inside = (set) => r.toolIds.every((id) => set.includes(id));
    if (known.some(inside) || kept.some((k) => inside(k.toolIds) || k.toolIds.every((id) => r.toolIds.includes(id)))) continue;
    kept.push(r);
  }
  return kept.slice(0, limit);
}
