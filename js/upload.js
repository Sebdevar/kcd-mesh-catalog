// The upload page: pick a mesh with no photos, or one of its other materials with none, prepare up to 4 photos
// (2 for another material) in the browser, send them to the relay.
// The relay (relay/ in the repository) opens a pull request that merges on its own when every check passes.

import { Catalogue } from "./catalogue.js";
import { GREEN_THRESHOLD, greenScore } from "./green.js";
import { button, byId, element } from "./dom.js";
import { RELAY_URL } from "./relay-config.js";
import { uploadStem } from "./naming.js";
import { MAX_PHOTO_BYTES, maxPhotosFor, searchUploadable, uploadableLooks, uploadableMeshes, uploadKey } from "./uploadable.js";

const MAX_SIDE = 1000;           // pixels, longest side
const JPEG_QUALITY = 0.85;
const PASSCODE_KEY = "kcd-upload-passcode";

let catalogue = null;     // every mesh and the photos on the catalogue
let pending = new Set(); // the upload stems waiting to merge (see uploadStem)
let meshes = [];         // the meshes with a look that can take an upload
let chosen = null;       // the chosen mesh
let look = "";           // the chosen look: "" for the mesh's own, or the name of one of its other materials
let photos = [];         // { blob, url, score, name } in upload order

const maxPhotos = () => maxPhotosFor(look);

function setStatus(text) {
  byId("uploadStatus").textContent = text;
}

// ---- mesh choice ----

function renderResults() {
  const query = byId("meshSearch").value.trim();
  const found = query ? searchUploadable(meshes, query) : [];
  byId("meshResults").replaceChildren(...found.map((mesh) => {
    const item = element("li");
    item.append(button(mesh.path, () => choose(mesh)));
    return item;
  }));
}

/** Chooses `mesh` (or none) and one of its looks that can take an upload: `material` when it is one, else the first. */
function choose(mesh, material = "") {
  chosen = mesh;
  byId("chosenMesh").textContent = mesh ? `Chosen: ${mesh.path}` : "";
  byId("meshResults").replaceChildren();
  if (mesh) byId("meshSearch").value = mesh.name;
  const looks = mesh ? uploadableLooks(mesh, catalogue.shots, pending) : [];
  const select = byId("look");
  select.replaceChildren(...looks.map((name) => Object.assign(element("option", "", name ? `With the ${name} material` : "Its own look"), { value: name })));
  // a mesh with no other materials needs no choice
  byId("lookChoice").hidden = !looks.some(Boolean);
  setLook(looks.includes(material) ? material : (looks[0] ?? ""));
}

/** Sets the look; photos past its limit are dropped. */
function setLook(name) {
  look = name;
  byId("look").value = name;
  const max = maxPhotos();
  byId("photoHint").textContent = look
    ? `Up to ${max}, each taken against the editor's green background, with the mesh's material set to ${look}. Photo 1 is the thumbnail.`
    : `Up to ${max}, each taken against the editor's green background. Photo 1 is the thumbnail. For a door, photo 1 is the front and photo 2 the back.`;
  if (photos.length > max) {
    photos.splice(max).forEach((photo) => URL.revokeObjectURL(photo.url));
    setStatus(`Another material takes at most ${max} photos: the photos after photo ${max} were removed.`);
  }
  renderPhotos();
}

// ---- photos ----

/** Shrinks the file to at most MAX_SIDE pixels, scores its edges and encodes it as a JPEG. */
async function preparePhoto(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = element("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
  const score = greenScore(width, height, (x, y) => {
    const i = (y * width + x) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  });
  let blob;
  for (const quality of [JPEG_QUALITY, 0.75, 0.65]) {
    blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob.size <= MAX_PHOTO_BYTES) break;
  }
  return { blob, url: URL.createObjectURL(blob), score, name: file.name };
}

function photoProblem(photo) {
  if (photo.score < GREEN_THRESHOLD) {
    return `Background is not green enough: ${Math.round(photo.score * 100)}% of the edge is green, it needs ${Math.round(GREEN_THRESHOLD * 100)}%.`;
  }
  if (photo.blob.size > MAX_PHOTO_BYTES) return "Too large even after shrinking it.";
  return "";
}

function move(index, by) {
  const to = index + by;
  if (to < 0 || to >= photos.length) return;
  [photos[index], photos[to]] = [photos[to], photos[index]];
  renderPhotos();
}

function remove(index) {
  URL.revokeObjectURL(photos[index].url);
  photos.splice(index, 1);
  renderPhotos();
}

function renderPhotos() {
  byId("photoSlots").replaceChildren(...photos.map((photo, index) => {
    const slot = element("li", "photo-slot");
    const img = element("img");
    img.src = photo.url;
    img.alt = `Photo ${index + 1}`;
    const info = element("div", "photo-info");
    info.append(element("strong", "", index === 0 ? "Photo 1, the thumbnail" : `Photo ${index + 1}`), element("span", "photo-name", photo.name));
    const problem = photoProblem(photo);
    info.append(element("span", problem ? "photo-problem" : "photo-ok", problem || `Green background: ${Math.round(photo.score * 100)}%`));
    const tools = element("div", "photo-tools");
    tools.append(
      button("↑", () => move(index, -1), { label: `Move photo ${index + 1} up`, disabled: index === 0 }),
      button("↓", () => move(index, 1), { label: `Move photo ${index + 1} down`, disabled: index === photos.length - 1 }),
      button("Remove", () => remove(index), { label: `Remove photo ${index + 1}` }),
    );
    slot.append(img, info, tools);
    return slot;
  }));
  byId("photoFiles").disabled = photos.length >= maxPhotos();
}

