// Entry point: holds the page state and wires the controls to the catalogue and the view.

import { Catalogue } from "./catalogue.js";
import { filtersFromHash, hashFromFilters } from "./filters.js";
import { byId, meshCard, renderGroups, renderResultCount, showDetail } from "./view.js";

const CARDS_PER_PAGE = 120;
const SEARCH_DELAY_MS = 150;

const catalogue = await Catalogue.load();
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
  byId("search").value = filters.query;
  byId("photographedOnly").checked = filters.photographedOnly;
  refresh();
}

function refresh() {
  results = catalogue.search(filters);
  renderGroups(catalogue.groupCounts(), filters.group, (group) => setFilters({ group }));
  renderResultCount(results.length, results.filter((mesh) => catalogue.isPhotographed(mesh)).length);
  byId("grid").replaceChildren();
  renderedCount = 0;
  renderNextPage();
}

function renderNextPage() {
  const page = results.slice(renderedCount, renderedCount + CARDS_PER_PAGE);
  renderedCount += page.length;
  byId("grid").append(...page.map((mesh) => meshCard(mesh, catalogue.shotOf(mesh), openDetail)));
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

byId("copyPath").addEventListener("click", async () => {
  await navigator.clipboard.writeText(byId("detailPath").textContent);
  byId("copyPath").textContent = "Copied";
});

window.addEventListener("hashchange", loadFiltersFromUrl);

// load the next page of cards when the end of the grid comes into view
new IntersectionObserver(([entry]) => {
  if (entry.isIntersecting && renderedCount < results.length) renderNextPage();
}, { rootMargin: "800px" }).observe(byId("loadMore"));

loadFiltersFromUrl();
