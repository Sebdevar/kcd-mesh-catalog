// Tag names and suggestions. Pure functions with no DOM, shared by the page and the relay Worker
// (the relay imports this file, so keep it free of browser-only APIs).

export const MAX_TAG_LENGTH = 30;

const ALLOWED = /^[\p{L}\p{N}' -]+$/u;

/** Trimmed, inner whitespace collapsed; null when empty, too long or using other characters. */
export function cleanTagName(raw) {
  const name = String(raw).trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > MAX_TAG_LENGTH || !ALLOWED.test(name)) return null;
  return name;
}

/** Lowercased, with a plural ending dropped (only when 3+ characters remain). For matching only. */
export function tagKey(name) {
  const key = name.toLowerCase();
  if (/(s|x|z|ch|sh)es$/.test(key) && key.length - 2 >= 3) return key.slice(0, -2);
  if (key.endsWith("s") && key.length - 1 >= 3) return key.slice(0, -1);
  return key;
}

/** Levenshtein distance between two strings. */
export function editDistance(a, b) {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = row;
  }
  return previous[b.length];
}

/** Typo allowance: 1 edit for keys up to 5 characters, 2 for longer ones. */
function typoLimit(key) {
  return key.length <= 5 ? 1 : 2;
}

/** 0 prefix of the name, 1 prefix of a word in it, 2 within typo distance, null no match. */
function matchRank(name, inputKey) {
  const key = tagKey(name);
  if (key.startsWith(inputKey)) return 0;
  const wordKeys = name.split(" ").map(tagKey);
  if (wordKeys.some((word) => word.startsWith(inputKey))) return 1;
  const limit = typoLimit(inputKey);
  const near = [key, ...wordKeys].some((candidate) =>
    editDistance(candidate, inputKey) <= limit || editDistance(candidate.slice(0, inputKey.length), inputKey) <= limit);
  return near ? 2 : null;
}

function byCountThenName(counts) {
  return (a, b) => (counts[b] - counts[a]) || a.localeCompare(b);
}

/** Up to `limit` existing tag names for what was typed; empty input gives the most-used tags. */
export function suggestTags(input, counts, limit = 8) {
  const inputKey = tagKey(input.trim());
  const names = Object.keys(counts);
  if (!inputKey) return names.sort(byCountThenName(counts)).slice(0, limit);
  const ranked = [];
  for (const name of names) {
    const rank = matchRank(name, inputKey);
    if (rank !== null) ranked.push({ name, rank });
  }
  const tie = byCountThenName(counts);
  ranked.sort((a, b) => (a.rank - b.rank) || tie(a.name, b.name));
  return ranked.slice(0, limit).map((entry) => entry.name);
}

/** The existing tag with the same key (same: true, use silently) or the nearest typo (same: false), else null. */
export function closeTag(input, counts) {
  const inputKey = tagKey(input.trim());
  if (!inputKey) return null;
  const limit = typoLimit(inputKey);
  let best = null;
  for (const name of Object.keys(counts)) {
    const distance = editDistance(tagKey(name), inputKey);
    if (distance > limit) continue;
    if (!best || distance < best.distance || (distance === best.distance && counts[name] > counts[best.name])) {
      best = { name, distance };
    }
  }
  return best && { name: best.name, same: best.distance === 0 };
}
