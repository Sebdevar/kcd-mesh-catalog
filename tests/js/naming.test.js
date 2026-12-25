import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generatedName, imageName, meshStem, uploadStem } from "../../js/naming.js";

const VECTORS = JSON.parse(readFileSync(new URL("../fixtures/image_names.json", import.meta.url), "utf8"));

test("imageName agrees with the Python tools on the shared cases", () => {
  for (const [mesh, position, expected] of VECTORS) assert.equal(imageName(mesh, position), expected);
});

test("meshStem is the photo name without folder, number or extension", () => {
  assert.equal(meshStem("objects/manmade/barrels/barrel_a.cgf"), "manmade__barrels__barrel_a");
});

test("uploadStem names an upload's branch: the mesh stem, or stem@material for another material", () => {
  assert.equal(uploadStem("objects/manmade/barrels/barrel_a.cgf"), "manmade__barrels__barrel_a");
  assert.equal(uploadStem("objects/manmade/barrels/barrel_a.cgf#barrel_dark"), "manmade__barrels__barrel_a@barrel_dark");
  assert.equal(uploadStem("objects/manmade/v1.2/thing.with.dots.cgf#beam-d"), "manmade__v1.2__thing.with.dots@beam-d");
});

test("generatedName is photo 1's name, in generated/ and as WebP", () => {
  assert.equal(generatedName("objects/manmade/v1.2/thing.with.dots.cgf"), "generated/manmade__v1.2__thing.with.dots.webp");
  assert.equal(generatedName("objects/manmade/barrels/barrel_a.cgf#barrel_dark"), "generated/manmade__barrels__barrel_a@barrel_dark.webp");
});
