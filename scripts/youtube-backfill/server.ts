/**
 * Step 2 — a small local website to review video / key / capo / tempo / time
 * signature per song.
 *
 * Each field is saved independently; unsaved fields keep tracking the DB and
 * are refreshed by the next `yt:fetch`. Reads/writes youtube-links.json
 * directly, so every Save is persisted immediately.
 *
 * Songs analyzed by scripts/audio-analysis also show what was detected from the
 * recording, reference values from songbpm.com, review notes, and a tap-tempo
 * box (focus it, then tap any key to the beat).
 *
 *   pnpm run yt:review
 */
import http from "node:http";

import { audioInfo, loadAudioContext } from "./audio-info";
import { loadData, parseYoutubeId, saveData, type BackfillField } from "./common";

const PORT = Number(process.env.REVIEW_PORT) || 4321;

const PAGE = /* html */ `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Song metadata review</title>
<style>
  :root { color-scheme: dark; --bg: #0e0e11; --card: #17171c; --line: #2c2c34; --muted: #a1a1aa; --dim: #71717a; --text: #ececf1; --blue: #60a5fa; --green: #4ade80; --amber: #fbbf24; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.45 system-ui, sans-serif; background: var(--bg); color: var(--text); }
  header { position: sticky; top: 0; background: #141418; border-bottom: 1px solid var(--line); padding: 12px 20px; z-index: 10; }
  .head-row { display: flex; align-items: baseline; gap: 14px; margin-bottom: 8px; }
  h1 { font-size: 17px; margin: 0; }
  #summary { color: var(--muted); font-size: 13px; }
  .bar { height: 6px; background: var(--line); border-radius: 99px; overflow: hidden; margin-bottom: 10px; }
  .bar > div { height: 100%; background: #22c55e; transition: width .2s; }
  .filters { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
  .filters .sep { width: 1px; height: 22px; background: var(--line); margin: 0 6px; }
  .filters button { background: #22222a; color: #d4d4d8; border: 1px solid #34343d; border-radius: 99px; padding: 5px 12px; cursor: pointer; font-size: 13px; }
  .filters button .n { color: var(--dim); margin-left: 4px; }
  .filters button.active { background: #2563eb; color: #fff; border-color: #2563eb; }
  .filters button.active .n { color: #dbeafe; }
  .filters input { margin-left: auto; padding: 6px 12px; border-radius: 99px; border: 1px solid #34343d; background: var(--bg); color: var(--text); font-size: 13px; width: 240px; }
  .legend { color: var(--dim); font-size: 12px; margin-top: 6px; }
  main { max-width: 1240px; margin: 0 auto; padding: 18px 20px; display: flex; flex-direction: column; gap: 16px; }
  .card { display: grid; grid-template-columns: 360px minmax(0, 1fr); gap: 18px; background: var(--card); border: 1px solid var(--line); border-left: 4px solid var(--line); border-radius: 12px; padding: 14px; }
  .card.done { border-left-color: #16a34a; }
  .card.unverified { border-left-color: #ca8a04; }
  .thumb .ph, .thumb img, .thumb iframe, .thumb .wrap { width: 360px; height: 203px; border-radius: 8px; border: 0; display: block; background: #000; object-fit: cover; }
  .thumb .ph { display: flex; align-items: center; justify-content: center; color: var(--dim); background: #222; }
  .thumb .wrap { position: relative; cursor: pointer; }
  .thumb .wrap:hover img { filter: brightness(.7); }
  .thumb .play { position: absolute; inset: 0; margin: auto; width: 50px; height: 50px; display: flex; align-items: center; justify-content: center; border-radius: 99px; background: rgba(0,0,0,.6); color: #fff; font-size: 20px; pointer-events: none; }
  .thumb .links { margin-top: 8px; font-size: 13px; }
  .links a { color: var(--blue); margin-right: 14px; text-decoration: none; }
  .links a:hover { text-decoration: underline; }
  .main { min-width: 0; display: flex; flex-direction: column; gap: 12px; }
  .top { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
  .title { font-size: 17px; font-weight: 650; }
  .artist { color: var(--muted); }
  .badge { margin-left: auto; font-size: 12px; font-weight: 600; padding: 2px 9px; border-radius: 99px; background: #27272a; color: var(--muted); }
  .badge.done { background: #14532d; color: #bbf7d0; } .badge.unverified { background: #713f12; color: #fde68a; }
  .note { background: #1b2236; border-left: 3px solid var(--blue); padding: 8px 11px; border-radius: 6px; color: #dbe4f3; white-space: pre-wrap; }
  .note.hint { background: #1d1d23; border-left-color: #52525b; color: #c4c4cc; }
  .note .who { font-size: 11px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: var(--blue); display: block; margin-bottom: 2px; }
  .note.hint .who { color: var(--dim); }
  .decide { display: grid; grid-template-columns: auto auto 1fr; gap: 10px 14px; align-items: center; background: #111115; border: 1px solid var(--line); border-radius: 10px; padding: 12px; }
  .decide .lbl { color: var(--muted); font-weight: 600; }
  .decide .ctrl { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .decide .act { grid-column: 1 / -1; display: flex; gap: 10px; align-items: center; }
  .big-in { width: 84px; padding: 7px 9px; border-radius: 7px; border: 1px solid #3f3f46; background: var(--bg); color: var(--text); font: 600 16px ui-monospace, monospace; }
  .meta-in { width: 70px; padding: 6px 8px; border-radius: 6px; border: 1px solid #3f3f46; background: var(--bg); color: var(--text); font: 13px ui-monospace, monospace; }
  .changed { border-color: #ca8a04 !important; background: #2a230f !important; }
  .stored { border-color: #16a34a !important; background: #0f2418 !important; }
  .unverified-in { border-style: dashed !important; border-color: #ca8a04 !important; }
  .suggested { border-style: dashed !important; border-color: #52525b !important; color: #93c5fd !important; }
  button.sm { border: 0; border-radius: 7px; padding: 7px 12px; cursor: pointer; font-size: 13px; font-weight: 650; }
  button.primary { background: #22c55e; color: #052e14; padding: 8px 16px; font-size: 14px; }
  button.chip { border: 1px solid #3f3f46; background: #232329; color: #e4e4e7; border-radius: 99px; padding: 4px 10px; cursor: pointer; font: 13px ui-monospace, monospace; }
  button.chip:hover { border-color: var(--blue); color: #fff; }
  .ok { background: #22c55e; color: #052e14; }
  .ghost { background: #2a2a31; color: #d4d4d8; }
  .tag { font-size: 12px; color: var(--muted); white-space: nowrap; }
  .tag.saved { color: var(--green); }
  .tag.pending { color: var(--amber); font-weight: 600; }
  .tag.just { animation: just-saved 1.2s ease-out; }
  @keyframes just-saved { from { background: #166534; color: #fff; } to { background: transparent; } }
  .evidence { display: grid; grid-template-columns: 92px 1fr; gap: 7px 10px; align-items: center; }
  .evidence .k { color: var(--dim); font-size: 13px; }
  .evidence .v { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .conf { color: var(--dim); font-size: 12px; }
  .low { color: #f59e0b; }
  .rel { border-radius: 99px; padding: 1px 8px; font-size: 12px; font-weight: 600; }
  .rel.same { background: #14361f; color: var(--green); } .rel.bad { background: #3a2410; color: var(--amber); } .rel.diff { background: #3a1414; color: #f87171; }
  .lvl { font-size: 12px; padding: 1px 8px; border-radius: 99px; font-weight: 650; }
  .lvl.strong { background: #14532d; color: #86efac; } .lvl.good { background: #134e4a; color: #5eead4; }
  .lvl.check { background: #713f12; color: #fde68a; } .lvl.weak { background: #7f1d1d; color: #fca5a5; }
  .err { color: #f87171; }
  .tap { border: 1px dashed #3f3f46; border-radius: 8px; padding: 8px 12px; cursor: pointer; user-select: none; outline: none; display: flex; align-items: baseline; gap: 12px; }
  .tap:focus { border-color: var(--blue); border-style: solid; background: #16213a; }
  .tap .big { font: 700 18px ui-monospace, monospace; min-width: 130px; }
  .tap .hint { font-size: 12px; color: var(--dim); }
  .tap.flash { background: #1e3a8a; }
  details.more { border-top: 1px solid var(--line); padding-top: 8px; }
  details.more summary { cursor: pointer; color: var(--muted); font-size: 13px; }
  details.more .inner { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
  .field { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .field > label { font-size: 13px; color: var(--muted); width: 48px; }
  input.id { flex: 1; min-width: 200px; padding: 6px 9px; border-radius: 6px; border: 1px solid #3f3f46; background: var(--bg); color: var(--text); font: 13px ui-monospace, monospace; }
  .cand { font-size: 13px; color: var(--blue); }
  .empty { text-align: center; color: var(--dim); padding: 50px; font-size: 15px; }
  @media (max-width: 1000px) { .card { grid-template-columns: 1fr; } }
</style>
</head>
<body>
<header>
  <div class="head-row"><h1>Tempo &amp; time review</h1><span id="summary"></span></div>
  <div class="bar"><div id="progress"></div></div>
  <div class="filters"><span id="filters" style="display:contents"></span><input id="search" placeholder="Filter by artist or title" oninput="setSearch(this.value)" /></div>
  <div class="legend">Groups don't overlap. <b>done</b> = you saved tempo or time here, or it's in the DB from anyone but the detection push. Work top-down: listen → 3/4 or 6/8? → likely right.</div>
</header>
<main id="list"></main>
<script>
// Every song is in exactly one tempo group. "Done" = you settled it: tempo or
// time saved here, or set in the DB by anything but yt:push's detection.
// The todo groups don't overlap: listen → 3/4 or 6/8? → likely right.
const GROUPS = {
  "listen": (it) => todo(it) && hasDetection(it) && !sure(it),
  "3/4 or 6/8?": (it) => todo(it) && sure(it) && notFour(it),
  "likely right": (it) => todo(it) && sure(it) && !notFour(it),
  "no detection": (it) => todo(it) && !hasDetection(it),
  "done": (it) => isDone(it),
};
const OTHER = {
  "video todo": (it) => !it.youtubeSaved,
  "all": () => true,
};
const FILTERS = { ...GROUPS, ...OTHER };
const confirmed = (it, f) => {
  const cap = f[0].toUpperCase() + f.slice(1);
  return !!(it[f + "Saved"] || (it["db" + cap] && it["db" + cap] !== it["auto" + cap]));
};
const isDone = (it) => confirmed(it, "tempo") || confirmed(it, "timeSignature");
const todo = (it) => !isDone(it);
const isUnverified = (it) => !isDone(it) && !!it.autoTempo && it.autoTempo === it.dbTempo;
let state = { items: [] };
let filter = "listen";
let search = "";
const taps = {}; // songId -> tap timestamps (ms) of the current run

// Mirror of src/lib/youtube.ts parseYoutubeId (kept tiny by hand).
function parseId(input) {
  if (!input) return null;
  const t = String(input).trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(t)) return t;
  try {
    const u = new URL(t);
    const h = u.hostname.replace(/^www\\./, "");
    if (h === "youtu.be") { const id = u.pathname.slice(1).split("/")[0]; return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null; }
    if (h.endsWith("youtube.com")) {
      const v = u.searchParams.get("v");
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const m = u.pathname.match(/^\\/(?:embed|shorts|live|v)\\/([A-Za-z0-9_-]{11})/);
      if (m) return m[1];
    }
  } catch { /* not a URL */ }
  return null;
}

// The rule-based opinion (audio-info.ts tempoOpinion) matched the reviewer ~9 in 10 times at these levels.
function sure(it) { const o = it.audio && it.audio.opinion; return !!o && (o.level === "strong" || o.level === "good"); }
function hasDetection(it) { return !!(it.audio && it.audio.detected && it.audio.detected.bpm); }
// Detected 1, 2, 3 or 6 beats per bar: the meter is in doubt (6/8 often shows as 2 or 6, waltzes as 3).
function notFour(it) { const ts = it.audio && it.audio.detected && it.audio.detected.timeSignature; return !ts || ts !== "4/4"; }

async function load() {
  state = await (await fetch("/api/data")).json();
  // Start on the first todo group that has songs.
  filter = ["listen", "3/4 or 6/8?", "likely right", "no detection"].find((g) => state.items.some(GROUPS[g])) || "done";
  renderAll();
}

async function post(body) {
  const res = await fetch("/api/item", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) { alert(data.error || "Save failed"); return; }
  const i = state.items.findIndex((x) => x.songId === body.songId);
  if (i >= 0) state.items[i] = { ...data.item, audio: state.items[i].audio };
  // The saved/reverted field now shows the stored value; other drafts stay.
  if (drafts[body.songId]) delete drafts[body.songId][body.field];
  renderHeader();
  renderBody(state.items[i]);
  // Flash the saved field's tag so a re-save is visibly confirmed.
  const tag = document.getElementById("tag-" + body.field + "-" + body.songId);
  if (tag && body.saved) tag.outerHTML = statusTag(state.items[i], body.field, true);
}

// Unsaved edits per song and field, so re-rendering a card after one Save
// doesn't wipe what was typed or picked in its other fields.
const drafts = {};
function setDraft(songId, field, value) {
  (drafts[songId] || (drafts[songId] = {}))[field] = value;
  refreshField(songId, field);
}
// "✓ saved 64" / "● not saved (saved: 64)" / "DB: ∅": what the file holds vs the input.
// Tempo/time already in the DB: confirmed (pushed after review, or set in the app),
// or a detection yt:push wrote unreviewed.
function dbState(it, field) {
  if (field !== "tempo" && field !== "timeSignature") return null;
  const cap = field[0].toUpperCase() + field.slice(1);
  const db = it["db" + cap];
  if (it[field + "Saved"] || !db) return null;
  return db === it["auto" + cap] ? "unverified" : "confirmed";
}
function statusTag(it, field, just) {
  const dbKey = "db" + field[0].toUpperCase() + field.slice(1);
  const saved = it[field + "Saved"];
  const stored = saved ? it[field] : it[dbKey];
  const draft = draftOf(it.songId, field);
  const id = "tag-" + field + "-" + it.songId;
  if (draft !== undefined && String(draft).trim() !== String(stored ?? "")) {
    return '<span class="tag pending" id="' + id + '">● not saved' + (saved ? " (saved: " + esc(String(stored ?? "∅")) + ")" : "") + "</span>";
  }
  if (saved) return '<span class="tag saved' + (just ? " just" : "") + '" id="' + id + '">✓ saved ' + esc(String(stored ?? "∅")) + "</span>";
  const state = dbState(it, field);
  if (state === "confirmed")
    return '<span class="tag saved" id="' + id + '" title="In the DB: pushed after review, or set in the app">✓ in DB ' + esc(String(it[dbKey])) + "</span>";
  if (state === "unverified")
    return '<span class="tag pending" id="' + id + '" title="yt:push wrote the detected value; save it here to confirm">DB: ' + esc(String(it[dbKey])) + " · detected, unverified</span>";
  return '<span class="tag" id="' + id + '">DB: ' + esc(String(it[dbKey] ?? "∅")) + "</span>";
}
// Re-styles an input and its tag after an edit, without re-rendering the card.
function refreshField(songId, field) {
  const it = state.items.find((x) => x.songId === songId);
  const el = document.getElementById(field + "-" + songId);
  const tag = document.getElementById("tag-" + field + "-" + songId);
  if (!it || !el) return;
  if (tag) tag.outerHTML = statusTag(it, field);
  const pending = document.getElementById("tag-" + field + "-" + songId)?.classList.contains("pending");
  el.classList.toggle("changed", !!pending);
  el.classList.toggle("stored", !pending && (!!it[field + "Saved"] || dbState(it, field) === "confirmed"));
  el.classList.toggle("unverified-in", !pending && dbState(it, field) === "unverified");
  el.classList.remove("suggested");
}
function draftOf(songId, field) {
  const d = drafts[songId];
  return d && field in d ? d[field] : undefined;
}

// The opinion (else the raw detection) prefills empty, unsaved fields so a correct reading is one Save.
function suggestion(it, field) {
  const o = it.audio && it.audio.opinion;
  if (o) return field === "tempo" ? String(o.tempo) : field === "timeSignature" ? o.timeSignature : null;
  const d = it.audio && it.audio.detected;
  if (!d) return null;
  if (field === "tempo" && d.bpm) return String(Math.round(d.bpm));
  if (field === "timeSignature" && d.timeSignature) return d.timeSignature;
  return null;
}

function saveField(songId, field) {
  const el = document.getElementById(field + "-" + songId);
  const raw = el.value.trim();
  if (field === "youtube" && raw && !parseId(raw)) {
    alert("That doesn't look like a valid YouTube link or video id.");
    return;
  }
  if (field === "tempo" && raw && !(Number(raw) >= 20 && Number(raw) <= 400)) {
    alert("Tempo must be a number of beats per minute between 20 and 400.");
    return;
  }
  if (field === "timeSignature" && raw && !/^\\d{1,2}\\s*\\/\\s*\\d{1,2}$/.test(raw)) {
    alert("Time signature must look like 4/4, 3/4 or 6/8.");
    return;
  }
  return post({ songId, field, saved: true, value: raw === "" ? null : raw });
}
// Saves tempo and time signature as they stand in their fields.
async function saveBoth(songId) {
  await saveField(songId, "tempo");
  await saveField(songId, "timeSignature");
}
function clearField(songId, field) { post({ songId, field, saved: false }); }
function fill(songId, field, value) {
  document.getElementById(field + "-" + songId).value = value;
  setDraft(songId, field, String(value));
}
function scaleTempo(songId, factor) {
  const el = document.getElementById("tempo-" + songId);
  const n = Number(el.value);
  if (n) fill(songId, "tempo", Math.round(n * factor));
}

function visibleItems() {
  const q = search.trim().toLowerCase();
  return state.items.filter((it) => FILTERS[filter](it) &&
    (!q || (it.artist + " " + it.title).toLowerCase().includes(q)));
}

function renderHeader() {
  const total = state.items.filter((it) => isDone(it) || hasDetection(it) || it.youtubeId || it.dbYoutubeId).length;
  const done = state.items.filter(isDone).length;
  const unverified = state.items.filter(isUnverified).length;
  document.getElementById("progress").style.width = (total ? (done / total) * 100 : 0) + "%";
  document.getElementById("summary").textContent =
    \`\${done} done · \${state.items.length - done} to review (\${unverified} of them already in the DB as unverified detections)\`;
  const btn = (f) => \`<button class="\${f === filter ? "active" : ""}" onclick="setFilter('\${f}')">\${f}<span class="n">\${state.items.filter(FILTERS[f]).length}</span></button>\`;
  document.getElementById("filters").innerHTML =
    Object.keys(GROUPS).map(btn).join("") + '<span class="sep"></span>' + Object.keys(OTHER).map(btn).join("");
}

function renderAll() {
  renderHeader();
  const items = visibleItems();
  const list = document.getElementById("list");
  if (!items.length) { list.innerHTML = '<div class="empty">Nothing here 🎉</div>'; return; }
  list.innerHTML = items.map((it) => {
    const vid = ytView(it);
    const q = encodeURIComponent(it.artist + " " + it.title);
    const thumb = vid
      ? \`<div class="wrap" onclick="play(this,'\${vid}')" title="Click to play here"><img loading="lazy" src="https://i.ytimg.com/vi/\${vid}/hqdefault.jpg" /><span class="play">▶</span></div>\`
      : '<div class="ph">no video</div>';
    const links = \`<div class="links">\${vid ? \`<a href="https://www.youtube.com/watch?v=\${vid}" target="_blank" rel="noopener">Open on YouTube ↗</a>\` : ''}<a href="https://www.youtube.com/results?search_query=\${q}" target="_blank" rel="noopener">Search ↗</a></div>\`;
    return \`<div class="card" id="card-\${it.songId}"><div class="thumb">\${thumb}\${links}</div><div class="main" id="body-\${it.songId}"></div></div>\`;
  }).join("");
  items.forEach(renderBody);
}

function ytView(it) {
  return it.youtubeSaved ? (it.youtubeId || "") : (it.candidate && it.candidate.id) || it.dbYoutubeId || "";
}
function ytTag(it) {
  if (it.youtubeSaved) return it.youtubeId ? '<span class="tag saved">✓ saved</span>' : '<span class="tag saved">✓ no video</span>';
  if (it.dbYoutubeId) return '<span class="tag">in DB</span>';
  return '<span class="tag">unsaved</span>';
}

// One input with its status tag. \`big\` = the tempo/time decision inputs.
function metaInput(it, field, opts = {}) {
  const dbKey = "db" + field[0].toUpperCase() + field.slice(1);
  const saved = it[field + "Saved"];
  const draft = draftOf(it.songId, field);
  const stored = saved ? it[field] : it[dbKey];
  const suggested = draft === undefined && !saved && (stored ?? "") === "" ? suggestion(it, field) : null;
  const view = draft ?? suggested ?? stored ?? "";
  const pending = draft !== undefined && String(draft).trim() !== String(stored ?? "");
  const st = dbState(it, field);
  const cls = pending ? "changed" : saved || st === "confirmed" ? "stored" : st === "unverified" ? "unverified-in" : suggested ? "suggested" : "";
  return \`<input class="\${opts.big ? "big-in" : "meta-in"} \${cls}" id="\${field}-\${it.songId}" value="\${esc(String(view))}" placeholder="\${opts.placeholder || '—'}" \${opts.type ? 'type="' + opts.type + '"' : ''}
      \${suggested ? 'title="Prefilled from the opinion: not saved yet"' : ''}
      oninput="setDraft('\${it.songId}','\${field}',this.value)"
      onkeydown="if(event.key==='Enter')saveField('\${it.songId}','\${field}')" />\`;
}
function revertBtn(it, field) {
  return it[field + "Saved"] ? \`<button class="sm ghost" onclick="clearField('\${it.songId}','\${field}')" title="Forget the save here (back to the DB value)">↺</button>\` : '';
}
function metaField(it, field, label, opts = {}) {
  return \`<div class="field"><label>\${label}</label>\${metaInput(it, field, opts)}
    <button class="sm ok" onclick="saveField('\${it.songId}','\${field}')">Save</button>\${revertBtn(it, field)}\${statusTag(it, field)}</div>\`;
}

const pct = (x) => x === undefined || x === null ? "" : \`<span class="conf \${x < 0.6 ? 'low' : ''}">\${Math.round(x * 100)}%</span>\`;

// The tempo/time decision: the two inputs, quick edits and one Save.
function decideBox(it) {
  const id = it.songId;
  return \`<div class="decide">
    <span class="lbl">Tempo</span>\${metaInput(it, "tempo", { big: true, placeholder: "BPM" })}
    <span class="ctrl"><button class="chip" onclick="scaleTempo('\${id}',1/3)" title="Divide by 3 (eighths → dotted quarters)">÷3</button><button class="chip" onclick="scaleTempo('\${id}',0.5)">½</button><button class="chip" onclick="scaleTempo('\${id}',2)">2×</button>\${revertBtn(it, "tempo")}\${statusTag(it, "tempo")}</span>
    <span class="lbl">Time</span>\${metaInput(it, "timeSignature", { big: true, placeholder: "4/4" })}
    <span class="ctrl">\${["2/4", "3/4", "4/4", "6/8", "12/8", "2/2"].map((ts) => \`<button class="chip" onclick="fill('\${id}','timeSignature','\${ts}')">\${ts}</button>\`).join("")}\${revertBtn(it, "timeSignature")}\${statusTag(it, "timeSignature")}</span>
    <div class="act"><button class="sm primary" onclick="saveBoth('\${id}')" title="Save tempo and time as they are in the fields">Save tempo + time</button><span class="conf">Enter in a field saves just that field. In 6/8 and 12/8 the tempo counts dotted quarters.</span></div>
  </div>\`;
}

// What the tempo/time could be: opinion, detection, songbpm, meter readings.
function evidence(it) {
  const a = it.audio;
  if (!a) return '<div class="conf">Not analyzed: no detection for this song. Tap it, or add a video.</div>';
  const id = it.songId;
  const rows = [];
  const o = a.opinion;
  if (o) rows.push(["Opinion", \`<button class="chip" onclick="fill('\${id}','tempo',\${o.tempo});fill('\${id}','timeSignature','\${o.timeSignature}')" title="Fill both">\${o.tempo} · \${o.timeSignature}</button><span class="lvl \${o.level}">\${o.level}</span><span class="conf">\${esc(o.reason)}</span>\`]);
  if (a.error) rows.push(["Detected", \`<span class="err">\${esc(a.error)}</span>\`]);
  const d = a.detected;
  if (d && d.bpm) {
    const bpm = Math.round(d.bpm * 10) / 10;
    rows.push(["Detected", \`<button class="chip" onclick="fill('\${id}','tempo',\${Math.round(bpm)})">\${bpm} BPM</button>\${pct(d.bpmConfidence)}
      \${d.timeSignature ? \`<span class="conf">in</span><button class="chip" onclick="fill('\${id}','timeSignature','\${d.timeSignature}')">\${d.timeSignature}</button>\${pct(d.meterConfidence)}\` : ''}
      <span class="conf">· also</span><button class="chip" onclick="fill('\${id}','tempo',\${Math.round(bpm / 2)})">½ \${Math.round(bpm / 2)}</button><button class="chip" onclick="fill('\${id}','tempo',\${Math.round(bpm * 2)})">2× \${Math.round(bpm * 2)}</button>\`]);
    if (d.timeSignature !== "4/4") {
      const p = Math.round(d.bpm);
      const pick = (t, ts) => \`<button class="chip" onclick="fill('\${id}','tempo',\${t});fill('\${id}','timeSignature','\${ts}')" title="Fill tempo and time">\${ts} at \${t}</button>\`;
      const triple = d.timeSignature === "3/4" || d.timeSignature === "6/4";
      rows.push(["Meter?", triple
        ? \`\${pick(p, "3/4")}\${pick(Math.round(p / 3), "6/8")}<span class="conf">a waltz in quarters, or 6/8 in dotted quarters</span>\`
        : \`\${pick(p, "6/8")}\${pick(p, "2/4")}\${pick(p, "4/4")}<span class="conf">beats split in 3 (6/8), in 2 (2/4), or a missed bar line (4/4)</span>\`]);
    }
  }
  const r = a.reference;
  if (r) {
    rows.push(["songbpm", r.matches.length
      ? r.matches.map((m) => \`<button class="chip" onclick="fill('\${id}','tempo',\${m.bpm})" title="\${esc(m.title + ' · ' + (m.duration || ''))}">\${m.bpm}\${m.key ? ' · ' + esc(m.key) : ''}</button>\`).join("")
        + (r.relation ? \`<span class="rel \${r.relation === "same" ? "same" : r.relation === "different" ? "diff" : "bad"}">\${r.relation === "same" ? "agrees" : r.relation}</span>\` : '')
        + \`<a class="links" href="https://songbpm.com\${r.matches[0].url}" target="_blank" rel="noopener" style="color:var(--blue)">↗</a>\`
      : '<span class="conf">no match</span>']);
  }
  return \`<div class="evidence">\${rows.map(([k, v]) => \`<span class="k">\${k}</span><span class="v">\${v}</span>\`).join("")}</div>\`;
}

function noteBox(it) {
  const a = it.audio;
  if (a && a.note) return \`<div class="note"><span class="who">Claude's review</span>\${esc(a.note)}</div>\`;
  if (a && a.hint) return \`<div class="note hint"><span class="who">Automatic hint</span>\${esc(a.hint)}</div>\`;
  return '';
}

function tapBox(it) {
  return \`<div class="tap" tabindex="0" id="tap-\${it.songId}" onkeydown="tap(event,'\${it.songId}')" onmousedown="this.focus();event.preventDefault()">
    <span class="big" id="tapv-\${it.songId}">\${tapText(it.songId)}</span>
    <span class="hint">Click, then tap any key to the beat · Enter puts it in Tempo · Esc resets</span>
  </div>\`;
}
function tapBpm(t) { return t && t.length >= 2 ? 60000 * (t.length - 1) / (t[t.length - 1] - t[0]) : null; }
function tapText(id) {
  const t = taps[id] || [];
  const bpm = tapBpm(t);
  return bpm ? \`\${bpm.toFixed(1)} <span class="conf">BPM · \${t.length} taps</span>\` : (t.length ? "keep tapping…" : "tap tempo");
}
function tap(e, id) {
  if (e.key === "Tab" || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault();
  if (e.repeat) return;
  const box = document.getElementById("tap-" + id);
  if (e.key === "Escape") { taps[id] = []; }
  else if (e.key === "Enter") {
    const bpm = tapBpm(taps[id]);
    if (bpm) fill(id, "tempo", Math.round(bpm));
    return;
  } else {
    const now = performance.now();
    const t = taps[id] || (taps[id] = []);
    if (t.length && now - t[t.length - 1] > 2000) t.length = 0; // a pause starts a new run
    t.push(now);
    box.classList.add("flash");
    setTimeout(() => box.classList.remove("flash"), 80);
  }
  document.getElementById("tapv-" + id).innerHTML = tapText(id);
}

function statusBadge(it) {
  if (isDone(it)) return '<span class="badge done">done</span>';
  if (isUnverified(it)) return '<span class="badge unverified">in DB · unverified</span>';
  return '<span class="badge">to review</span>';
}

function renderBody(it) {
  const el = document.getElementById("body-" + it.songId);
  if (!el) return;
  const id = it.songId;
  const vid = ytView(it);
  const card = document.getElementById("card-" + id);
  card.classList.toggle("done", isDone(it));
  card.classList.toggle("unverified", isUnverified(it));
  const cand = it.candidate
    ? \`<div class="cand">Auto-search: \${esc(it.candidate.title)} — \${esc(it.candidate.channelTitle)}</div>\`
    : (it.searched ? '<div class="cand">Auto-search found nothing.</div>' : '');
  const d = it.audio && it.audio.detected;
  const keyInfo = d && d.key ? \`<div class="conf">Recording sounds in \${esc(d.key)} \${pct(d.keyConfidence)} · chart \${esc(it.dbKey || '?')}\${it.dbCapo ? ' capo ' + it.dbCapo : ''}: \${esc(d.keyCheck || '')}</div>\` : '';
  el.innerHTML = \`
    <div class="top"><span class="title">\${esc(it.title)}</span><span class="artist">\${esc(it.artist)}</span>\${statusBadge(it)}</div>
    \${noteBox(it)}
    \${decideBox(it)}
    \${evidence(it)}
    \${tapBox(it)}
    <details class="more"\${filter === "video todo" ? " open" : ""}><summary>Video · key · capo</summary><div class="inner">
      \${cand}
      <div class="field"><label>Video</label>
        <input class="id" id="youtube-\${id}" value="\${esc(draftOf(id, "youtube") ?? vid)}" placeholder="YouTube link or id (empty = no video)" oninput="setDraft('\${id}','youtube',this.value)" />
        <button class="sm ok" onclick="saveField('\${id}','youtube')">Save</button>\${revertBtn(it, "youtube")}\${ytTag(it)}</div>
      \${metaField(it, "key", "Key")}
      \${metaField(it, "capo", "Capo", { type: "number" })}
      \${keyInfo}
    </div></details>\`;
}

function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function setFilter(f) { filter = f; renderAll(); }
let searchTimer;
function setSearch(v) { search = v; clearTimeout(searchTimer); searchTimer = setTimeout(renderAll, 150); }
function play(el, id) {
  const f = document.createElement("iframe");
  f.src = "https://www.youtube.com/embed/" + id + "?autoplay=1";
  f.allow = "autoplay; encrypted-media";
  f.allowFullscreen = true;
  el.replaceWith(f);
}

load();
</script>
</body>
</html>`;

