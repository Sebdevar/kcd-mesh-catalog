// Entry point: holds the page state and wires the controls to the catalogue and the view.
// Every local file is loaded with the same ?v= key (see README.md, "Changing the site").

import { Catalogue } from "./catalogue.js?v=10";
import { filtersFromHash, hashFromFilters } from "./filters.js?v=10";
import { byId, meshCard, renderCards, renderGroups, renderResultCount, showDetail, showFilterControls, showLoadError, showSelectedGroup } from "./view.js?v=10";

const CARDS_PER_PAGE = 120;
const SEARCH_DELAY_MS = 150;

let catalogue;
try {
  catalogue = await Catalogue.load();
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

function refresh() {
  results = catalogue.search(filters);
  showSelectedGroup(filters.group);
  renderResultCount(results.length, results.filter((mesh) => catalogue.isPhotographed(mesh)).length);
  renderedCount = 0;
  renderNextPage();
}

function renderNextPage() {
  const page = results.slice(renderedCount, renderedCount + CARDS_PER_PAGE);
  renderCards(page.map((mesh) => meshCard(mesh, catalogue.shotOf(mesh), openDetail)), renderedCount === 0);
  renderedCount += page.length;
}

function openDetail(mesh) {
  showDetail(mesh, catalogue.shotOf(mesh));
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
