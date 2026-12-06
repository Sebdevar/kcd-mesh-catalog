// Building the page's elements. These functions only draw what they are given;
// they keep no state and know nothing about filtering.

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

/** Fills `box` with the mesh's photo, or a placeholder. `withBack` adds the other side when there is one (doors). */
function fillPhotos(box, mesh, shot, withBack) {
  const showBack = Boolean(withBack && shot?.back);
  box.classList.toggle("two-sides", showBack);
  if (!shot?.img) {
    box.replaceChildren(element("span", "no-photo", "not photographed yet"));
    return box;
  }
  box.replaceChildren(photo(shot.img, shot.v, mesh.name));
  if (showBack) box.append(photo(shot.back, shot.v, `${mesh.name}, other side`));
  return box;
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

/** A clickable card with the mesh's front photo and name; `onOpen(mesh)` runs on click. */
export function meshCard(mesh, shot, onOpen) {
  const card = element("button", "card");
  card.type = "button";
  // a button may only hold inline elements, so the card is built from spans (laid out by the stylesheet)
  const caption = element("span", "caption");
  caption.append(element("span", "name", mesh.name), element("span", "folder", mesh.folder));
  card.append(fillPhotos(element("span", "thumb"), mesh, shot, false), caption);
  card.addEventListener("click", () => onOpen(mesh));
  return card;
}

export function showDetail(mesh, shot) {
  fillPhotos(byId("detailPhotos"), mesh, shot, true);
  byId("detailName").textContent = mesh.name;
  byId("detailGroup").textContent = `${mesh.group} · ${mesh.folder}`;
  byId("detailPath").textContent = mesh.path;
  byId("detailNote").textContent = shot?.note ?? "";
  const copyButton = byId("copyPath");
  copyButton.textContent = "Copy path";
  copyButton.onclick = async () => {
    await navigator.clipboard.writeText(mesh.path);
    copyButton.textContent = "Copied";
  };
  byId("detail").showModal();
}