function sendJSON(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

const FIELDS: readonly BackfillField[] = ["youtube", "key", "capo", "tempo", "timeSignature"];

const server = http.createServer((req, res) => {
  if (req.method === "GET" && (req.url === "/" || req.url === "/index.html")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(PAGE);
    return;
  }

  if (req.method === "GET" && req.url === "/api/data") {
    const data = loadData();
    if (!data) return sendJSON(res, 404, { error: "youtube-links.json not found — run `pnpm run yt:fetch` first." });
    const audio = loadAudioContext();
    const items = data.items.map((item) => ({
      ...item,
      audio: audioInfo(item.songId, item.youtubeId ?? item.dbYoutubeId, audio),
    }));
    return sendJSON(res, 200, { ...data, items });
  }

  if (req.method === "POST" && req.url === "/api/item") {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      try {
        const { songId, field, saved, value } = JSON.parse(raw) as {
          songId: string;
          field: BackfillField;
          saved: boolean;
          value?: string | null;
        };
        if (!FIELDS.includes(field)) return sendJSON(res, 400, { error: `unknown field ${field}` });
        const data = loadData();
        if (!data) return sendJSON(res, 404, { error: "data file missing" });
        const item = data.items.find((i) => i.songId === songId);
        if (!item) return sendJSON(res, 404, { error: "song not found" });
        const text = value && value.trim() ? value.trim() : null;

        // A saved field takes the given value (normalized); clearing reverts it
        // to the DB baseline so the next fetch keeps it in sync.
        if (field === "youtube") {
          item.youtubeSaved = saved;
          item.youtubeId = saved ? (value ? parseYoutubeId(value) ?? value : null) : item.dbYoutubeId;
        } else if (field === "key") {
          item.keySaved = saved;
          item.key = saved ? text : item.dbKey;
        } else if (field === "capo") {
          item.capoSaved = saved;
          if (!saved) item.capo = item.dbCapo;
          else {
            const n = text === null ? null : Number(text);
            item.capo = n === null || Number.isNaN(n) ? null : n;
          }
        } else if (field === "tempo") {
          item.tempoSaved = saved;
          item.tempo = saved ? (text === null ? null : String(Math.round(Number(text)))) : item.dbTempo;
        } else if (field === "timeSignature") {
          item.timeSignatureSaved = saved;
          item.timeSignature = saved ? (text ? text.replace(/\s+/g, "") : null) : item.dbTimeSignature;
        }
        saveData(data);
        return sendJSON(res, 200, { item });
      } catch (e) {
        return sendJSON(res, 400, { error: String(e) });
      }
    });
    return;
  }

  res.writeHead(404);
  res.end("Not found");
});

if (!loadData()) {
  console.error("No youtube-links.json found. Run `pnpm run yt:fetch` first.");
  process.exit(1);
}

server.listen(PORT, "127.0.0.1", () => {
  console.log(`\n🎬 Song metadata review running at http://localhost:${PORT}`);
  console.log("   Video / Key / Capo / Tempo / Time each save independently to youtube-links.json.");
  console.log("   When you're done, run `pnpm run yt:push` to write to the remote DB.\n");
});
