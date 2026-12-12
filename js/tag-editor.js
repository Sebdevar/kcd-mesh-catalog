// The tag box in the detail dialog: the mesh's tags, and a box to add one, with suggestions from the tags in use.
// Tags cannot be removed here (the owner does that with tools/tags.py). Tag names are visitors' text, so they are
// only ever put on the page as text, never as HTML.

import { button, element } from "./dom.js";
import {
  cleanTagName, closeTag, countOf, findTagLike, includesTag, INVALID_TAG_NAME, MAX_TAG_LENGTH, protectedTag, protectedTagMessage, suggestTags,
} from "./tags.js";

const SUGGESTIONS = 8;

/** The message for a tag the mesh already has. */
export function alreadyTagged(name) {
  return `Already tagged ${name}.`;
}

/** The option index after an arrow key: down from none is the first, up from none or the first is the last; -1 with no options. */
export function nextOption(index, count, key) {
  if (count === 0) return -1;
  if (key === "ArrowDown") return (index + 1) % count;
  if (key === "ArrowUp") return index <= 0 ? count - 1 : index - 1;
  return index;
}

/** A copy of `counts` (with no prototype, so any tag name is safe) with one more for each tag in `after` not in `before`. */
export function countAdded(counts, before, after) {
  const result = Object.assign(Object.create(null), counts);
  for (const tag of after) if (!includesTag(before, tag)) result[tag] = countOf(result, tag) + 1;
  return result;
}

/** Suggestions for what was typed, leaving out the tags the mesh already has, in any case or as a plural or singular,
 *  and the protected tags, which cannot be added by hand. */
export function editorSuggestions(input, counts, tags, limit = SUGGESTIONS) {
  const own = (name) => findTagLike(tags, name) !== undefined || protectedTag(name) !== undefined;
  // each own tag usually hides at most 3 names (itself, a plural, a singular): ask for enough to fill the list
  return suggestTags(input, counts, limit + 3 * tags.length).filter((name) => !own(name)).slice(0, limit);
}

/** What typing `input` and pressing Enter means: empty, invalid, have (nothing to do), protected (cannot be added by hand),
 *  ask ("Did you mean"), or add `name`. */
export function tagChoice(input, counts, tags) {
  if (typeof input !== "string" || !input.trim()) return { kind: "empty" };
  const name = cleanTagName(input);
  if (name === null) return { kind: "invalid" };
  // a tag the mesh has in any case, or a plural or singular of it ("Fences" for "Fence"), is already there
  const own = findTagLike(tags, name);
  if (own !== undefined) return { kind: "have", name: own };
  const reserved = protectedTag(name);
  if (reserved !== undefined) return { kind: "protected", name: reserved };
  // a tag differing only in case is used as stored; a plural or a typo of one is asked about first
  const close = closeTag(name, counts);
  if (close && protectedTag(close.name) !== undefined) return { kind: "protected", name: close.name };
  if (close && !close.same) return { kind: "ask", name: close.name, typed: name };
  return { kind: "add", name: close ? close.name : name };
}

let editors = 0; // numbers each editor, for unique element ids

