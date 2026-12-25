// Building the page's elements. These functions only draw what they are given;
// they keep no state and know nothing about filtering.

import { button, byId, element } from "./dom.js";
import { byCountThenName, countOf, includesTag } from "./tags.js";

// `version` changes whenever a photo is replaced, so the browser does not show a cached copy
const photoSrc = (file, version) => (version ? `${file}?v=${version}` : file);

function photo(file, version, alt, generated = false) {
  const img = element("img", generated ? "generated" : "");
  img.src = photoSrc(file, version);
  img.alt = alt;
  img.loading = "lazy";
  return img;
}

// The animated (interactable) doors are placed by their full path; everything else without "objects/"
const DOORS_FOLDER = "objects/characters/assets/doors/";
export const pathToCopy = (path) =>
  path.startsWith(DOORS_FOLDER) ? path : path.replace(/^objects\//, "");

/**
 * The other materials the mesh can be given in the editor, as {name, path, own}: `path` is what goes in the
 * editor's material field (no .mtl), and `own` marks one named after the mesh's own material, so made for it.
 * They sit in the folder of the mesh's own material, except those with another folder in `materialFolders`.
 */
export function materialChoices(mesh) {
  if (!mesh.material || !mesh.materials?.length) return [];
  const slash = mesh.material.lastIndexOf("/");
  const ownFolder = mesh.material.slice(0, slash);
  const ownName = mesh.material.slice(slash + 1);
  return mesh.materials.map((name) => {
    const folder = mesh.materialFolders?.[name] ?? ownFolder;
    return { name, path: `${folder}/${name}`, own: name.startsWith(ownName) };
  });
}

/** A path with a button that copies it, showing "Copied" afterwards. */
function copyRow(text, label) {
  const row = element("div", "path-row");
  const copy = button("Copy", async () => {
    await navigator.clipboard.writeText(text);
    copy.textContent = "Copied";
  }, { label });
  row.append(element("code", "", text), copy);
  return row;
}

/** The upload page's link for a look of the mesh: its own (no `material`), or one of its other materials. */
export const uploadLink = (meshPath, material) =>
  `upload.html?mesh=${encodeURIComponent(meshPath)}${material ? `&material=${encodeURIComponent(material)}` : ""}`;

/**
 * The "Other materials" list. A material with photos gets a thumbnail; `onShow(choice)` runs when one is clicked.
 * One with no entry in shots.json gets a link to the upload page, unless the mesh is `closed` to uploads.
 */
function renderMaterials(mesh, photosOfMaterial, onShow, closed) {
  const choices = materialChoices(mesh);
  const box = byId("detailMaterials");
  box.hidden = choices.length === 0;
  if (!choices.length) return box.replaceChildren();
  const list = element("ul", "material-list");
  list.append(...choices.map((choice) => {
    const item = element("li");
    item.dataset.material = choice.name;
    const { photos, version, entry, generated } = photosOfMaterial(choice.name);
    if (photos.length) {
      const show = button("", () => onShow(choice), { className: "material-thumb", label: `Show the ${choice.name} look` });
      show.append(photo(photos[0], version, "", generated));
      item.append(show);
    }
    const text = element("div", "material-text");
    text.append(copyRow(choice.path, `Copy the material path ${choice.name}`));
    if (!choice.own) text.append(element("span", "material-note", "made for a similar mesh, may not fit"));
    if (!entry && !closed) {
      const add = Object.assign(element("a", "upload-link material-upload", "Add photos of this look"), { href: uploadLink(mesh.path, choice.name) });
      text.append(add);
    }
    item.append(text);
    return item;
  }));
  box.replaceChildren(
    element("h3", "", "Other materials"),
    element("p", "hint", `Its own material is ${mesh.material}. Place the mesh, then set its material to one of these to change its look.`),
    list,
  );
}

/** Marks the material whose look the photo area shows (none for the default look). */
function showCurrentMaterial(name) {
  for (const item of byId("detailMaterials").querySelectorAll("li")) {
    item.toggleAttribute("data-current", item.dataset.material === name);
  }
}

const NO_PHOTO_TEXT = "not photographed yet";
export const GENERATED_TEXT = "Generated picture, not a photo. It may look slightly different in-game.";
const CARD_TAGS = 3;

/** The tags a card shows, and the "+N" label for the rest ("" when none are left out). */
export function cardTags(tags, max = CARD_TAGS) {
  const more = tags.length - max;
  return { shown: tags.slice(0, max), more: more > 0 ? `+${more}` : "" };
}

/** Tag filter buttons as {name, count, pressed}: most-used first, then by name; then selected tags no mesh has, so they can be turned off. */
export function tagFilterEntries(counts, selected) {
  const names = Object.keys(counts).sort(byCountThenName(counts));
  return [...names, ...selected.filter((name) => !includesTag(names, name))]
    .map((name) => ({ name, count: countOf(counts, name), pressed: includesTag(selected, name) }));
}

/** One filter button per group, largest first; `onSelect(group)` runs on click. */
export function renderGroups(counts, onSelect) {
  const groups = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  byId("groups").replaceChildren(...groups.map((group) => {
    const groupButton = button(group, () => onSelect(group));
    groupButton.dataset.group = group;
    groupButton.append(element("span", "group-count", counts[group]));
    return groupButton;
  }));
}

/** Marks the selected group's button. The buttons stay in place, so keyboard focus is kept. */
export function showSelectedGroup(selectedGroup) {
  for (const groupButton of byId("groups").children) {
    groupButton.setAttribute("aria-pressed", String(groupButton.dataset.group === selectedGroup));
  }
}

const SHOWN_TAGS = 15;

/** The tag names shown while the row is folded: the first `limit` entries (the most used), plus any selected ones after them. */
export function visibleTagNames(entries, selected, limit = SHOWN_TAGS) {
  return entries.filter((entry, index) => index < limit || includesTag(selected, entry.name)).map((entry) => entry.name);
}

/**
 * One toggle button per tag; `onToggle(name)` runs on click. Hidden when there are none. Keeps keyboard focus on the
 * same button. Past the 15 most used, the rest wait behind a "More tags (N)" button (the row is in the sticky header).
 */
export function renderTagFilters(counts, selected, onToggle) {
  const nav = byId("tagFilters");
  const focused = nav.contains(document.activeElement) ? document.activeElement.dataset.tag : null;
  const expanded = nav.dataset.expanded === "true"; // kept on the element, so it survives re-renders
  const entries = tagFilterEntries(counts, selected);
  const visible = visibleTagNames(entries, selected);
  const shown = expanded ? entries : entries.filter((entry) => visible.includes(entry.name));
  const buttons = shown.map(({ name, count, pressed }) => {
    const tagButton = button(name, () => onToggle(name));
    tagButton.dataset.tag = name;
    tagButton.setAttribute("aria-pressed", String(pressed));
    tagButton.append(element("span", "group-count", count));
    return tagButton;
  });
  if (entries.length > visible.length) {
    const more = button(expanded ? "Fewer tags" : `More tags (${entries.length - visible.length})`, () => {
      nav.dataset.expanded = String(!expanded);
      renderTagFilters(counts, selected, onToggle);
    }, { className: "tag-more-toggle" });
    more.dataset.tag = ""; // so the focus stays on it after the click re-renders the row
    more.setAttribute("aria-expanded", String(expanded));
    buttons.push(more);
  }
  nav.replaceChildren(...buttons);
  nav.hidden = buttons.length === 0;
  buttons.find((candidate) => candidate.dataset.tag === focused)?.focus();
}

/** Puts the filters into the search box and checkbox, for filters that came from the address bar. */
export function showFilterControls({ query, photographedOnly }) {
  byId("search").value = query;
  byId("photographedOnly").checked = photographedOnly;
}

export function renderResultCount(total, photographed) {
  byId("resultCount").textContent = `${total.toLocaleString()} meshes, ${photographed.toLocaleString()} photographed`;
}

export function showLoadError(error) {
  byId("resultCount").textContent = `The catalogue could not be loaded (${error.message}). Try reloading the page.`;
}

/** Shows `cards` in the grid, after the ones already there unless `replace` is set. */
export function renderCards(cards, replace) {
  if (replace) byId("grid").replaceChildren(...cards);
  else byId("grid").append(...cards);
}

/** A clickable card with the mesh's first picture (from Catalogue.picturesOf), name and tags; `onOpen(mesh)` runs on click. */
export function meshCard(mesh, { photos, version, generated }, onOpen, tags = []) {
  const card = button("", () => onOpen(mesh), { className: "card" });
  card.dataset.path = mesh.path;
  // a button may only hold inline elements, so the card is built from spans (laid out by the stylesheet)
  const thumb = element("span", "thumb");
  if (photos.length) thumb.append(photo(photos[0], version, mesh.name, generated));
  else thumb.append(element("span", "no-photo", NO_PHOTO_TEXT));
  if (photos.length > 1) thumb.append(element("span", "photo-count", `${photos.length} photos`));
  if (generated) thumb.append(Object.assign(element("span", "generated-label", "Generated"), { title: GENERATED_TEXT }));
  const caption = element("span", "caption");
  caption.append(element("span", "name", mesh.name), element("span", "folder", mesh.folder));
  if (tags.length) {
    const { shown, more } = cardTags(tags);
    const labels = element("span", "card-tags");
    labels.append(...shown.map((name) => element("span", "tag-label", name)));
    if (more) labels.append(element("span", "tag-more", more));
    caption.append(labels);
  }
  card.append(thumb, caption);
  return card;
}

/** Puts keyboard focus on the card for `path`, if it is on the page (cards are redrawn after a tag is added). */
export function focusCard(path) {
  [...byId("grid").children].find((card) => card.dataset.path === path)?.focus();
}

/**
 * Shows the photos of a look (from Catalogue.picturesOf) in the dialog's photo area, the first one large, with a
 * disclaimer under a generated picture; with several, small buttons and the arrow keys
 * switch between them. `label` names what is shown in the alt texts, and `banner`, if given, goes above the photo.
 */
function showPhotos(dialog, { photos, version, generated }, label, banner) {
  const box = byId("detailPhotos");
  const total = photos.length;
  box.replaceChildren(...(banner ? [banner] : []));
  dialog.onkeydown = null;
  if (!total) return box.append(element("span", "no-photo", NO_PHOTO_TEXT));
  const large = photo(photos[0], version, total > 1 ? `${label}, photo 1 of ${total}` : label, generated);
  large.loading = "eager";
  box.append(large);
  if (generated) box.append(element("p", "generated-note", GENERATED_TEXT));
  if (total < 2) return;
  let current = 0;
  const buttons = photos.map((file, index) => {
    const thumbButton = button("", () => show(index), { label: `Photo ${index + 1} of ${total}` });
    thumbButton.append(photo(file, version, ""));
    return thumbButton;
  });
  const show = (index) => {
    current = Math.max(0, Math.min(total - 1, index));
    large.src = photoSrc(photos[current], version);
    large.alt = `${label}, photo ${current + 1} of ${total}`;
    buttons.forEach((thumbButton, i) => thumbButton.setAttribute("aria-current", String(i === current)));
  };
  show(0);
  const thumbs = element("div", "gallery-thumbs");
  thumbs.append(...buttons);
  box.append(thumbs);
  // assigned (not added) so opening another mesh replaces the previous mesh's handler
  dialog.onkeydown = (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target instanceof HTMLInputElement) return; // the arrow keys move the caret in the tag box
    if (event.key === "ArrowLeft") show(current - 1);
    else if (event.key === "ArrowRight") show(current + 1);
    else return;
    if (buttons.includes(document.activeElement)) buttons[current].focus();
    event.preventDefault();
  };
}

