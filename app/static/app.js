const $ = (s) => document.querySelector(s);
const region = $("#region"), note = $("#note"), cats = $("#cats");
const keyPanel = $("#key-panel"), keyInput = $("#key-input"), keyToggle = $("#key-toggle");
const fileInput = $("#file-input"), qInput = $("#q");

const state = { docs: [], results: null, cat: "", q: "", open: new Set(), timer: null };

/* DOM helper: text only, never innerHTML */
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) n.append(kid instanceof Node ? kid : document.createTextNode(kid ?? ""));
  return n;
}

/* API */
const getKey = () => localStorage.getItem("sc_api_key") || "";
async function api(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { "X-API-Key": getKey(), ...(opts.headers || {}) } });
  if (!res.ok) {
    let detail = res.statusText;
    try { detail = (await res.json()).detail || detail; } catch {}
    const err = new Error(detail); err.status = res.status; throw err;
  }
  return res.json();
}

/* URL state */
function readUrl() {
  const p = new URLSearchParams(location.search);
  state.q = p.get("q") || ""; state.cat = p.get("cat") || "";
  qInput.value = state.q;
}
function writeUrl() {
  const p = new URLSearchParams();
  if (state.q) p.set("q", state.q);
  if (state.cat) p.set("cat", state.cat);
  history.replaceState(null, "", p.toString() ? `?${p}` : location.pathname);
}

function say(msg, isError = false) { note.textContent = msg; note.classList.toggle("is-error", isError); }
const fmtDate = (s) => s ? new Date(s).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "";

/* regions */
function skeleton() {
  region.setAttribute("aria-busy", "true");
  const rows = Array.from({ length: 4 }, () => el("tr", { class: "skel" }, el("td", {}, el("span")), el("td", {}, el("span")), el("td", {}, el("span")), el("td", {}, el("span"))));
  region.replaceChildren(el("div", { class: "table-wrap" }, el("table", {}, el("tbody", {}, rows))));
}

function errorView(err) {
  region.setAttribute("aria-busy", "false");
  const needsKey = err.status === 401 || err.status === 503;
  region.replaceChildren(el("div", { class: "empty" },
    el("h2", {}, needsKey ? "Add your API key" : "Could not load documents"),
    el("p", {}, needsKey ? "This server needs a key before it shows anything. Paste it under API key." : err.message),
    el("button", { type: "button", class: "btn", onclick: needsKey ? () => toggleKey(true) : refresh }, needsKey ? "Enter key" : "Try again")));
  if (needsKey) toggleKey(true);
}

async function emptyView() {
  region.setAttribute("aria-busy", "false");
  const slot = el("div", { class: "figure-slot" });
  region.replaceChildren(el("div", { class: "empty" }, slot,
    el("h2", {}, "Nothing filed yet"),
    el("p", {}, "Upload a PDF or an image. It is read, tagged and filed by meaning, then you can search it in plain words."),
    el("button", { type: "button", class: "btn", onclick: () => fileInput.click() }, "Upload documents")));
  try {
    const { drawer } = await import("./vendor/hairline.js");
    drawer(slot, { play: true, intensity: 0.5, label: "A cabinet of empty drawers" });
  } catch { /* the figure is decoration; the text carries the state */ }
}

function table(rows, searching) {
  region.setAttribute("aria-busy", "false");
  const head = el("tr", {},
    el("th", {}, "Name"), el("th", { class: "col-cat" }, "Category"), el("th", { class: "col-tags" }, "Tags"),
    searching ? el("th", { class: "r" }, "Match") : el("th", {}, "Status"),
    el("th", { class: "col-date" }, "Added"));
  const body = [];
  for (const d of rows) {
    const open = state.open.has(d.id);
    body.push(el("tr", { class: "row" },
      el("td", {}, el("div", { class: "name" },
        el("button", { type: "button", "aria-expanded": String(open), onclick: () => { open ? state.open.delete(d.id) : state.open.add(d.id); render(); } }, d.filename || "Untitled"))),
      el("td", { class: "muted col-cat" }, d.category || ""),
      el("td", { class: "col-tags" }, (d.tags || []).slice(0, 3).map((t) => el("span", { class: "tag" }, t))),
      searching
        ? el("td", { class: "score" }, d.score.toFixed(2))
        : el("td", {}, el("span", { class: `state state--${(d.status || "").toLowerCase()}` }, sentence(d.status))),
      el("td", { class: "col-date measured muted" }, fmtDate(d.upload_time))));
    if (open) {
      const full = state.docs.find((x) => x.id === d.id);
      body.push(el("tr", { class: "detail" }, el("td", { colspan: "5" }, el("div", { class: "detail-body" },
        el("div", {}, (d.tags || []).map((t) => el("span", { class: "tag" }, t))),
        full && full.content_preview ? el("pre", {}, full.content_preview) : null))));
    }
  }
  region.replaceChildren(el("div", { class: "table-wrap" }, el("table", {}, el("thead", {}, head), el("tbody", {}, body))));
}
const sentence = (s = "") => s.charAt(0) + s.slice(1).toLowerCase();

