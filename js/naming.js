// How photos are named: the same rule as image_name() in tools/catalogue_files.py
// (tests/fixtures/image_names.json keeps the two in step).

/** objects/manmade/barrels/barrel_a.cgf -> manmade__barrels__barrel_a */
export function meshStem(meshPath) {
  return meshPath.replace(/\.[^./]*$/, "").replace(/^objects\//, "").replaceAll("/", "__");
}

/** Photo 1 is img/<stem>.jpg, photo N is img/<stem>__N.jpg. */
export function imageName(meshPath, position) {
  return `img/${meshStem(meshPath)}${position === 1 ? "" : `__${position}`}.jpg`;
}