/**
 * Opens the detail dialog on `ownLook`, the mesh's own (from Catalogue.picturesOf). `tagEditor` (from tag-editor.js) goes under the group line.
 * `photosOfMaterial(name)` gives the same for one of the mesh's other materials, whose look can be shown instead.
 */
export function showDetail(mesh, shot, ownLook, tagEditor, photosOfMaterial = () => ({ photos: [] })) {
  const dialog = byId("detail");
  const showDefault = () => {
    showPhotos(dialog, ownLook, mesh.name);
    showCurrentMaterial(null);
  };
  const showMaterial = ({ name }) => {
    const banner = element("div", "look-banner");
    const back = button("Back to the default look", () => {
      showDefault();
      byId("detailMaterials").querySelector(`li[data-material="${CSS.escape(name)}"] .material-thumb`)?.focus();
    });
    banner.append(element("span", "", `With the ${name} material`), back);
    showPhotos(dialog, photosOfMaterial(name), `${mesh.name} with the ${name} material`, banner);
    showCurrentMaterial(name);
    byId("detailPhotos").scrollIntoView({ block: "nearest" });
  };
  byId("detailName").textContent = mesh.name;
  byId("detailGroup").textContent = `${mesh.group} · ${mesh.folder}`;
  byId("detailTags").replaceChildren(...(tagEditor ? [tagEditor] : []));
  byId("detailPath").textContent = mesh.path;
  renderMaterials(mesh, photosOfMaterial, showMaterial, Boolean(shot?.blocked || shot?.unusable));
  showDefault();
  byId("detailNote").textContent = shot?.note ?? "";
  // only a mesh with no entry at all can take an upload (not one that is blocked or unusable)
  const ownUpload = byId("detailUpload");
  if (shot) ownUpload.removeAttribute("href");
  else ownUpload.href = uploadLink(mesh.path);
  const copyButton = byId("copyPath");
  copyButton.textContent = "Copy path";
  copyButton.onclick = async () => {
    await navigator.clipboard.writeText(pathToCopy(mesh.path));
    copyButton.textContent = "Copied";
  };
  dialog.showModal();
}
