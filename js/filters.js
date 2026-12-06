// The search filters and their place in the address bar, so a filtered view can be shared as a link:
//   #q=bucket&g=Furniture&shot=1

import { ALL_GROUPS } from "./catalogue.js?v=10";

export function filtersFromHash(hash) {
  const params = new URLSearchParams(hash.slice(1));
  return {
    query: params.get("q") ?? "",
    group: params.get("g") ?? ALL_GROUPS,
    photographedOnly: params.get("shot") === "1",
  };
}

export function hashFromFilters({ query, group, photographedOnly }) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (group !== ALL_GROUPS) params.set("g", group);
  if (photographedOnly) params.set("shot", "1");
  return params.size ? `#${params}` : "";
}
