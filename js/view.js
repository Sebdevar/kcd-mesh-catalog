// Building the page's elements. These functions only draw what they are given;
// they keep no state and know nothing about filtering.

export const byId = (id) => document.getElementById(id);

function element(tag, className = "", text = "") {
  return Object.assign(document.createElement(tag), { className, textContent: text });
}

function photo(file, shot, alt) {
  // `v` changes whenever a photo is replaced, so the browser does not show a cached copy
  const img = element("img");
  img.src = shot.v ? `${file}?v=${shot.v}` : file;
  img.alt = alt;
  img.loading = "lazy";
  return img;
}

/** The mesh's photo, or a placeholder. `withBack` adds the other side when there is one (doors). */
function photoBox(mesh, shot, className, withBack) {
  const box = element("div", className);
  if (!shot?.img) {
    box.append(element("span", "no-photo", "not photographed yet"));
    return box;
  }
  box.append(photo(shot.img, shot, mesh.name));
  if (withBack && shot.back) {
    box.append(photo(shot.back, shot, `${mesh.name}, other side`));
    box.classList.add("two-sides");
  }
  return box;
}

/** One filter button per group, largest first; `onSelect(group)` runs on click. */
export function renderGroups(counts, selectedGroup, onSelect) {
  const groups = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  byId("groups").replaceChildren(...groups.map((group) => {
    const button = element("button", "", group);
    button.type = "button";
    button.append(element("span", "group-count", counts[group]));
    button.setAttribute("aria-pressed", String(group === selectedGroup));
    button.addEventListener("click", () => onSelect(group));
    return button;
  }));
}

export function renderResultCount(total, photographed) {
  byId("resultCount").textContent = `${total.toLocaleString()} meshes, ${photographed} photographed`;
}

/** A clickable card with the mesh's front photo and name; `onOpen(mesh)` runs on click. */
export function meshCard(mesh, shot, onOpen) {
  const card = element("button", "card");
  card.type = "button";
  const caption = element("div", "caption");
  caption.append(element("div", "name", mesh.name), element("div", "folder", mesh.folder));
  card.append(photoBox(mesh, shot, "thumb", false), caption);
  card.addEventListener("click", () => onOpen(mesh));
  return card;
}

export function showDetail(mesh, shot) {
  const photos = photoBox(mesh, shot, "detail-photos", true);
  photos.id = "detailPhotos";
  byId("detailPhotos").replaceWith(photos);
  byId("detailName").textContent = mesh.name;
  byId("detailGroup").textContent = `${mesh.group} · ${mesh.folder}`;
  byId("detailPath").textContent = mesh.path;
  byId("detailNote").textContent = shot?.note ?? "";
  byId("copyPath").textContent = "Copy path";
  byId("detail").showModal();
}
