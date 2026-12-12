// Entry point: holds the page state and wires the controls to the catalogue and the view.

import { Catalogue } from "./catalogue.js";
import { filtersFromHash, hashFromFilters, toggleTag } from "./filters.js";
import { RELAY_URL } from "./relay-config.js";
import { byId } from "./dom.js";
import { tagEditor } from "./tag-editor.js";
import { loadTags, sendTag } from "./tag-store.js";
import {
  focusCard, meshCard, renderCards, renderGroups, renderResultCount, renderTagFilters, showDetail, showFilterControls, showLoadError,
  showSelectedGroup,
} from "./view.js";

const CARDS_PER_PAGE = 120;
const SEARCH_DELAY_MS = 150;

let catalogue;
try {
  // the tags never fail to load: without the relay they come from the nightly copy, or there are none
  const [loaded, { meshes }] = await Promise.all([Catalogue.load(), loadTags({ relayUrl: RELAY_URL })]);
  catalogue = loaded;
  catalogue.setTags(meshes);
} catch (error) {
  showLoadError(error);
  throw error;
}
let filters;
let results = [];      // meshes matching the filters, in display order
let renderedCount = 0; // how many of `results` are on the page

function setFilters(changes) {
  filters = { ...filters, ...changes };
  history.replaceState(null, "", hashFromFilters(filters) || location.pathname);
  refresh();
}

// for filters that come from the address bar rather than from the controls themselves
function loadFiltersFromUrl() {
  filters = filtersFromHash(location.hash);
  showFilterControls(filters);
  refresh();
}

// `keepPage` redraws as many cards as are shown now, so the grid behind the dialog stays where it is
function refresh(keepPage = false) {
  const shown = keepPage ? renderedCount : 0;
  results = catalogue.search(filters);
  showSelectedGroup(filters.group);
  renderTagFilters(catalogue.tagCounts(), filters.tags, (name) => setFilters({ tags: toggleTag(filters.tags, name) }));
  renderResultCount(results.length, results.filter((mesh) => catalogue.isPhotographed(mesh)).length);
  renderedCount = 0;
  renderNextPage(Math.max(shown, CARDS_PER_PAGE));
}

function renderNextPage(size = CARDS_PER_PAGE) {
  const page = results.slice(renderedCount, renderedCount + size);
  renderCards(page.map((mesh) => meshCard(mesh, catalogue.photosOf(mesh), catalogue.shotOf(mesh)?.v, openDetail, catalogue.tagsOf(mesh))), renderedCount === 0);
  renderedCount += page.length;
}

/** Sends a tag for a mesh and shows it everywhere; resolves to the mesh's tags. The dialog stays open. */
async function addTag(mesh, name) {
  if (!RELAY_URL) throw new Error("Tagging is not open yet.");
  const tags = await sendTag({ relayUrl: RELAY_URL, mesh: mesh.path, tag: name });
  catalogue.setMeshTags(mesh.path, tags);
  refresh(true);
  return catalogue.tagsOf(mesh); // with the derived tags (Variants), which the relay does not store
}

let openPath; // the mesh in the detail dialog, to put focus back on its card when the dialog closes
const detail = byId("detail");
detail.addEventListener("close", () => focusCard(openPath));

// a click on the backdrop closes the dialog; both the press and the release must be outside it,
// so selecting text inside and letting go outside keeps it open
const outsideDetail = (event) => {
  if (event.target !== detail) return false;
  const box = detail.getBoundingClientRect();
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
};
let pressedOutside = false;
detail.addEventListener("pointerdown", (event) => {
  pressedOutside = outsideDetail(event);
});
detail.addEventListener("click", (event) => {
  if (pressedOutside && outsideDetail(event)) detail.close();
  pressedOutside = false;
});

function openDetail(mesh) {
  openPath = mesh.path;
  const editor = tagEditor({ tags: catalogue.tagsOf(mesh), counts: catalogue.tagCounts(), onAdd: (name) => addTag(mesh, name) });
  showDetail(mesh, catalogue.shotOf(mesh), catalogue.photosOf(mesh), editor, (material) => catalogue.materialPhotosOf(mesh, material));
}

let searchTimer;
byId("search").addEventListener("input", (event) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => setFilters({ query: event.target.value.trim() }), SEARCH_DELAY_MS);
});

byId("photographedOnly").addEventListener("change", (event) => setFilters({ photographedOnly: event.target.checked }));

window.addEventListener("hashchange", loadFiltersFromUrl);

// load the next page of cards when the end of the grid comes into view
new IntersectionObserver(([entry]) => {
  if (entry.isIntersecting && renderedCount < results.length) renderNextPage();
}, { rootMargin: "800px" }).observe(byId("loadMore"));

renderGroups(catalogue.groupCounts(), (group) => setFilters({ group }));
loadFiltersFromUrl();
