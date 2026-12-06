// GitHub Pages lets browsers cache files for 10 minutes. Each local file is loaded with a ?v= key, so a
// change only reaches visitors in one piece if every key is present and they all match.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf-8");
const sources = ["index.html", ...readdirSync(new URL("../../js/", import.meta.url)).map((name) => `js/${name}`)];

// local stylesheet and script links in the page, and relative imports in the modules
const LOCAL_REFERENCE = /(?:href|src)="((?:css|js)\/[^"]+)"|from "(\.\/[^"]+)"/g;
const references = sources.flatMap((file) =>
  [...read(file).matchAll(LOCAL_REFERENCE)].map((match) => ({ file, url: match[1] ?? match[2] })));

test("every local file is loaded with a ?v= key", () => {
  assert.ok(references.length > 0);
  for (const { file, url } of references) assert.match(url, /\?v=\w+$/, `${file}: ${url}`);
});

test("all ?v= keys match", () => {
  const keys = new Set(references.map(({ url }) => url.split("?v=")[1]));
  assert.equal(keys.size, 1, `keys in use: ${[...keys].join(", ")}`);
});