function renderChips() {
  const source = state.results ?? state.docs;
  const names = [...new Set(source.map((d) => d.category).filter(Boolean))].sort();
  cats.replaceChildren(...names.map((n) => el("button", {
    type: "button", class: "chip", "aria-pressed": String(state.cat === n),
    onclick: () => { state.cat = state.cat === n ? "" : n; writeUrl(); render(); }
  }, n)));
}

function render() {
  renderChips();
  const searching = state.results !== null;
  const source = searching ? state.results : state.docs;
  const rows = state.cat ? source.filter((d) => d.category === state.cat) : source;
  if (searching) {
    say(rows.length ? `${rows.length} ${rows.length === 1 ? "match" : "matches"} for “${state.q}”` : "");
    if (!rows.length) return noMatch();
    return table(rows, true);
  }
  if (!state.docs.length) { say(""); return emptyView(); }
  const busy = state.docs.filter((d) => d.status === "PROCESSING").length;
  say(busy ? `${busy} processing` : `${state.docs.length} ${state.docs.length === 1 ? "document" : "documents"}`);
  if (!rows.length) return noMatch();
  table(rows, false);
}

function noMatch() {
  region.setAttribute("aria-busy", "false");
  region.replaceChildren(el("div", { class: "empty" },
    el("h2", {}, "No match"),
    el("p", {}, state.q ? "Try describing the document differently, or clear the category filter." : "Nothing in this category yet."),
    el("button", { type: "button", class: "btn", onclick: clearAll }, "Clear search")));
}

/* data */
async function loadLibrary(quiet = false) {
  clearTimeout(state.timer);
  if (!quiet) skeleton();
  try {
    state.docs = (await api("/documents")).sort((a, b) => b.id - a.id);
  } catch (e) { return errorView(e); }
  if (state.results === null) render();
  if (state.docs.some((d) => d.status === "PROCESSING")) state.timer = setTimeout(() => loadLibrary(true), 3000);
}

async function runSearch(q) {
  state.q = q; writeUrl();
  if (!q) { state.results = null; return render(); }
  skeleton();
  try {
    const body = new FormData(); body.set("query_text", q);
    const res = await api("/query", { method: "POST", body });
    const seen = new Set();
    const byId = new Map(state.docs.map((d) => [d.id, d]));
    state.results = res.matches.filter((m) => !seen.has(m.id) && seen.add(m.id))
      .map((m) => ({ ...m, upload_time: byId.get(m.id)?.upload_time }));
    render();
  } catch (e) { errorView(e); }
}

function clearAll() { state.q = ""; state.cat = ""; state.results = null; qInput.value = ""; writeUrl(); render(); }
const refresh = () => (state.q ? runSearch(state.q) : loadLibrary());

async function upload(files) {
  const list = [...files]; let done = 0, failed = 0;
  for (const f of list) {
    say(`Uploading ${done + failed + 1} of ${list.length}`);
    const body = new FormData(); body.set("file", f);
    try { await api("/upload", { method: "POST", body }); done++; } catch (e) { failed++; say(`${f.name}: ${e.message}`, true); }
  }
  if (!failed) say(`${done} uploaded`);
  state.results = null; state.q = ""; qInput.value = ""; writeUrl();
  loadLibrary(true);
}

/* key panel */
function toggleKey(open) {
  const show = open ?? keyPanel.hidden;
  keyPanel.hidden = !show; keyToggle.setAttribute("aria-expanded", String(show));
  if (show) { keyInput.value = getKey(); keyInput.focus(); }
}
keyToggle.addEventListener("click", () => toggleKey());
$("#key-form").addEventListener("submit", (e) => {
  e.preventDefault();
  localStorage.setItem("sc_api_key", keyInput.value.trim());
  toggleKey(false); refresh();
});

/* wiring */
$("#search").addEventListener("submit", (e) => { e.preventDefault(); runSearch(qInput.value.trim()); });
qInput.addEventListener("input", () => { if (!qInput.value.trim() && state.results) { state.q = ""; state.results = null; writeUrl(); render(); } });
$("#upload-btn").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => { if (fileInput.files.length) upload(fileInput.files); fileInput.value = ""; });

let dragDepth = 0;
const drop = $("#drop");
addEventListener("dragenter", (e) => { if (e.dataTransfer?.types.includes("Files")) { dragDepth++; drop.hidden = false; } });
addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; drop.hidden = true; } });
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => { e.preventDefault(); dragDepth = 0; drop.hidden = true; if (e.dataTransfer.files.length) upload(e.dataTransfer.files); });

readUrl();
if (!getKey()) { errorView({ status: 401 }); }
else { loadLibrary().then(() => state.q && runSearch(state.q)); }
