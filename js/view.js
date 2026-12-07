// Building the page's elements. These functions only draw what they are given;
// they keep no state and know nothing about filtering.

import { countOf, includesTag } from "./tags.js";

export const byId = (id) => document.getElementById(id);

function element(tag, className = "", text = "") {
  return Object.assign(document.createElement(tag), { className, textContent: text });
}

function photo(file, version, alt) {
  // `version` changes whenever a photo is replaced, so the browser does not show a cached copy
  const img = element("img");
  img.src = version ? `${file}?v=${version}` : file;
  img.alt = alt;
  img.loading = "lazy";
  return img;
}

const NO_PHOTO_TEXT = "not photographed yet";
const CARD_TAGS = 3;

/** The tags a card shows, and the "+N" label for the rest ("" when none are left out). */
export function cardTags(tags, max = CARD_TAGS) {
  const more = tags.length - max;
  return { shown: tags.slice(0, max), more: more > 0 ? `+${more}` : "" };
}

/** Tag filter buttons as {name, count, pressed}: most-used first, then by name; then selected tags no mesh has, so they can be turned off. */
export function tagFilterEntries(counts, selected) {
  const names = Object.keys(counts).sort((a, b) => (countOf(counts, b) - countOf(counts, a)) || a.localeCompare(b));
  return [...names, ...selected.filter((name) => !includesTag(names, name))]
    .map((name) => ({ name, count: countOf(counts, name), pressed: includesTag(selected, name) }));
}

/** One filter button per group, largest first; `onSelect(group)` runs on click. */
export function renderGroups(counts, onSelect) {
  const groups = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  byId("groups").replaceChildren(...groups.map((group) => {
    const button = element("button", "", group);
    button.type = "button";
    button.dataset.group = group;
    button.append(element("span", "group-count", counts[group]));
    button.addEventListener("click", () => onSelect(group));
    return button;
  }));
}

/** Marks the selected group's button. The buttons stay in place, so keyboard focus is kept. */
export function showSelectedGroup(selectedGroup) {
  for (const button of byId("groups").children) {
    button.setAttribute("aria-pressed", String(button.dataset.group === selectedGroup));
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
    const button = element("button", "", name);
    button.type = "button";
    button.dataset.tag = name;
    button.setAttribute("aria-pressed", String(pressed));
    button.append(element("span", "group-count", count));
    button.addEventListener("click", () => onToggle(name));
    return button;
  });
  if (entries.length > visible.length) {
    const more = element("button", "tag-more-toggle", expanded ? "Fewer tags" : `More tags (${entries.length - visible.length})`);
    more.type = "button";
    more.dataset.tag = ""; // so the focus stays on it after the click re-renders the row
    more.setAttribute("aria-expanded", String(expanded));
    more.addEventListener("click", () => {
      nav.dataset.expanded = String(!expanded);
      renderTagFilters(counts, selected, onToggle);
    });
    buttons.push(more);
  }
  nav.replaceChildren(...buttons);
  nav.hidden = buttons.length === 0;
  buttons.find((button) => button.dataset.tag === focused)?.focus();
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

/** A clickable card with the mesh's first photo, name and tags; `onOpen(mesh)` runs on click. */
export function meshCard(mesh, photos, version, onOpen, tags = []) {
  const card = element("button", "card");
  card.type = "button";
  card.dataset.path = mesh.path;
  // a button may only hold inline elements, so the card is built from spans (laid out by the stylesheet)
  const thumb = element("span", "thumb");
  if (photos.length) thumb.append(photo(photos[0], version, mesh.name));
  else thumb.append(element("span", "no-photo", NO_PHOTO_TEXT));
  if (photos.length > 1) thumb.append(element("span", "photo-count", `${photos.length} photos`));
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
  card.addEventListener("click", () => onOpen(mesh));
  return card;
}

/** Puts keyboard focus on the card for `path`, if it is on the page (cards are redrawn after a tag is added). */
export function focusCard(path) {
  [...byId("grid").children].find((card) => card.dataset.path === path)?.focus();
}

/** Opens the detail dialog on the mesh's first photo; with several photos, small buttons and the arrow keys switch between them.
 *  `tagEditor` (from tag-editor.js) goes under the group line. */
export function showDetail(mesh, shot, photos, tagEditor) {
  const dialog = byId("detail");
  const box = byId("detailPhotos");
  const version = shot?.v;
  const total = photos.length;
  if (!total) {
    box.replaceChildren(element("span", "no-photo", NO_PHOTO_TEXT));
  } else {
    const large = photo(photos[0], version, total > 1 ? `${mesh.name}, photo 1 of ${total}` : mesh.name);
    large.loading = "eager";
    box.replaceChildren(large);
    if (total > 1) {
      let current = 0;
      const buttons = photos.map((file, index) => {
        const button = element("button");
        button.type = "button";
        button.setAttribute("aria-label", `Photo ${index + 1} of ${total}`);
        button.append(photo(file, version, ""));
        button.addEventListener("click", () => show(index));
        return button;
      });
      const show = (index) => {
        current = Math.max(0, Math.min(total - 1, index));
        large.src = version ? `${photos[current]}?v=${version}` : photos[current];
        large.alt = `${mesh.name}, photo ${current + 1} of ${total}`;
        buttons.forEach((button, i) => button.setAttribute("aria-current", String(i === current)));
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
  }
  if (total < 2) dialog.onkeydown = null;
  byId("detailName").textContent = mesh.name;
  byId("detailGroup").textContent = `${mesh.group} · ${mesh.folder}`;
  byId("detailTags").replaceChildren(...(tagEditor ? [tagEditor] : []));
  byId("detailPath").textContent = mesh.path;
  byId("detailNote").textContent = shot?.note ?? "";
  // only a mesh with no entry at all can take an upload (not one that is blocked or unusable)
  const uploadLink = byId("detailUpload");
  if (shot) uploadLink.removeAttribute("href");
  else uploadLink.href = `upload.html?mesh=${encodeURIComponent(mesh.path)}`;
  const copyButton = byId("copyPath");
  copyButton.textContent = "Copy path";
  copyButton.onclick = async () => {
    await navigator.clipboard.writeText(mesh.path);
    copyButton.textContent = "Copied";
  };
  dialog.showModal();
}
