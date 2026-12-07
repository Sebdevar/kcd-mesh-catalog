// The search filters and their place in the address bar, so a filtered view can be shared as a link:
//   #q=bucket&g=Furniture&shot=1&t=Fence,Decal

import { ALL_GROUPS } from "./catalogue.js";
import { includesTag } from "./tags.js";

export function filtersFromHash(hash) {
  const params = new URLSearchParams(hash.slice(1));
  return {
    query: params.get("q") ?? "",
    group: params.get("g") ?? ALL_GROUPS,
    photographedOnly: params.get("shot") === "1",
    tags: (params.get("t") ?? "").split(",").filter(Boolean), // tag names cannot contain commas
  };
}

export function hashFromFilters({ query, group, photographedOnly, tags }) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (group !== ALL_GROUPS) params.set("g", group);
  if (photographedOnly) params.set("shot", "1");
  if (tags.length) params.set("t", tags.join(","));
  return params.size ? `#${params.toString().replaceAll("%2C", ",")}` : "";
}

/** The selected tags with `name` turned off if it was on (ignoring case), else on. */
export function toggleTag(selected, name) {
  if (!includesTag(selected, name)) return [...selected, name];
  const key = name.toLowerCase();
  return selected.filter((tag) => tag.toLowerCase() !== key);
}
