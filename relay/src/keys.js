// Signing in as the GitHub App: a JSON Web Token (JWT) signed with the App's private key.

/** The DER bytes of a PEM key. Accepts escaped "\n" line breaks, as a key pasted into a secret may have. */
function pemBody(pem) {
  const base64 = pem.replaceAll("\\n", "\n").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

function derLength(length) {
  if (length < 0x80) return [length];
  const bytes = [];
  for (let n = length; n > 0; n >>= 8) bytes.unshift(n & 0xff);
  return [0x80 | bytes.length, ...bytes];
}

const der = (tag, content) => Uint8Array.from([tag, ...derLength(content.length), ...content]);

// AlgorithmIdentifier for rsaEncryption (1.2.840.113549.1.1.1) with NULL parameters
const RSA_ALGORITHM = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];

/** A PKCS#8 key, which WebCrypto imports, from a PEM key in PKCS#8 or PKCS#1 ("BEGIN RSA PRIVATE KEY", as GitHub gives it). */
export function pkcs8FromPem(pem) {
  const body = pemBody(pem);
  if (!pem.includes("BEGIN RSA PRIVATE KEY")) return body;
  return der(0x30, [0x02, 0x01, 0x00, ...RSA_ALGORITHM, ...der(0x04, body)]);
}

const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const encodeJson = (value) => base64url(new TextEncoder().encode(JSON.stringify(value)));

/** A JWT for the App, valid for 10 minutes from a minute ago (GitHub allows some clock difference). */
export async function appJwt(appId, pem, nowSeconds) {
  const key = await crypto.subtle.importKey("pkcs8", pkcs8FromPem(pem), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const unsigned = `${encodeJson({ alg: "RS256", typ: "JWT" })}.${encodeJson({ iat: nowSeconds - 60, exp: nowSeconds + 540, iss: String(appId) })}`;
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  return `${unsigned}.${base64url(new Uint8Array(signature))}`;
}
