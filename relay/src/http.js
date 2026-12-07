// What every relay request shares: refusals, passcode comparison, the caller's address and the day.

/** A request the relay turns down, answered with `status` and `message` (which the page shows). */
export class Refusal extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Compares two strings in time that does not depend on where they differ. */
export async function sameText(a, b) {
  const digest = async (text) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  let difference = 0;
  for (let i = 0; i < x.length; i++) difference |= x[i] ^ y[i];
  return difference === 0;
}

/** The caller's IP address, as Cloudflare reports it. */
export const ipOf = (request) => request.headers.get("CF-Connecting-IP") ?? "unknown";

/** The UTC day (YYYY-MM-DD) of a time in milliseconds or a Date. */
export const dayOf = (time) => new Date(time).toISOString().slice(0, 10);
