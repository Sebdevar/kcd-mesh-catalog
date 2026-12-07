import { test } from "node:test";
import assert from "node:assert/strict";
import { clientKey, forgetOldCounts, NEW_TAGS_PER_DAY, NEW_TAGS_PER_IP, TAG_ADDS_PER_DAY, TAG_ADDS_PER_IP, takeTagAddition } from "../../relay/src/tag-limits.js";
import { fakeD1 } from "./fakes.js";

const DAY = "2026-12-06";

test("the 201st addition from one IP on one day is refused, naming the limit", async () => {
  const db = fakeD1();
  for (let i = 0; i < TAG_ADDS_PER_IP; i++) assert.equal(await takeTagAddition(db, "1.1.1.1", DAY, false), null);
  const refusal = await takeTagAddition(db, "1.1.1.1", DAY, false);
  assert.match(refusal, /200/);
  assert.equal(await takeTagAddition(db, "2.2.2.2", DAY, false), null);
  assert.equal(await takeTagAddition(db, "1.1.1.1", "2026-12-07", false), null);
});

test("the 21st new tag from one IP is refused, naming the limit, but old tags still go through", async () => {
  const db = fakeD1();
  for (let i = 0; i < NEW_TAGS_PER_IP; i++) assert.equal(await takeTagAddition(db, "1.1.1.1", DAY, true), null);
  assert.match(await takeTagAddition(db, "1.1.1.1", DAY, true), /20/);
  assert.equal(await takeTagAddition(db, "1.1.1.1", DAY, false), null);
});

test("the 101st new tag overall is refused, naming the limit, but old tags still go through", async () => {
  const db = fakeD1();
  assert.equal(NEW_TAGS_PER_DAY, 100);
  for (let i = 0; i < NEW_TAGS_PER_DAY; i++) assert.equal(await takeTagAddition(db, `10.0.0.${i}`, DAY, true), null);
  const refusal = await takeTagAddition(db, "9.9.9.9", DAY, true);
  assert.equal(refusal, "The catalogue takes 100 new tags a day and has had them. Use an existing tag, or try again tomorrow.");
  assert.equal(await takeTagAddition(db, "9.9.9.9", DAY, false), null);
  assert.equal(await takeTagAddition(db, "9.9.9.9", "2026-12-07", true), null);
});

test("the per-IP refusals name an IP address, not a connection", async () => {
  const db = fakeD1();
  for (let i = 0; i < NEW_TAGS_PER_IP; i++) await takeTagAddition(db, "1.1.1.1", DAY, true);
  assert.equal(await takeTagAddition(db, "1.1.1.1", DAY, true), "Only 20 new tags a day from one IP address. Try again tomorrow.");
  for (let i = NEW_TAGS_PER_IP; i < TAG_ADDS_PER_IP; i++) await takeTagAddition(db, "1.1.1.1", DAY, false);
  assert.equal(await takeTagAddition(db, "1.1.1.1", DAY, false), "Only 200 tags a day from one IP address. Try again tomorrow.");
});

test("the 1,001st addition overall is refused", async () => {
  const db = fakeD1();
  for (let i = 0; i < TAG_ADDS_PER_DAY; i++) assert.equal(await takeTagAddition(db, `10.0.${Math.floor(i / 100)}.${i % 100}`, DAY, false), null);
  assert.match(await takeTagAddition(db, "9.9.9.9", DAY, false), /1,?000/);
});

test("a refused addition is not counted", async () => {
  const db = fakeD1();
  for (let i = 0; i < NEW_TAGS_PER_IP; i++) await takeTagAddition(db, "1.1.1.1", DAY, true);
  await takeTagAddition(db, "1.1.1.1", DAY, true);
  const row = await db.prepare("SELECT n FROM tag_counts WHERE key = ?").bind(`add:1.1.1.1:${DAY}`).first();
  assert.equal(row.n, NEW_TAGS_PER_IP);
});

test("forgetOldCounts keeps today's and yesterday's keys only", async () => {
  const db = fakeD1();
  for (const day of ["2026-12-04", "2026-12-05", "2026-12-06"]) await takeTagAddition(db, "1.1.1.1", day, true);
  await forgetOldCounts(db, "2026-12-06");
  const { results } = await db.prepare("SELECT key FROM tag_counts ORDER BY key").all();
  assert.deepEqual(results.map((r) => r.key), [
    "add:1.1.1.1:2026-12-05", "add:1.1.1.1:2026-12-06", "add:all:2026-12-05", "add:all:2026-12-06",
    "new:1.1.1.1:2026-12-05", "new:1.1.1.1:2026-12-06", "new:all:2026-12-05", "new:all:2026-12-06",
  ]);
});

test("clientKey leaves IPv4 alone and reduces IPv6 to its /64, expanding ::", () => {
  assert.equal(clientKey("1.2.3.4"), "1.2.3.4");
  assert.equal(clientKey("unknown"), "unknown");
  assert.equal(clientKey("2001:db8:1:2:aaaa:bbbb:cccc:dddd"), "2001:db8:1:2::/64");
  assert.equal(clientKey("2001:DB8:0:0:1::5"), "2001:db8:0:0::/64");
  assert.equal(clientKey("2001:db8::1"), "2001:db8:0:0::/64");
  assert.equal(clientKey("::1"), "0:0:0:0::/64");
  assert.equal(clientKey("::"), "0:0:0:0::/64");
  assert.equal(clientKey("1:2:3::"), "1:2:3:0::/64");
  assert.equal(clientKey("::ffff:1.2.3.4"), "0:0:0:0::/64");
  assert.equal(clientKey("1:2:3:4:5:6:7:8:9"), "1:2:3:4:5:6:7:8:9");
});

test("two IPv6 addresses in one /64 share a limit", async () => {
  const db = fakeD1();
  for (let i = 0; i < TAG_ADDS_PER_IP; i++) await takeTagAddition(db, `2001:db8:1:2::${i.toString(16)}`, DAY, false);
  assert.match(await takeTagAddition(db, "2001:db8:1:2:ffff::1", DAY, false), /200/);
  assert.equal(await takeTagAddition(db, "2001:db8:1:3::1", DAY, false), null);
});
