// Daily tag limits, counted in D1 (tag_counts) so they are exact. Upload limits stay in KV (limits.js).
import { dayOf } from "./http.js";

export const TAG_ADDS_PER_IP = 200;
export const NEW_TAGS_PER_IP = 20;
export const TAG_ADDS_PER_DAY = 1000;
export const NEW_TAGS_PER_DAY = 100;

/** The address that limits are counted for: an IPv4 address as is, an IPv6 address as its /64 (a visitor controls the whole /64). */
export function clientKey(ip) {
  if (!ip.includes(":")) return ip;
  const [head, tail, ...extra] = ip.split("::");
  if (extra.length) return ip;
  const groups = (text) => (text ? text.split(":").flatMap((g) => (g.includes(".") ? ["0", "0"] : [g])) : []);
  const first = groups(head);
  const last = tail === undefined ? [] : groups(tail);
  const filled = tail === undefined ? first : [...first, ...Array(Math.max(0, 8 - first.length - last.length)).fill("0"), ...last];
  if (filled.length !== 8 || filled.some((g) => !/^[0-9a-f]{1,4}$/i.test(g))) return ip;
  return `${filled.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":")}::/64`;
}

async function count(db, key) {
  const row = await db.prepare("SELECT n FROM tag_counts WHERE key = ?").bind(key).first();
  return row ? row.n : 0;
}

const increment = (db, key) =>
  db.prepare("INSERT INTO tag_counts (key, n) VALUES (?, 1) ON CONFLICT(key) DO UPDATE SET n = n + 1").bind(key).run();

/** Counts a tag addition from `ip` on `day` (YYYY-MM-DD); returns why it is refused, or null. `isNew` is true for a tag nobody used before. */
export async function takeTagAddition(db, rawIp, day, isNew) {
  const ip = clientKey(rawIp);
  if ((await count(db, `add:${ip}:${day}`)) >= TAG_ADDS_PER_IP) return `Only ${TAG_ADDS_PER_IP} tags a day from one IP address. Try again tomorrow.`;
  if (isNew && (await count(db, `new:${ip}:${day}`)) >= NEW_TAGS_PER_IP) return `Only ${NEW_TAGS_PER_IP} new tags a day from one IP address. Try again tomorrow.`;
  if (isNew && (await count(db, `new:all:${day}`)) >= NEW_TAGS_PER_DAY) return `The catalogue takes ${NEW_TAGS_PER_DAY} new tags a day and has had them. Use an existing tag, or try again tomorrow.`;
  if ((await count(db, `add:all:${day}`)) >= TAG_ADDS_PER_DAY) return `The catalogue takes ${TAG_ADDS_PER_DAY.toLocaleString("en-US")} tags a day and has had them. Try again tomorrow.`;
  await increment(db, `add:${ip}:${day}`);
  if (isNew) {
    await increment(db, `new:${ip}:${day}`);
    await increment(db, `new:all:${day}`);
  }
  await increment(db, `add:all:${day}`);
  return null;
}

/** True when the day's first addition has just been counted (the moment to clear old days). */
export async function isFirstOfDay(db, day) {
  return (await count(db, `add:all:${day}`)) === 1;
}

/** Deletes the counts of every day except `day` and the day before. */
export async function forgetOldCounts(db, day) {
  const yesterday = dayOf(Date.parse(day) - 24 * 3600 * 1000);
  await db.prepare("DELETE FROM tag_counts WHERE key NOT LIKE ? AND key NOT LIKE ?").bind(`%:${day}`, `%:${yesterday}`).run();
}
