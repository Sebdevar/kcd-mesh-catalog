import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GREEN_THRESHOLD, greenScore, isGreen } from "../../js/green.js";

const CASES = JSON.parse(readFileSync(new URL("../fixtures/green_cases.json", import.meta.url), "utf8"));

// the case's image: `background`, with a `centre` rectangle `inset` pixels in from every edge
const casePixelAt = ({ width, height, inset, background, centre }) => (x, y) =>
  inset <= x && x < width - inset && inset <= y && y < height - inset ? centre : background;

test("the threshold is 0.80", () => assert.equal(GREEN_THRESHOLD, 0.8));

test("isGreen agrees with the Python tools on the shared pixels", () => {
  for (const [r, g, b, expected] of CASES.pixels) assert.equal(isGreen(r, g, b), expected, `${r},${g},${b}`);
});

test("greenScore agrees with the Python tools on the shared images", () => {
  for (const image of CASES.images) assert.equal(greenScore(image.width, image.height, casePixelAt(image)), image.expected, image.name);
});
