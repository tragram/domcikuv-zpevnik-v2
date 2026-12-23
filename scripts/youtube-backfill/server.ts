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
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, sans-serif; background: #0f0f12; color: #eee; }
  header { position: sticky; top: 0; background: #18181d; border-bottom: 1px solid #2a2a31; padding: 12px 16px; z-index: 10; }
  h1 { font-size: 16px; margin: 0 0 8px; }
  .bar { height: 6px; background: #2a2a31; border-radius: 99px; overflow: hidden; margin-bottom: 10px; }
  .bar > div { height: 100%; background: #22c55e; transition: width .2s; }
  .filters { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .filters button { background: #23232b; color: #ccc; border: 1px solid #33333d; border-radius: 99px; padding: 5px 12px; cursor: pointer; font-size: 13px; }
  .filters button.active { background: #3b82f6; color: #fff; border-color: #3b82f6; }
  .filters input { margin-left: auto; padding: 5px 10px; border-radius: 99px; border: 1px solid #33333d; background: #0f0f12; color: #eee; font-size: 13px; width: 220px; }
  main { max-width: 1180px; margin: 0 auto; padding: 16px; display: flex; flex-direction: column; gap: 14px; }
  .card { display: flex; gap: 14px; background: #18181d; border: 1px solid #2a2a31; border-radius: 12px; padding: 12px; }
  .card.done { border-color: #225c39; }
  .thumb { width: 400px; flex-shrink: 0; }
  .thumb .ph, .thumb img, .thumb iframe, .thumb .wrap { width: 400px; height: 225px; border-radius: 8px; border: 0; display: block; background: #000; object-fit: cover; }
  .thumb .ph { display: flex; align-items: center; justify-content: center; color: #666; font-size: 12px; background: #222; cursor: default; }
  .thumb .wrap { position: relative; cursor: pointer; }
  .thumb .wrap img { transition: filter .15s; }
  .thumb .wrap:hover img { filter: brightness(.7); }
  .thumb .play { position: absolute; inset: 0; margin: auto; width: 46px; height: 46px; display: flex; align-items: center; justify-content: center; border-radius: 99px; background: rgba(0,0,0,.55); color: #fff; font-size: 18px; pointer-events: none; }
  .body { flex: 1; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); gap: 4px 18px; }
  .body > .col { min-width: 0; }
  .title { font-weight: 600; }
  .artist { color: #999; font-size: 13px; margin-bottom: 6px; }
  .cand { font-size: 12px; color: #8ab4f8; margin-bottom: 6px; word-break: break-word; }
  .links { font-size: 12px; margin-bottom: 8px; }
  .links a { color: #8ab4f8; margin-right: 12px; }
  .field { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; flex-wrap: wrap; }
  .field > label { font-size: 12px; color: #999; width: 40px; }
  input.id { flex: 1; min-width: 0; padding: 6px 8px; border-radius: 6px; border: 1px solid #33333d; background: #0f0f12; color: #eee; font-family: monospace; font-size: 12px; }
  .meta-in { width: 64px; padding: 6px 7px; border-radius: 6px; border: 1px solid #33333d; background: #0f0f12; color: #eee; font-family: monospace; font-size: 12px; }
  .meta-in.changed { border-color: #b8860b; background: #2a230f; }
  .meta-in.stored { border-color: #166534; background: #0f2418; }
  .meta-in.suggested { border-style: dashed; border-color: #4b5563; color: #93c5fd; }
  button.sm { border: 0; border-radius: 6px; padding: 6px 10px; cursor: pointer; font-size: 12px; font-weight: 600; }
  button.chip { border: 1px solid #33333d; background: #23232b; color: #ccc; border-radius: 99px; padding: 3px 8px; cursor: pointer; font-size: 11px; font-family: monospace; }
  button.chip:hover { border-color: #3b82f6; color: #fff; }
  .ok { background: #22c55e; color: #06210f; }
  .ghost { background: #2a2a31; color: #ccc; }
  .tag { font-size: 11px; color: #999; white-space: nowrap; }
  .tag.saved { color: #4ade80; }
  .tag.pending { color: #fbbf24; font-weight: 600; }
  .tag.just { animation: just-saved 1.2s ease-out; }
  @keyframes just-saved { from { background: #166534; color: #fff; } to { background: transparent; } }
  .audio { font-size: 12px; background: #131317; border: 1px solid #26262d; border-radius: 8px; padding: 8px 10px; margin-bottom: 8px; }
  .audio .row { display: flex; gap: 6px; align-items: baseline; margin-bottom: 4px; flex-wrap: wrap; }
  .audio .lbl { color: #888; width: 62px; flex-shrink: 0; }
  .audio .val { font-family: monospace; }
  .conf { color: #777; font-size: 11px; }
  .low { color: #f59e0b; }
  .rel { border-radius: 99px; padding: 1px 7px; font-size: 11px; font-weight: 600; }
  .rel.same { background: #14361f; color: #4ade80; }
  .rel.bad { background: #3a2410; color: #fbbf24; }
  .rel.diff { background: #3a1414; color: #f87171; }
  .note { background: #1d2333; border-left: 3px solid #3b82f6; padding: 6px 8px; border-radius: 4px; margin-top: 6px; color: #cbd5e1; white-space: pre-wrap; }
  .lvl { font-size: 11px; padding: 1px 6px; border-radius: 9px; font-weight: 600; }
  .lvl.strong { background: #14532d; color: #86efac; } .lvl.good { background: #134e4a; color: #5eead4; }
  .lvl.check { background: #713f12; color: #fde68a; } .lvl.weak { background: #7f1d1d; color: #fca5a5; }
  .note.hint { background: #1a1a20; border-left-color: #6b7280; color: #a1a1aa; }
  .err { color: #f87171; }
  .tap { border: 1px dashed #3a3a44; border-radius: 8px; padding: 8px; text-align: center; cursor: pointer; user-select: none; margin-bottom: 8px; outline: none; }
  .tap:focus { border-color: #3b82f6; border-style: solid; background: #16213a; }
  .tap .big { font-size: 20px; font-weight: 700; font-family: monospace; }
  .tap .hint { font-size: 11px; color: #888; }
  .tap.flash { background: #1e3a8a; }
  .empty { text-align: center; color: #777; padding: 40px; }
  @media (max-width: 1100px) { .card { flex-direction: column; } .body { grid-template-columns: 1fr; } }
</style>
</head>
<body>
<header>
  <h1>Song metadata review — video · key · capo · tempo · time</h1>
  <div class="bar"><div id="progress"></div></div>
  <div class="filters"><span id="filters" style="display:contents"></span><input id="search" placeholder="Filter by artist or title" oninput="setSearch(this.value)" /></div>
</header>
<main id="list"></main>
<script>
// Filters: the first group is about tempo/time (needs audio analysis), the rest about the video.
const FILTERS = {
  "tempo flagged": (it) => it.audio && it.audio.detected && !tempoDone(it) && flagged(it),
  "tempo todo": (it) => it.audio && it.audio.detected && !tempoDone(it),
  "todo: 3/4 or 6/8?": (it) => FILTERS["tempo todo"](it) && notFour(it),
  "todo: likely right": (it) => FILTERS["tempo todo"](it) && sure(it),
  "todo: listen": (it) => FILTERS["tempo todo"](it) && !sure(it),
  "tempo done": (it) => tempoDone(it),
  "video todo": (it) => !it.youtubeSaved,
  "video done": (it) => it.youtubeSaved,
  "all": () => true,
};
// Done = saved here, or in the DB (pushed, or set in the app), unless the DB
// value is a detection yt:push wrote unreviewed.
const tempoDone = (it) => !!(it.tempoSaved || (it.dbTempo && it.dbTempo !== it.autoTempo));
let state = { items: [] };
let filter = "tempo flagged";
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

// A song is flagged when it has a review note or a rule-based hint (see audio-info.ts).
function flagged(it) { return !!(it.audio.note || it.audio.hint); }
// The rule-based opinion (audio-info.ts tempoOpinion) matched the reviewer ~9 in 10 times at these levels.
// Detected 1, 2, 3 or 6 beats per bar: the meter is in doubt (6/8 often shows as 2 or 6, waltzes as 3).
function notFour(it) { const ts = it.audio && it.audio.detected && it.audio.detected.timeSignature; return !ts || ts !== "4/4"; }
function sure(it) { const o = it.audio && it.audio.opinion; return !!o && (o.level === "strong" || o.level === "good"); }

async function load() {
  state = await (await fetch("/api/data")).json();
  if (!state.items.some((it) => it.audio)) filter = "video todo";
  else if (state.items.some(FILTERS["todo: 3/4 or 6/8?"])) filter = "todo: 3/4 or 6/8?";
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
  const auto = it["auto" + field[0].toUpperCase() + field.slice(1)];
  if (auto && auto === it[dbKey])
    return '<span class="tag pending" id="' + id + '" title="yt:push wrote the detected value; save it here to confirm">DB: ' + esc(String(auto)) + " · detected, unverified</span>";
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
  el.classList.toggle("stored", !pending && !!it[field + "Saved"]);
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
  const analyzed = state.items.filter((it) => it.audio && it.audio.detected);
  const done = analyzed.filter(tempoDone).length;
  document.getElementById("progress").style.width = (analyzed.length ? (done / analyzed.length) * 100 : 0) + "%";
  document.getElementById("filters").innerHTML = Object.keys(FILTERS).map((f) =>
    \`<button class="\${f === filter ? "active" : ""}" onclick="setFilter('\${f}')">\${f} (\${state.items.filter(FILTERS[f]).length})</button>\`
  ).join("");
}

function renderAll() {
  renderHeader();
  const items = visibleItems();
  const list = document.getElementById("list");
  if (!items.length) { list.innerHTML = '<div class="empty">Nothing here 🎉</div>'; return; }
  list.innerHTML = items.map((it) => {
    const vid = ytView(it);
    const thumb = vid
      ? \`<div class="wrap" onclick="play(this,'\${vid}')" title="Click to play here"><img loading="lazy" src="https://i.ytimg.com/vi/\${vid}/hqdefault.jpg" /><span class="play">▶</span></div>\`
      : '<div class="ph">no video</div>';
    return \`<div class="card" id="card-\${it.songId}"><div class="thumb">\${thumb}</div><div class="body" id="body-\${it.songId}"></div></div>\`;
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

function metaField(it, field, label, opts = {}) {
  const savedKey = field + "Saved";
  const dbKey = "db" + field[0].toUpperCase() + field.slice(1);
  const saved = it[savedKey];
  const draft = draftOf(it.songId, field);
  const stored = saved ? it[field] : it[dbKey];
  const suggested = draft === undefined && !saved && (stored ?? "") === "" ? suggestion(it, field) : null;
  const view = draft ?? suggested ?? stored ?? "";
  const pending = draft !== undefined && String(draft).trim() !== String(stored ?? "");
  const cls = pending ? "changed" : saved ? "stored" : suggested ? "suggested" : "";
  return \`<div class="field">
    <label>\${label}</label>
    <input class="meta-in \${cls}" id="\${field}-\${it.songId}" value="\${esc(String(view))}" placeholder="\${opts.placeholder || '—'}" \${opts.type ? 'type="' + opts.type + '"' : ''}
      \${suggested ? 'title="Prefilled from the opinion: not saved yet"' : ''}
      oninput="setDraft('\${it.songId}','\${field}',this.value)"
      onkeydown="if(event.key==='Enter')saveField('\${it.songId}','\${field}')" />
    \${opts.extra || ''}
    <button class="sm ok" onclick="saveField('\${it.songId}','\${field}')">Save</button>
    \${saved ? \`<button class="sm ghost" onclick="clearField('\${it.songId}','\${field}')" title="Revert to DB">↺</button>\` : ''}
    \${statusTag(it, field)}
  </div>\`;
}

const pct = (x) => x === undefined || x === null ? "" : \`<span class="conf \${x < 0.6 ? 'low' : ''}">\${Math.round(x * 100)}%</span>\`;

function audioPanel(it) {
  const a = it.audio;
  if (!a) return '<div class="audio"><span class="conf">Not analyzed (no audio-analysis results for this song).</span></div>';
  const id = it.songId;
  let html = '<div class="audio">';
  if (a.error) html += \`<div class="row"><span class="lbl">Detected</span><span class="err">\${esc(a.error)}</span></div>\`;
  const d = a.detected;
  if (d) {
    const bpm = d.bpm ? Math.round(d.bpm * 10) / 10 : null;
    html += \`<div class="row"><span class="lbl">Detected</span>
      \${bpm ? \`<button class="chip" onclick="fill('\${id}','tempo',\${Math.round(bpm)})" title="Use">\${bpm} BPM</button> \${pct(d.bpmConfidence)}
        <button class="chip" onclick="fill('\${id}','tempo',\${Math.round(bpm / 2)})" title="Use half">½ \${Math.round(bpm / 2)}</button>
        <button class="chip" onclick="fill('\${id}','tempo',\${Math.round(bpm * 2)})" title="Use double">2× \${Math.round(bpm * 2)}</button>\` : '<span class="conf">no tempo</span>'}
      \${d.timeSignature ? \`· <button class="chip" onclick="fill('\${id}','timeSignature','\${d.timeSignature}')" title="Use">\${d.timeSignature}</button> \${pct(d.meterConfidence)}\` : ''}
    </div>\`;
    if (d.key) html += \`<div class="row"><span class="lbl">Key</span><span class="val">\${esc(d.key)}</span> \${pct(d.keyConfidence)} <span class="conf">· chart \${esc(it.dbKey || '?')}\${it.dbCapo ? ' capo ' + it.dbCapo : ''}: \${esc(d.keyCheck || '')}</span></div>\`;
  }
  const r = a.reference;
  if (r) {
    if (r.matches.length) {
      const rel = r.relation;
      const relCls = rel === "same" ? "same" : rel === "different" ? "diff" : "bad";
      html += \`<div class="row"><span class="lbl">songbpm</span>\${r.matches.map((m) =>
        \`<button class="chip" onclick="fill('\${id}','tempo',\${m.bpm})" title="\${esc(m.title + ' · ' + (m.duration || ''))}">\${m.bpm} BPM\${m.key ? ' · ' + esc(m.key) : ''}</button>\`).join(" ")}
        \${rel ? \`<span class="rel \${relCls}">\${rel}</span>\` : ''}
        <a href="https://songbpm.com\${r.matches[0].url}" target="_blank" rel="noopener" style="color:#8ab4f8">↗</a></div>\`;
    } else {
      html += '<div class="row"><span class="lbl">songbpm</span><span class="conf">no match found</span></div>';
    }
  }
  if (d && d.bpm && d.timeSignature !== "4/4") {
    const p = Math.round(d.bpm);
    const pick = (t, ts) => \`<button class="chip" onclick="fill('\${id}','tempo',\${t});fill('\${id}','timeSignature','\${ts}')" title="Fill tempo and time">\${ts} at \${t}</button>\`;
    const triple = d.timeSignature === "3/4" || d.timeSignature === "6/4";
    html += triple
      ? \`<div class="row"><span class="lbl">Meter?</span>\${pick(p, "3/4")} \${pick(Math.round(p / 3), "6/8")}
          <span class="conf">waltz counted in quarters, or 6/8 counted in dotted quarters</span></div>\`
      : \`<div class="row"><span class="lbl">Meter?</span>\${pick(p, "6/8")} \${pick(p, "2/4")} \${pick(p, "4/4")}
          <span class="conf">detected in 2 (or no clear bar): beats split in 3 (6/8), in 2 (2/4), or a missed bar line (4/4)</span></div>\`;
  }
  const o = a.opinion;
  if (o) html += \`<div class="row"><span class="lbl">Opinion</span>
      <button class="chip" onclick="fill('\${id}','tempo',\${o.tempo});fill('\${id}','timeSignature','\${o.timeSignature}')" title="Use both">\${o.tempo} BPM · \${o.timeSignature}</button>
      <span class="lvl \${o.level}">\${o.level}</span> <span class="conf">\${esc(o.reason)}</span>
      <button class="sm ok" onclick="saveBoth('\${id}')" title="Save tempo and time as they are in the fields">Save both</button></div>\`;
  if (a.note) html += \`<div class="note">\${esc(a.note)}</div>\`;
  else if (a.hint) html += \`<div class="note hint" title="Automatic hint">\${esc(a.hint)}</div>\`;
  return html + '</div>';
}

function tapBox(it) {
  return \`<div class="tap" tabindex="0" id="tap-\${it.songId}" onkeydown="tap(event,'\${it.songId}')" onmousedown="this.focus();event.preventDefault()">
    <div class="big" id="tapv-\${it.songId}">\${tapText(it.songId)}</div>
    <div class="hint">Click here, then tap any key to the beat · Esc resets · Enter uses it</div>
  </div>\`;
}
function tapBpm(t) { return t && t.length >= 2 ? 60000 * (t.length - 1) / (t[t.length - 1] - t[0]) : null; }
function tapText(id) {
  const t = taps[id] || [];
  const bpm = tapBpm(t);
  return bpm ? \`\${bpm.toFixed(1)} BPM <span class="conf">(\${t.length} taps)</span>\` : (t.length ? "keep tapping…" : "tap tempo");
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

function renderBody(it) {
  const el = document.getElementById("body-" + it.songId);
  if (!el) return;
  const vid = ytView(it);
  const q = encodeURIComponent(it.artist + " " + it.title);
  const cand = it.candidate
    ? \`<div class="cand">Auto: \${esc(it.candidate.title)} — \${esc(it.candidate.channelTitle)}</div>\`
    : (it.searched ? '<div class="cand">Auto-search found nothing.</div>' : '');
  document.getElementById("card-" + it.songId).classList.toggle("done", filter.startsWith("video") ? !!it.youtubeSaved : tempoDone(it));
  const id = it.songId;
  el.innerHTML = \`
    <div class="col">
      <div class="title">\${esc(it.title)}</div>
      <div class="artist">\${esc(it.artist)}</div>
      \${cand}
      <div class="links">
        \${vid ? \`<a href="https://www.youtube.com/watch?v=\${vid}" target="_blank" rel="noopener">▶ open</a>\` : ''}
        <a href="https://www.youtube.com/results?search_query=\${q}" target="_blank" rel="noopener">🔎 search YouTube</a>
      </div>
      <div class="field">
        <input class="id" id="youtube-\${id}" value="\${esc(draftOf(id, "youtube") ?? vid)}" placeholder="YouTube link or id (empty = no video)"
          oninput="setDraft('\${id}','youtube',this.value)" />
        <button class="sm ok" onclick="saveField('\${id}','youtube')">Save</button>
        \${it.youtubeSaved ? \`<button class="sm ghost" onclick="clearField('\${id}','youtube')" title="Revert to DB">↺</button>\` : ''}
        \${ytTag(it)}
      </div>
      \${metaField(it, "key", "Key")}
      \${metaField(it, "capo", "Capo", { type: "number" })}
    </div>
    <div class="col">
      \${audioPanel(it)}
      \${tapBox(it)}
      \${metaField(it, "tempo", "Tempo", { placeholder: "BPM", extra:
        \`<button class="chip" onclick="scaleTempo('\${id}',0.5)">½</button><button class="chip" onclick="scaleTempo('\${id}',2)">2×</button>\` })}
      \${metaField(it, "timeSignature", "Time", { placeholder: "4/4", extra:
        ["2/4", "3/4", "4/4", "6/8"].map((ts) => \`<button class="chip" onclick="fill('\${id}','timeSignature','\${ts}')">\${ts}</button>\`).join("") })}
    </div>\`;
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
