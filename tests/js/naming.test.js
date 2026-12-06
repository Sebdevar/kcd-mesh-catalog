import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { imageName, meshStem } from "../../js/naming.js";

const VECTORS = JSON.parse(readFileSync(new URL("../fixtures/image_names.json", import.meta.url), "utf8"));

test("imageName agrees with the Python tools on the shared cases", () => {
  for (const [mesh, position, expected] of VECTORS) assert.equal(imageName(mesh, position), expected);
});

test("meshStem is the photo name without folder, number or extension", () => {
  assert.equal(meshStem("objects/manmade/barrels/barrel_a.cgf"), "manmade__barrels__barrel_a");
});
