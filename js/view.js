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

const NO_PHOTO_TEXT = "not photographed yet";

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

/** A clickable card with the mesh's first photo and name; `onOpen(mesh)` runs on click. */
export function meshCard(mesh, photos, version, onOpen) {
  const card = element("button", "card");
  card.type = "button";
  // a button may only hold inline elements, so the card is built from spans (laid out by the stylesheet)
  const thumb = element("span", "thumb");
  if (photos.length) thumb.append(photo(photos[0], version, mesh.name));
  else thumb.append(element("span", "no-photo", NO_PHOTO_TEXT));
  if (photos.length > 1) thumb.append(element("span", "photo-count", `${photos.length} photos`));
  const caption = element("span", "caption");
  caption.append(element("span", "name", mesh.name), element("span", "folder", mesh.folder));
  card.append(thumb, caption);
  card.addEventListener("click", () => onOpen(mesh));
  return card;
}

/** Opens the detail dialog on the mesh's first photo; with several photos, small buttons and the arrow keys switch between them. */
export function showDetail(mesh, shot, photos) {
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
