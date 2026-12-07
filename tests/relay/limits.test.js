import { test } from "node:test";
import assert from "node:assert/strict";
import { fakeKv } from "./fakes.js";
import { FAILED_PASSCODES_PER_IP, UPLOADS_PER_DAY, UPLOADS_PER_IP, recordFailedPasscode, takeUpload, tooManyFailures } from "../../relay/src/limits.js";

test("the limits", () => {
  assert.equal(UPLOADS_PER_IP, 25);
  assert.equal(UPLOADS_PER_DAY, 60);
  assert.equal(FAILED_PASSCODES_PER_IP, 10);
});

test("25 uploads per IP address per day", async () => {
  const kv = fakeKv();
  for (let i = 0; i < 25; i++) assert.equal(await takeUpload(kv, "1.1.1.1", "2026-12-06"), null);
  const refusal = await takeUpload(kv, "1.1.1.1", "2026-12-06");
  assert.match(refusal, /25 uploads a day/);
  assert.match(refusal, /ask Thornholt on Discord for a bypass passcode/);
  assert.equal(await takeUpload(kv, "1.1.1.1", "2026-12-07"), null, "a new day starts again");
  assert.equal(await takeUpload(kv, "2.2.2.2", "2026-12-06"), null, "another address is counted apart");
});

test("60 uploads in total per day", async () => {
  const kv = fakeKv();
  for (let i = 0; i < 60; i++) assert.equal(await takeUpload(kv, `10.0.0.${i}`, "2026-12-06"), null);
  assert.match(await takeUpload(kv, "10.0.1.1", "2026-12-06"), /60 uploads.*bypass passcode/);
});

test("10 wrong passcodes lock an address out for the day", async () => {
  const kv = fakeKv();
  for (let i = 0; i < 10; i++) {
    assert.equal(await tooManyFailures(kv, "1.1.1.1", "2026-12-06"), false);
    await recordFailedPasscode(kv, "1.1.1.1", "2026-12-06");
  }
  assert.equal(await tooManyFailures(kv, "1.1.1.1", "2026-12-06"), true);
  assert.equal(await tooManyFailures(kv, "2.2.2.2", "2026-12-06"), false);
});
