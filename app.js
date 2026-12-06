// The catalogue: data/meshes.json (every mesh, from tools/build_catalog.py) joined with
// data/shots.json (photos taken in the editor: { "<mesh path>": { "img": "img/x.jpg", "note": "" } }).
const PAGE = 120;
const state = { all: [], shots: {}, group: "All", q: "", shotOnly: false, list: [], shown: 0 };
const $ = (id) => document.getElementById(id);

async function load() {
  const [meshes, shots] = await Promise.all([
    fetch("data/meshes.json", { cache: "no-cache" }).then((r) => r.json()),
    fetch("data/shots.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
  ]);
  state.shots = shots;
  // meshes marked unusable after a look in the game stay out of the catalogue
  state.all = meshes.filter((m) => !(shots[m.path] && shots[m.path].unusable));
  readHash();
}

function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  state.q = p.get("q") || "";
  state.group = p.get("g") || "All";
  state.shotOnly = p.get("shot") === "1";
  $("q").value = state.q;
  $("shotOnly").checked = state.shotOnly;
  renderGroups();
  apply();
}

function renderGroups() {
  const counts = {};
  for (const m of state.all) counts[m.group] = (counts[m.group] || 0) + 1;
  const names = ["All", ...Object.keys(counts).sort((a, b) => counts[b] - counts[a])];
  $("groups").replaceChildren(...names.map((g) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = g;
    const n = document.createElement("span");
    n.className = "n";
    n.textContent = g === "All" ? state.all.length : counts[g];
    b.append(n);
    b.setAttribute("aria-pressed", String(g === state.group));
    b.addEventListener("click", () => { state.group = g; renderGroups(); apply(); });
    return b;
  }));
}

function apply() {
  const words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
  state.list = state.all.filter((m) =>
    (state.group === "All" || m.group === state.group) &&
    (!state.shotOnly || state.shots[m.path]) &&
    words.every((w) => m.path.includes(w)));
  // photographed meshes first, then by path
  state.list.sort((a, b) => (!!state.shots[b.path] - !!state.shots[a.path]) || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const photos = state.list.filter((m) => state.shots[m.path]).length;
  $("count").textContent = `${state.list.length.toLocaleString()} meshes, ${photos} photographed`;
  const p = new URLSearchParams();
  if (state.q) p.set("q", state.q);
  if (state.group !== "All") p.set("g", state.group);
  if (state.shotOnly) p.set("shot", "1");
  history.replaceState(null, "", p.toString() ? `#${p}` : location.pathname);
  $("grid").replaceChildren();
  state.shown = 0;
  more();
}

function more() {
  const next = state.list.slice(state.shown, state.shown + PAGE);
  state.shown += next.length;
  $("grid").append(...next.map(card));
}

function thumb(m, cls) {
  const box = document.createElement("div");
  box.className = cls;
  const s = state.shots[m.path];
  if (s && s.img) {
    const img = document.createElement("img");
    img.src = s.img + (s.v ? `?v=${s.v}` : "");
    img.alt = m.name;
    img.loading = "lazy";
    box.append(img);
  } else {
    const t = document.createElement("span");
    t.className = "none";
    t.textContent = "not photographed yet";
    box.append(t);
  }
  return box;
}

function card(m) {
  const b = document.createElement("button");
  b.className = "card";
  b.type = "button";
  const meta = document.createElement("div");
  meta.className = "meta";
  const name = document.createElement("div");
  name.className = "name";
  name.textContent = m.name;
  const folder = document.createElement("div");
  folder.className = "folder";
  folder.textContent = m.folder;
  meta.append(name, folder);
  b.append(thumb(m, "thumb"), meta);
  b.addEventListener("click", () => openDetail(m));
  return b;
}

function openDetail(m) {
  const box = Object.assign(thumb(m, "detail-img"), { id: "dImg" });
  const s = state.shots[m.path];
  if (s && s.img && s.back) {
    // doors and other two-sided items: front and back side by side
    const img = document.createElement("img");
    img.src = s.back + (s.v ? `?v=${s.v}` : "");
    img.alt = `${m.name}, other side`;
    box.append(img);
    box.classList.add("two");
  }
  $("dImg").replaceWith(box);
  $("dName").textContent = m.name;
  $("dGroup").textContent = `${m.group} · ${m.folder}`;
  $("dPath").textContent = m.path;
  $("dNote").textContent = (state.shots[m.path] && state.shots[m.path].note) || "";
  $("dCopy").textContent = "Copy path";
  $("detail").showModal();
}

$("dCopy").addEventListener("click", async () => {
  await navigator.clipboard.writeText($("dPath").textContent);
  $("dCopy").textContent = "Copied";
});
let timer;
$("q").addEventListener("input", (e) => {
  clearTimeout(timer);
  timer = setTimeout(() => { state.q = e.target.value.trim(); apply(); }, 150);
});
$("shotOnly").addEventListener("change", (e) => { state.shotOnly = e.target.checked; apply(); });
window.addEventListener("hashchange", () => { if (state.all.length) readHash(); });
new IntersectionObserver((es) => { if (es[0].isIntersecting && state.shown < state.list.length) more(); },
  { rootMargin: "800px" }).observe($("more"));

load();
