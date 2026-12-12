// Tag names and suggestions. Pure functions with no DOM, shared by the page and the relay Worker
// (the relay imports this file, so keep it free of browser-only APIs).

export const MAX_TAG_LENGTH = 30;
export const INVALID_TAG_NAME = `Not a valid tag name: use 1 to ${MAX_TAG_LENGTH} letters, digits, spaces, hyphens or apostrophes.`;

const ALLOWED = /^[\p{L}\p{N}' -]+$/u;

/** NFC-normalized, trimmed, inner whitespace collapsed; null when not a string, empty, too long or using other characters. */
export function cleanTagName(raw) {
  if (typeof raw !== "string") return null;
  const name = raw.normalize("NFC").trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > MAX_TAG_LENGTH || !ALLOWED.test(name)) return null;
  return name;
}

/** The tag every mesh with other materials gets, worked out from data/meshes.json (see Catalogue). Nobody adds it by hand. */
export const VARIANTS_TAG = "Variants";
const PROTECTED_TAGS = [VARIANTS_TAG];

/** The protected tag `name` stands for (in any case, or as a plural or singular: "variant"), or undefined. */
export const protectedTag = (name) => findTagLike(PROTECTED_TAGS, name);

export const protectedTagMessage = (name) => `${name} is set by the catalogue itself and cannot be added by hand.`;

/** A tag's count in a counts map; 0 when absent. Reads own properties only, so a tag named "constructor" is safe. */
export function countOf(counts, name) {
  return Object.hasOwn(counts, name) ? counts[name] : 0;
}

/** True when `list` holds `name`, ignoring case (tag uniqueness ignores case). */
export function includesTag(list, name) {
  const key = name.toLowerCase();
  return list.some((tag) => tag.toLowerCase() === key);
}

/** Lowercased name plus each plural-stripped form (final "s", then "es") that keeps 3+ characters. For matching only. */
export function tagKeys(name) {
  const key = name.toLowerCase();
  const keys = [key];
  if (key.endsWith("s") && key.length - 1 >= 3) keys.push(key.slice(0, -1));
  if (key.endsWith("es") && key.length - 2 >= 3) keys.push(key.slice(0, -2));
  return keys;
}

/** The tag in `list` that `name` already stands for: one differing only in case first, else a plural or singular form
 * of it (sharing a tagKeys key, "Fences" for "Fence"); undefined when none. */
export function findTagLike(list, name) {
  const keys = tagKeys(name);
  return list.find((tag) => tag.toLowerCase() === keys[0]) ?? list.find((tag) => tagKeys(tag).some((key) => keys.includes(key)));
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

/** Smallest edit distance between any key of the name (or of one word) and any input key, typo-limited; else null. */
function typoDistance(name, inputKeys) {
  let best = null;
  for (const inputKey of inputKeys) {
    if (inputKey.length < 3) continue; // too short for typos to mean anything
    const limit = typoLimit(inputKey);
    for (const candidate of [name, ...name.split(" ")].flatMap(tagKeys)) {
      const distance = Math.min(editDistance(candidate, inputKey), editDistance(candidate.slice(0, inputKey.length), inputKey));
      if (distance <= limit && (best === null || distance < best)) best = distance;
    }
  }
  return best;
}

/** 0 prefix of the name, 1 prefix of a word in it, 2 within typo distance, null no match. */
function matchRank(name, inputKeys) {
  const startsWithInput = (key) => inputKeys.some((inputKey) => key.startsWith(inputKey));
  if (tagKeys(name).some(startsWithInput)) return 0;
  if (name.split(" ").flatMap(tagKeys).some(startsWithInput)) return 1;
  return typoDistance(name, inputKeys) === null ? null : 2;
}

/** Sorts tag names most-used first, then by name. */
export function byCountThenName(counts) {
  return (a, b) => (countOf(counts, b) - countOf(counts, a)) || a.localeCompare(b);
}

/** Up to `limit` existing tag names for what was typed; empty input gives the most-used tags. */
export function suggestTags(input, counts, limit = 8) {
  const text = typeof input === "string" ? input.trim() : "";
  const names = Object.keys(counts);
  if (!text) return names.sort(byCountThenName(counts)).slice(0, limit);
  const inputKeys = tagKeys(text);
  const ranked = [];
  for (const name of names) {
    const rank = matchRank(name, inputKeys);
    if (rank !== null) ranked.push({ name, rank });
  }
  const tie = byCountThenName(counts);
  ranked.sort((a, b) => (a.rank - b.rank) || tie(a.name, b.name));
  return ranked.slice(0, limit).map((entry) => entry.name);
}

/** The existing tag differing only in case (same: true, use silently, as the relay matches), else the nearest plural
 * form or typo (same: false, ask first; plural forms rank ahead of typos), else null. */
export function closeTag(input, counts) {
  const text = typeof input === "string" ? input.trim() : "";
  if (!text) return null;
  const inputKeys = tagKeys(text);
  const exact = Object.keys(counts).find((name) => name.toLowerCase() === inputKeys[0]);
  if (exact !== undefined) return { name: exact, same: true };
  const limit = typoLimit(inputKeys[0]);
  let best = null;
  for (const name of Object.keys(counts)) {
    const keys = tagKeys(name);
    const distance = keys.some((key) => inputKeys.includes(key))
      ? 0
      : Math.min(...keys.flatMap((key) => inputKeys.map((inputKey) => editDistance(key, inputKey))));
    if (distance > limit) continue;
    if (!best || distance < best.distance || (distance === best.distance && countOf(counts, name) > countOf(counts, best.name))) {
      best = { name, distance };
    }
  }
  return best && { name: best.name, same: false };
}