/** The tag labels and the add box. `onAdd(name)` sends a tag and resolves to the mesh's tags, or rejects with a message to show. */
export function tagEditor({ tags, counts, onAdd }) {
  tags = [...tags];
  counts = countAdded(counts, [], []); // a copy, updated here as tags are added, for the suggestions
  const id = `tagEditor${++editors}`;

  const labels = element("div", "tag-labels");
  const input = element("input", "tag-input");
  Object.assign(input, { type: "text", placeholder: "add a tag", autocomplete: "off", spellcheck: false, maxLength: MAX_TAG_LENGTH });
  input.setAttribute("aria-label", "Add a tag");
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("aria-controls", `${id}-list`);
  const list = element("ul", "tag-suggestions");
  list.id = `${id}-list`;
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Tags in use");
  list.hidden = true;
  const box = element("div", "tag-box");
  box.append(input, list);
  const prompt = element("p", "tag-prompt");
  prompt.hidden = true;
  const error = element("p", "tag-error");
  error.setAttribute("aria-live", "polite");

  let options = []; // the names in the list
  let active = -1;  // the highlighted option, -1 for none
  let sending = false;

  function renderLabels() {
    labels.replaceChildren(...tags.map((name) => element("span", "tag-label", name)));
    labels.hidden = tags.length === 0;
  }

  function showActive() {
    [...list.children].forEach((option, index) => option.setAttribute("aria-selected", String(index === active)));
    if (active < 0) {
      input.removeAttribute("aria-activedescendant");
      return;
    }
    input.setAttribute("aria-activedescendant", list.children[active].id);
    list.children[active].scrollIntoView({ block: "nearest" });
  }

  function setOpen(open) {
    list.hidden = !open;
    input.setAttribute("aria-expanded", String(open));
  }

  function openList() {
    options = editorSuggestions(input.value, counts, tags);
    active = -1;
    list.replaceChildren(...options.map((name, index) => {
      const option = element("li", "", name);
      option.id = `${id}-option-${index}`;
      option.setAttribute("role", "option");
      option.addEventListener("click", () => add(name));
      return option;
    }));
    setOpen(options.length > 0);
    showActive();
  }

  function closeList() {
    setOpen(false);
    active = -1;
    showActive();
  }

  function hidePrompt() {
    prompt.hidden = true;
    prompt.replaceChildren();
  }

  function showPrompt(name, typed) {
    prompt.replaceChildren("Did you mean ", element("strong", "", name), "? ",
      button(`Use ${name}`, () => add(name)), " ", button(`Create "${typed}"`, () => add(typed)));
    prompt.hidden = false;
  }

  /** Shows `text` on the message line (empty clears it): red for an error, muted for a note. */
  function showMessage(text, note = false) {
    error.textContent = text;
    error.classList.toggle("tag-note", note);
  }

  /** Empties the box and says the mesh already has the tag, in the mesh's spelling (a note, not an error). */
  function showHave(name) {
    input.value = "";
    closeList();
    hidePrompt();
    showMessage(alreadyTagged(findTagLike(tags, name) ?? name), true);
  }

  async function add(name) {
    if (sending) return;
    if (findTagLike(tags, name) !== undefined) return showHave(name); // a clicked suggestion or "Use"/"Create" too
    if (protectedTag(name) !== undefined) return showMessage(protectedTagMessage(protectedTag(name)));
    sending = true;
    closeList();
    hidePrompt();
    showMessage("");
    input.disabled = true;
    try {
      const now = await onAdd(name);
      counts = countAdded(counts, tags, now);
      tags = [...now];
      renderLabels();
      input.value = "";
    } catch (failure) {
      showMessage(failure.message);
    } finally {
      sending = false;
      input.disabled = false;
      input.focus();
    }
  }

  function submit() {
    const choice = tagChoice(input.value, counts, tags);
    if (choice.kind === "empty") return;
    closeList();
    if (choice.kind === "invalid") showMessage(INVALID_TAG_NAME);
    else if (choice.kind === "have") showHave(choice.name);
    else if (choice.kind === "protected") showMessage(protectedTagMessage(choice.name));
    else if (choice.kind === "ask") showPrompt(choice.name, choice.typed);
    else add(choice.name);
  }

  input.addEventListener("input", () => {
    hidePrompt();
    showMessage("");
    openList();
  });
  input.addEventListener("click", () => {
    if (list.hidden) openList();
  });
  input.addEventListener("blur", closeList);
  input.addEventListener("keydown", (event) => {
    if (event.isComposing) return; // the keys belong to the input method (IME) until the text is confirmed
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (list.hidden) openList();
      active = nextOption(active, options.length, event.key);
      showActive();
    } else if (event.key === "Enter") {
      if (!list.hidden && active >= 0) add(options[active]);
      else submit();
    } else if (event.key === "Escape" && !(list.hidden && prompt.hidden)) {
      // closes the list or the prompt first; a second Escape closes the dialog
      closeList();
      hidePrompt();
    } else {
      return;
    }
    event.preventDefault();
  });
  // keeps the focus in the box when an option is clicked
  list.addEventListener("mousedown", (event) => event.preventDefault());

  renderLabels();
  const editor = element("div", "tag-editor");
  editor.append(labels, box, prompt, error);
  return editor;
}