async function addFiles(files) {
  const room = maxPhotos() - photos.length;
  if (files.length > room) setStatus(`Only ${maxPhotos()} photos for this look: the first ${room} were added.`);
  for (const file of [...files].slice(0, room)) {
    try {
      photos.push(await preparePhoto(file));
    } catch {
      setStatus(`${file.name} could not be read as an image.`);
    }
  }
  renderPhotos();
}

// ---- sending ----

function formProblem() {
  if (!byId("passcode").value) return "Enter the passcode.";
  if (!chosen) return "Choose a mesh.";
  if (!photos.length) return "Add at least one photo.";
  if (photos.length > maxPhotos()) return `This look takes at most ${maxPhotos()} photos.`;
  if (photos.some(photoProblem)) return "Remove or replace the photos marked in red.";
  return "";
}

async function send(event) {
  event.preventDefault();
  const result = byId("sendResult");
  const problem = formProblem();
  if (problem) {
    result.textContent = problem;
    return;
  }
  localStorage.setItem(PASSCODE_KEY, byId("passcode").value);
  const form = new FormData();
  form.append("passcode", byId("passcode").value);
  form.append("mesh", chosen.path);
  if (look) form.append("material", look);
  form.append("name", byId("contributor").value.trim());
  photos.forEach((photo, index) => form.append(`photo${index + 1}`, photo.blob, `photo${index + 1}.jpg`));
  byId("send").disabled = true;
  result.textContent = "Sending…";
  try {
    const response = await fetch(`${RELAY_URL}/upload`, { method: "POST", body: form });
    const answer = await response.json().catch(() => ({ error: `The relay answered ${response.status}.` }));
    if (!response.ok) throw new Error(answer.error ?? `The relay answered ${response.status}.`);
    result.replaceChildren("Sent. ", Object.assign(element("a", "", "See the pull request"), { href: answer.pr, target: "_blank", rel: "noopener" }),
      ". If every check passes it merges by itself, and the photos are on the catalogue a few minutes later.");
    pending.add(uploadStem(uploadKey(chosen.path, look)));
    meshes = uploadableMeshes(catalogue.meshes, catalogue.shots, pending);
    photos.forEach((photo) => URL.revokeObjectURL(photo.url));
    photos = [];
    choose(null);
    byId("meshSearch").value = "";
    renderPhotos();
  } catch (error) {
    result.textContent = `Not sent: ${error.message}`;
  } finally {
    byId("send").disabled = false;
  }
}

// ---- start ----

/** The uploads waiting, and whether the relay takes photos of other materials (an older one does not). */
async function pendingUploads() {
  const response = await fetch(`${RELAY_URL}/pending`);
  if (!response.ok) throw new Error(`the relay answered ${response.status}`);
  const answer = await response.json();
  return { stems: new Set(answer.stems), variants: answer.variants === true };
}

async function start() {
  if (!RELAY_URL) {
    setStatus("Uploads are not open yet.");
    byId("uploadForm").hidden = true;
    return;
  }
  byId("passcode").value = localStorage.getItem(PASSCODE_KEY) ?? "";
  try {
    const [loaded, waiting] = await Promise.all([Catalogue.load(), pendingUploads()]);
    catalogue = loaded;
    pending = waiting.stems;
    // a relay that does not take other materials would file their photos as the mesh's own: offer none then
    if (!waiting.variants) catalogue.meshes = catalogue.meshes.map(({ materials, ...mesh }) => mesh);
    meshes = uploadableMeshes(catalogue.meshes, catalogue.shots, pending);
  } catch (error) {
    setStatus(`The upload page could not load (${error.message}). Try reloading the page.`);
    byId("uploadForm").hidden = true;
    return;
  }
  const params = new URLSearchParams(location.search);
  const wanted = params.get("mesh");
  const material = params.get("material") ?? "";
  if (wanted) {
    const mesh = meshes.find((m) => m.path === wanted);
    const looks = mesh ? uploadableLooks(mesh, catalogue.shots, pending) : [];
    // without a material, the mesh's first look that can take an upload: its own, or one of its other materials
    if (looks.includes(material) || (looks.length && !material)) choose(mesh, material);
    else if (material) setStatus(`${wanted} with the ${material} material already has photos or an upload waiting, or is not in the catalogue. Choose another.`);
    else setStatus(`${wanted} already has photos or an upload waiting, or is not in the catalogue. Choose another mesh.`);
  }
  byId("meshSearch").addEventListener("input", renderResults);
  byId("look").addEventListener("change", (event) => setLook(event.target.value));
  byId("photoFiles").addEventListener("change", async (event) => {
    await addFiles(event.target.files);
    event.target.value = "";
  });
  byId("uploadForm").addEventListener("submit", send);
}

start();
