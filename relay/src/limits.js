// Daily limits, counted in Workers KV. Counts are approximate (KV is eventually consistent), which is fine here.
export const UPLOADS_PER_IP = 10;
export const UPLOADS_PER_DAY = 60;
export const FAILED_PASSCODES_PER_IP = 10;
const TWO_DAYS = 2 * 24 * 3600;

async function count(kv, key) {
  return Number(await kv.get(key)) || 0;
}

async function increment(kv, key) {
  await kv.put(key, String((await count(kv, key)) + 1), { expirationTtl: TWO_DAYS });
}

/** Counts an upload from `ip` on `day` (YYYY-MM-DD); returns why it is refused, or null. */
export async function takeUpload(kv, ip, day) {
  if ((await count(kv, `ip:${ip}:${day}`)) >= UPLOADS_PER_IP) return `Only ${UPLOADS_PER_IP} uploads a day from one connection. Try again tomorrow.`;
  if ((await count(kv, `all:${day}`)) >= UPLOADS_PER_DAY) return `The catalogue takes ${UPLOADS_PER_DAY} uploads a day and has had them. Try again tomorrow.`;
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

export const ADMIN_FAILURES_PER_DAY = 30;

/** True once wrong admin passcodes from all connections together reach the daily cap. */
export async function tooManyAdminFailures(kv, day) {
  return (await count(kv, `fail:admin:${day}`)) >= ADMIN_FAILURES_PER_DAY;
}

export async function recordAdminFailure(kv, day) {
  await increment(kv, `fail:admin:${day}`);
}
