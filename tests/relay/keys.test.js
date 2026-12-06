import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, createVerify } from "node:crypto";
import { appJwt, pkcs8FromPem } from "../../relay/src/keys.js";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
// GitHub hands out PKCS#1 keys ("BEGIN RSA PRIVATE KEY")
const PKCS1 = privateKey.export({ type: "pkcs1", format: "pem" });
const PKCS8 = privateKey.export({ type: "pkcs8", format: "pem" });

const decode = (part) => JSON.parse(Buffer.from(part, "base64url").toString());

test("a PKCS#1 key is wrapped into the same PKCS#8 key", () => {
  const expected = privateKey.export({ type: "pkcs8", format: "der" });
  assert.deepEqual(Buffer.from(pkcs8FromPem(PKCS1)), expected);
  assert.deepEqual(Buffer.from(pkcs8FromPem(PKCS8)), expected);
});

test("pkcs8FromPem accepts escaped line breaks, as pasted into a secret", () => {
  const expected = privateKey.export({ type: "pkcs8", format: "der" });
  assert.deepEqual(Buffer.from(pkcs8FromPem(PKCS1.replaceAll("\n", "\\n"))), expected);
});

test("appJwt is signed with the key and names the App", async () => {
  const jwt = await appJwt("12345", PKCS1, 1_800_000_000);
  const [header, payload, signature] = jwt.split(".");
  assert.deepEqual(decode(header), { alg: "RS256", typ: "JWT" });
  assert.deepEqual(decode(payload), { iat: 1_800_000_000 - 60, exp: 1_800_000_000 + 540, iss: "12345" });
  const verifier = createVerify("RSA-SHA256");
  verifier.update(`${header}.${payload}`);
  assert.ok(verifier.verify(publicKey, Buffer.from(signature, "base64url")));
});
