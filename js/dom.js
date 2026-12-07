// Small helpers for building page elements, shared by the catalogue and upload pages.
// Text is only ever set as textContent, never as HTML (tag names and file names are visitors' text).

export const byId = (id) => document.getElementById(id);

export function element(tag, className = "", text = "") {
  return Object.assign(document.createElement(tag), { className, textContent: text });
}

/** A type="button" button that runs `onClick`; `label` sets aria-label. */
export function button(text, onClick, { className = "", label, disabled = false } = {}) {
  const result = element("button", className, text);
  result.type = "button";
  result.disabled = disabled;
  if (label) result.setAttribute("aria-label", label);
  if (onClick) result.addEventListener("click", onClick);
  return result;
}
