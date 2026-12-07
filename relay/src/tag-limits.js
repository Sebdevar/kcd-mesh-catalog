// Daily tag limits, counted in D1 (tag_counts) so they are exact. Upload limits stay in KV (limits.js).
export const TAG_ADDS_PER_IP = 200;
export const NEW_TAGS_PER_IP = 20;
export const TAG_ADDS_PER_DAY = 1000;

async function count(db, key) {
  const row = await db.prepare("SELECT n FROM tag_counts WHERE key = ?").bind(key).first();
  return row ? row.n : 0;
}

const increment = (db, key) =>
  db.prepare("INSERT INTO tag_counts (key, n) VALUES (?, 1) ON CONFLICT(key) DO UPDATE SET n = n + 1").bind(key).run();

/** Counts a tag addition from `ip` on `day` (YYYY-MM-DD); returns why it is refused, or null. `isNew` is true for a tag nobody used before. */
export async function takeTagAddition(db, ip, day, isNew) {
  if ((await count(db, `add:${ip}:${day}`)) >= TAG_ADDS_PER_IP) return `Only ${TAG_ADDS_PER_IP} tags a day from one connection. Try again tomorrow.`;
  if (isNew && (await count(db, `new:${ip}:${day}`)) >= NEW_TAGS_PER_IP) return `Only ${NEW_TAGS_PER_IP} new tags a day from one connection. Try again tomorrow.`;
  if ((await count(db, `add:all:${day}`)) >= TAG_ADDS_PER_DAY) return `The catalogue takes ${TAG_ADDS_PER_DAY.toLocaleString("en-US")} tags a day and has had them. Try again tomorrow.`;
  await increment(db, `add:${ip}:${day}`);
  if (isNew) await increment(db, `new:${ip}:${day}`);
  await increment(db, `add:all:${day}`);
  return null;
}

/** Deletes the counts of every day except `day` and the day before. */
export async function forgetOldCounts(db, day) {
  const yesterday = new Date(Date.parse(day) - 24 * 3600 * 1000).toISOString().slice(0, 10);
  await db.prepare("DELETE FROM tag_counts WHERE key NOT LIKE ? AND key NOT LIKE ?").bind(`%:${day}`, `%:${yesterday}`).run();
}
