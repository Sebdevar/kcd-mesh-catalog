// Daily limits, counted in Workers KV. Counts are approximate (KV is eventually consistent), which is fine here.
export const UPLOADS_PER_IP = 25;
export const UPLOADS_PER_DAY = 60;
export const FAILED_PASSCODES_PER_IP = 10;
// where a mapper who reaches a limit can ask for the bypass passcode, which skips the limits
export const BYPASS_HINT = "To upload more, ask Thornholt on Discord for a bypass passcode.";
const TWO_DAYS = 2 * 24 * 3600;

async function count(kv, key) {
  return Number(await kv.get(key)) || 0;
}

async function increment(kv, key) {
  await kv.put(key, String((await count(kv, key)) + 1), { expirationTtl: TWO_DAYS });
}

/** Counts an upload from `ip` on `day` (YYYY-MM-DD); returns why it is refused, or null. */
export async function takeUpload(kv, ip, day) {
  if ((await count(kv, `ip:${ip}:${day}`)) >= UPLOADS_PER_IP) return `Only ${UPLOADS_PER_IP} uploads a day from one connection. ${BYPASS_HINT}`;
  if ((await count(kv, `all:${day}`)) >= UPLOADS_PER_DAY) return `The catalogue takes ${UPLOADS_PER_DAY} uploads a day and has had them. ${BYPASS_HINT}`;
  await increment(kv, `ip:${ip}:${day}`);
  await increment(kv, `all:${day}`);
  return null;
}

export async function tooManyFailures(kv, ip, day) {
  return (await count(kv, `fail:${ip}:${day}`)) >= FAILED_PASSCODES_PER_IP;
}

export async function recordFailedPasscode(kv, ip, day) {
  await increment(kv, `fail:${ip}:${day}`);
}
