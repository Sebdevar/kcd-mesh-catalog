// How photos are named: the same rule as image_name() in tools/catalogue_files.py
// (tests/fixtures/image_names.json keeps the two in step).

/** objects/manmade/barrels/barrel_a.cgf -> manmade__barrels__barrel_a */
export function meshStem(meshPath) {
  return meshPath.replace(/\.[^./]*$/, "").replace(/^objects\//, "").replaceAll("/", "__");
}

/** The shots.json key of a mesh with another material (a variant): "<mesh path>#<material name>". */
export const variantKey = (meshPath, material) => `${meshPath}#${material}`;

/** Photo 1 is img/<stem>.jpg, photo N is img/<stem>__N.jpg; a variant's are img/<stem>@<material>.jpg and so on. */
export function imageName(shotKey, position) {
  const mark = shotKey.indexOf("#");
  const [meshPath, look] = mark < 0 ? [shotKey, ""] : [shotKey.slice(0, mark), `@${shotKey.slice(mark + 1)}`];
  return `img/${meshStem(meshPath)}${look}${position === 1 ? "" : `__${position}`}.jpg`;
}
