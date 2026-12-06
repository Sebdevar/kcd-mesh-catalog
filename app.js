// The catalogue: data/meshes.json (every mesh, from tools/build_catalog.py) joined with
// data/shots.json (photos taken in the editor, keyed by mesh path; see README.md).
const CARDS_PER_PAGE = 120;

const state = {
  meshes: [],          // every usable mesh
  shots: {},           // mesh path -> { img, back?, note?, v?, unusable? }
  group: "All",
  query: "",
  photographedOnly: false,
  visible: [],         // meshes matching the current filters, in display order
  rendered: 0,         // how many of `visible` are on the page
};

const byId = (id) => document.getElementById(id);
const el = (tag, className = "", text = "") => Object.assign(document.createElement(tag), { className, textContent: text });
const shotOf = (mesh) => state.shots[mesh.path];
const byPath = (a, b) => (a.path > b.path) - (a.path < b.path);
// `v` changes whenever a photo is replaced, so the browser does not show a cached copy
const photoUrl = (file, shot) => (shot.v ? `${file}?v=${shot.v}` : file);

async function load() {
  const fetchJson = (url) => fetch(url, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null));
  const [meshes, shots] = await Promise.all([fetchJson("data/meshes.json"), fetchJson("data/shots.json")]);
  state.shots = shots ?? {};
  // meshes marked unusable after a look in the game stay out of the catalogue
  state.meshes = meshes.filter((mesh) => !shotOf(mesh)?.unusable);
  readFiltersFromUrl();
}

// ---- filters and the URL ----------------------------------------------------------------

function readFiltersFromUrl() {
  const params = new URLSearchParams(location.hash.slice(1));
  state.query = params.get("q") ?? "";
  state.group = params.get("g") ?? "All";
  state.photographedOnly = params.get("shot") === "1";
  byId("search").value = state.query;
  byId("photographedOnly").checked = state.photographedOnly;
  update();
}

function writeFiltersToUrl() {
  const params = new URLSearchParams();
  if (state.query) params.set("q", state.query);
  if (state.group !== "All") params.set("g", state.group);
  if (state.photographedOnly) params.set("shot", "1");
  history.replaceState(null, "", params.size ? `#${params}` : location.pathname);
}

function matchingMeshes() {
  const words = state.query.toLowerCase().split(/\s+/).filter(Boolean);
  return state.meshes
    .filter((mesh) =>
      (state.group === "All" || mesh.group === state.group) &&
      (!state.photographedOnly || shotOf(mesh)) &&
      words.every((word) => mesh.path.includes(word)))
    // photographed meshes first, then by path
    .sort((a, b) => !!shotOf(b) - !!shotOf(a) || byPath(a, b));
}

function update() {
  state.visible = matchingMeshes();
  writeFiltersToUrl();
  renderGroups();
  renderCount();
  byId("grid").replaceChildren();
  state.rendered = 0;
  renderNextPage();
}

// ---- rendering ---------------------------------------------------------------------------

function renderGroups() {
  const counts = { All: state.meshes.length };
  for (const mesh of state.meshes) counts[mesh.group] = (counts[mesh.group] ?? 0) + 1;
  const groups = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);  // "All" is the largest
  byId("groups").replaceChildren(...groups.map((group) => {
    const button = el("button", "", group);
    button.type = "button";
    button.append(el("span", "group-count", counts[group]));
    button.setAttribute("aria-pressed", String(group === state.group));
    button.addEventListener("click", () => { state.group = group; update(); });
    return button;
  }));
}

function renderCount() {
  const photographed = state.visible.filter(shotOf).length;
  byId("resultCount").textContent = `${state.visible.length.toLocaleString()} meshes, ${photographed} photographed`;
}

function renderNextPage() {
  const page = state.visible.slice(state.rendered, state.rendered + CARDS_PER_PAGE);
  state.rendered += page.length;
  byId("grid").append(...page.map(meshCard));
}

function photo(file, shot, alt) {
  const img = el("img");
  img.src = photoUrl(file, shot);
  img.alt = alt;
  img.loading = "lazy";
  return img;
}

// The mesh's photo(s), or a placeholder. `withBack` adds the other side when there is one (doors).
function photoBox(mesh, className, withBack) {
  const box = el("div", className);
  const shot = shotOf(mesh);
  if (!shot?.img) {
    box.append(el("span", "no-photo", "not photographed yet"));
    return box;
  }
  box.append(photo(shot.img, shot, mesh.name));
  if (withBack && shot.back) {
    box.append(photo(shot.back, shot, `${mesh.name}, other side`));
    box.classList.add("two-sides");
  }
  return box;
}

function meshCard(mesh) {
  const card = el("button", "card");
  card.type = "button";
  const caption = el("div", "caption");
  caption.append(el("div", "name", mesh.name), el("div", "folder", mesh.folder));
  card.append(photoBox(mesh, "thumb", false), caption);
  card.addEventListener("click", () => openDetail(mesh));
  return card;
}

function openDetail(mesh) {
  const photos = photoBox(mesh, "detail-photos", true);
  photos.id = "detailPhotos";
  byId("detailPhotos").replaceWith(photos);
  byId("detailName").textContent = mesh.name;
  byId("detailGroup").textContent = `${mesh.group} · ${mesh.folder}`;
  byId("detailPath").textContent = mesh.path;
  byId("detailNote").textContent = shotOf(mesh)?.note ?? "";
  byId("copyPath").textContent = "Copy path";
  byId("detail").showModal();
}

// ---- events ------------------------------------------------------------------------------

byId("copyPath").addEventListener("click", async () => {
  await navigator.clipboard.writeText(byId("detailPath").textContent);
  byId("copyPath").textContent = "Copied";
});

let searchDelay;
byId("search").addEventListener("input", (event) => {
  clearTimeout(searchDelay);
  searchDelay = setTimeout(() => { state.query = event.target.value.trim(); update(); }, 150);
});

byId("photographedOnly").addEventListener("change", (event) => {
  state.photographedOnly = event.target.checked;
  update();
});

window.addEventListener("hashchange", () => { if (state.meshes.length) readFiltersFromUrl(); });

// load the next page of cards when the end of the grid comes into view
new IntersectionObserver(([entry]) => {
  if (entry.isIntersecting && state.rendered < state.visible.length) renderNextPage();
}, { rootMargin: "800px" }).observe(byId("loadMore"));

load();
