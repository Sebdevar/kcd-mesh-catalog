// The upload page: pick a mesh with no photos, prepare up to 4 photos in the browser, send them to the relay.
// The relay (relay/ in the repository) opens a pull request that merges on its own when every check passes.

import { Catalogue } from "./catalogue.js";
import { GREEN_THRESHOLD, greenScore } from "./green.js";
import { RELAY_URL } from "./relay-config.js";
import { MAX_PHOTOS, searchUploadable, uploadableMeshes } from "./uploadable.js";

const MAX_SIDE = 1000;           // pixels, longest side
const JPEG_QUALITY = 0.85;
const MAX_BYTES = 500 * 1024;    // the relay refuses larger files
const PASSCODE_KEY = "kcd-upload-passcode";

const byId = (id) => document.getElementById(id);
const element = (tag, className = "", text = "") => Object.assign(document.createElement(tag), { className, textContent: text });

let meshes = [];   // the meshes that can take an upload
let chosen = null; // the chosen mesh
let photos = [];   // { blob, url, score, name } in upload order

function setStatus(text) {
  byId("uploadStatus").textContent = text;
}

// ---- mesh choice ----

function renderResults() {
  const query = byId("meshSearch").value.trim();
  const found = query ? searchUploadable(meshes, query) : [];
  byId("meshResults").replaceChildren(...found.map((mesh) => {
    const item = element("li");
    const button = element("button", "", mesh.path);
    button.type = "button";
    button.addEventListener("click", () => choose(mesh));
    item.append(button);
    return item;
  }));
}

function choose(mesh) {
  chosen = mesh;
  byId("chosenMesh").textContent = mesh ? `Chosen: ${mesh.path}` : "";
  byId("meshResults").replaceChildren();
  if (mesh) byId("meshSearch").value = mesh.name;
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
    if (blob.size <= MAX_BYTES) break;
  }
  return { blob, url: URL.createObjectURL(blob), score, name: file.name };
}

function photoProblem(photo) {
  if (photo.score < GREEN_THRESHOLD) {
    return `Background is not green enough: ${Math.round(photo.score * 100)}% of the edge is green, it needs ${Math.round(GREEN_THRESHOLD * 100)}%.`;
  }
  if (photo.blob.size > MAX_BYTES) return "Too large even after shrinking it.";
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

function smallButton(text, label, onClick, disabled = false) {
  const button = element("button", "", text);
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.disabled = disabled;
  button.addEventListener("click", onClick);
  return button;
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
      smallButton("↑", `Move photo ${index + 1} up`, () => move(index, -1), index === 0),
      smallButton("↓", `Move photo ${index + 1} down`, () => move(index, 1), index === photos.length - 1),
      smallButton("Remove", `Remove photo ${index + 1}`, () => remove(index)),
    );
    slot.append(img, info, tools);
    return slot;
  }));
  byId("photoFiles").disabled = photos.length >= MAX_PHOTOS;
}

async function addFiles(files) {
  const room = MAX_PHOTOS - photos.length;
  if (files.length > room) setStatus(`Only ${MAX_PHOTOS} photos per upload: the first ${room} were added.`);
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
    meshes = meshes.filter((mesh) => mesh !== chosen);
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

async function pendingStems() {
  const response = await fetch(`${RELAY_URL}/pending`);
  if (!response.ok) throw new Error(`the relay answered ${response.status}`);
  return new Set((await response.json()).stems);
}

async function start() {
  if (!RELAY_URL) {
    setStatus("Uploads are not open yet.");
    byId("uploadForm").hidden = true;
    return;
  }
  byId("passcode").value = localStorage.getItem(PASSCODE_KEY) ?? "";
  try {
    const [catalogue, pending] = await Promise.all([Catalogue.load(), pendingStems()]);
    meshes = uploadableMeshes(catalogue.meshes, catalogue.shots, pending);
  } catch (error) {
    setStatus(`The upload page could not load (${error.message}). Try reloading the page.`);
    byId("uploadForm").hidden = true;
    return;
  }
  const wanted = new URLSearchParams(location.search).get("mesh");
  if (wanted) {
    const mesh = meshes.find((m) => m.path === wanted);
    if (mesh) choose(mesh);
    else setStatus(`${wanted} already has photos or an upload waiting, or is not in the catalogue. Choose another mesh.`);
  }
  byId("meshSearch").addEventListener("input", renderResults);
  byId("photoFiles").addEventListener("change", async (event) => {
    await addFiles(event.target.files);
    event.target.value = "";
  });
  byId("uploadForm").addEventListener("submit", send);
}

start();
