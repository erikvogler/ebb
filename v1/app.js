"use strict";

// ---------- icons ----------
const ICONS = {
  fog: '<path d="M4 9h14M2 13h18M6 17h12"/><path d="M7 9a5 5 0 0 1 9.6-1.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  cup: '<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 11h2a2 2 0 0 1 0 4h-2M8 3v3M12 3v3"/>',
  haze: '<path d="M7 14a5 5 0 0 1 10 0"/><path d="M3 18h18M6 21h12M12 4v3M4.9 7.9l1.4 1.4M19.1 7.9l-1.4 1.4"/>',
  sunset: '<path d="M7 17a5 5 0 0 1 10 0"/><path d="M3 21h18M12 3v6M9 6l3 3 3-3M4.9 11.9l1.4 1.4M19.1 11.9l-1.4 1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  gauge: '<path d="M4 18a9 9 0 1 1 16 0"/><path d="M12 14l4-5"/>',
  bed: '<path d="M3 18V7M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
};
const icon = name => `<svg viewBox="0 0 24 24">${ICONS[name] || ""}</svg>`;

// ---------- state ----------
const STORE_KEY = "ebb-v1";
const params = new URLSearchParams(location.search);
const DEMO = params.has("demo");
const FIXED_NOW = params.get("now") ? new Date(params.get("now")) : null;
const now = () => (FIXED_NOW ? new Date(FIXED_NOW) : new Date());

const defaults = { need: 8, autoClock: true, manualWake: 7 };
let state = { entries: [], settings: { ...defaults } };

function load() {
  if (DEMO) { state = demoState(); return; }
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (raw) {
      state.settings = { ...defaults, ...raw.settings };
      state.entries = (raw.entries || []).map(e => ({ ...e, bed: new Date(e.bed), wake: new Date(e.wake) }));
    }
  } catch (_) { /* start fresh */ }
  sortEntries();
}
function save() {
  sortEntries();
  if (DEMO) return;
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
  catch (_) { alert("Couldn't save on this phone: Safari is blocking website data. Settings › Apps › Safari, turn off “Block All Cookies”."); }
}
function sortEntries() { state.entries.sort((a, b) => b.wake - a.wake); }

function demoState() {
  const base = startOfDay(now());
  const durations = [6.8, 7.4, 8.1, 6.2, 7.9, 8.3, 7.0, 6.5, 7.7, 8.0, 7.2, 6.9, 7.8, 8.2];
  const quality = [3, 4, 5, 2, 4, 5, 3, 3, 4, 4, 3, 3, 4, 5];
  const entries = durations.map((h, k) => {
    const wake = atHour(addDays(base, -k), 7 + ((k * 7) % 5) * 0.1);
    return { id: "d" + k, bed: new Date(wake - h * HOUR), wake, quality: quality[k] };
  });
  return { entries, settings: { ...defaults } };
}

const wakeHour = () => state.settings.autoClock
  ? typicalWakeHour(state.entries, now(), state.settings.manualWake)
  : state.settings.manualWake;

function currentForecast() {
  const t = now();
  const today = forecast(t, state.entries, state.settings.need, wakeHour());
  if (t < today.wake && !today.wakeIsLogged) {
    return forecast(addDays(t, -1), state.entries, state.settings.need, wakeHour());
  }
  return today;
}

// ---------- formatting ----------
const pad = n => String(n).padStart(2, "0");
const hm = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const dayLabel = d => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const longDate = d => d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
const toLocalInput = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function inRel(t) {
  const m = Math.round((t - now()) / 60e3);
  return m < 60 ? `in ${m}m` : `in ${fmtHours(m / 60)}`;
}
const tint = (color, pct) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

// ---------- charts ----------
function chartWidth() { return Math.round(document.getElementById("view").clientWidth - 64); }

function energyChart(fc, t) {
  const W = chartWidth(), H = 210, bottom = 22, top = 10;
  const span = fc.end - fc.start;
  const x = v => ((v - fc.start) / span) * W;
  const y = e => top + (1 - e / 100) * (H - bottom - top);
  const base = H - bottom;

  let svg = `<svg class="chart" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="var(--accent)" stop-opacity="0.45"/>
      <stop offset="1" stop-color="var(--accent)" stop-opacity="0"/>
    </linearGradient></defs>`;

  for (const z of fc.zones) {
    svg += `<rect x="${x(z.start).toFixed(1)}" y="0" width="${(x(z.end) - x(z.start)).toFixed(1)}" height="${base}" fill="${ZONES[z.kind].color}" opacity="0.13"/>`;
  }

  // hour grid every 3 h
  const first = new Date(fc.start); first.setMinutes(0, 0, 0);
  for (let g = first.getTime() + HOUR; g < fc.end; g += HOUR) {
    const h = new Date(g).getHours();
    if (h % 3) continue;
    svg += `<line x1="${x(g).toFixed(1)}" x2="${x(g).toFixed(1)}" y1="0" y2="${base}" stroke="rgba(255,255,255,0.07)"/>`;
    svg += `<text x="${x(g).toFixed(1)}" y="${H - 5}" text-anchor="middle">${pad(h)}</text>`;
  }

  const line = fc.points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.e).toFixed(1)}`).join("");
  svg += `<path d="${line}L${W},${base}L0,${base}Z" fill="url(#fill)"/>`;
  svg += `<path d="${line}" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;

  const e = energyAt(fc, t.getTime());
  if (e != null) {
    const nx = x(t.getTime()).toFixed(1);
    svg += `<line x1="${nx}" x2="${nx}" y1="0" y2="${base}" stroke="rgba(255,255,255,0.5)" stroke-dasharray="3 3"/>`;
    svg += `<circle cx="${nx}" cy="${y(e).toFixed(1)}" r="9" fill="rgba(255,255,255,0.18)"/>`;
    svg += `<circle cx="${nx}" cy="${y(e).toFixed(1)}" r="5" fill="#fff"/>`;
  }
  return svg + "</svg>";
}

function zoneStrip(fc) {
  const span = fc.end - fc.start;
  return `<div class="strip">${fc.zones.map(z => {
    const l = ((z.start - fc.start) / span) * 100, w = ((z.end - z.start) / span) * 100;
    return `<span style="left:calc(${l}% + 1px);width:calc(${w}% - 2px);background:${ZONES[z.kind].color}"></span>`;
  }).join("")}</div>`;
}

function historyChart(days, need) {
  const W = chartWidth(), H = 160, bottom = 20, top = 16;
  const max = Math.max(10, ...days.map(d => (d.hours || 0) + 1));
  const y = h => top + (1 - h / max) * (H - bottom - top);
  const slot = W / days.length, bw = Math.min(16, slot * 0.6);
  let svg = `<svg class="chart" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
  days.forEach((d, i) => {
    const cx = slot * i + slot / 2;
    if (d.hours) {
      const color = d.hours >= need - 0.25 ? "var(--teal)" : "var(--accent)";
      svg += `<rect x="${(cx - bw / 2).toFixed(1)}" y="${y(d.hours).toFixed(1)}" width="${bw.toFixed(1)}" height="${(H - bottom - y(d.hours)).toFixed(1)}" rx="4" fill="${color}"/>`;
    } else {
      svg += `<rect x="${(cx - bw / 2).toFixed(1)}" y="${H - bottom - 3}" width="${bw.toFixed(1)}" height="3" rx="1.5" fill="rgba(255,255,255,0.15)"/>`;
    }
    svg += `<text x="${cx.toFixed(1)}" y="${H - 4}" text-anchor="middle">${d.day.toLocaleDateString("en-GB", { weekday: "narrow" })}</text>`;
  });
  svg += `<line x1="0" x2="${W}" y1="${y(need).toFixed(1)}" y2="${y(need).toFixed(1)}" stroke="rgba(255,255,255,0.5)" stroke-dasharray="4 4"/>`;
  svg += `<text x="0" y="${(y(need) - 5).toFixed(1)}">Need ${fmtHours(need)}</text>`;
  return svg + "</svg>";
}

// ---------- views ----------
let tab = "today";

function header(eyebrow, title, withAdd = true) {
  return `<div class="header"><div><div class="eyebrow">${eyebrow}</div><h1>${title}</h1></div>
    ${withAdd ? `<button class="icon-btn" data-action="add" aria-label="Log sleep">${icon("plus")}</button>` : ""}</div>`;
}

function renderToday() {
  const t = now();
  const fc = currentForecast();
  const zone = zoneAt(fc, t.getTime());
  const energy = energyAt(fc, t.getTime());
  const loggedToday = state.entries.some(e => sameDay(e.wake, t));
  const level = debtLevel(fc.debt);
  const mel = zoneOf(fc, "melatoninWindow");
  const last = mainSleep(t, state.entries) || state.entries.find(e => entryHours(e) >= 3);

  let h = header(longDate(t), "Today");
  h += `<div class="stack">`;

  if (!loggedToday) {
    h += `<button class="prompt" data-action="add"><span class="ico">${icon("moon")}</span>
      <span><b>How did you sleep?</b><span class="muted small">Log last night to update today's forecast.</span></span>
      <span class="chev">›</span></button>`;
  }

  // energy card
  h += `<section class="card">
    <div class="spread" style="align-items:flex-start">
      <div><div class="card-title">Energy now</div>
        ${energy != null ? `<div class="big">${Math.round(energy)}</div>` : `<div class="mid" style="margin-top:6px">Sleep time</div>`}
      </div>
      ${zone ? `<span class="pill" style="color:${ZONES[zone.kind].color};background:${tint(ZONES[zone.kind].color, 22)}">${icon(ZONES[zone.kind].icon)}${ZONES[zone.kind].title}</span>` : ""}
    </div>
    ${energyChart(fc, t)}
    ${zoneStrip(fc)}
    ${zone ? `<p class="advice">${ZONES[zone.kind].advice}</p>` : ""}
    ${!fc.wakeIsLogged ? `<div class="note">Based on your usual wake time of ${hm(fc.wake)}.</div>` : ""}
  </section>`;

  // schedule
  h += `<section class="card"><div class="card-title">${icon("clock")}Your day</div><div class="sched">`;
  for (const z of fc.zones) {
    const Z = ZONES[z.kind];
    const isNow = t >= z.start && t < z.end, past = z.end <= t;
    h += `<div class="item ${past ? "past" : ""} ${isNow ? "now" : ""}">
      <span class="zico" style="color:${Z.color};background:${tint(Z.color, 16)}">${icon(Z.icon)}</span>
      <div><div class="name">${Z.title}</div><div class="time">${hm(z.start)} – ${hm(z.end)}</div></div>
      <div class="right">${isNow ? `<span class="badge" style="background:${Z.color}">NOW</span>` : past ? "" : inRel(z.start)}</div>
    </div>`;
  }
  h += `</div></section>`;

  // sleep debt
  h += `<section class="card"><div class="card-title">${icon("gauge")}Sleep debt</div>
    <div class="baseline" style="margin-top:8px"><span class="mid">${fmtHours(fc.debt)}</span>
    <span style="color:${level.color};font-weight:650">${level.title}</span></div>
    <div class="progress"><span style="width:${Math.min(fc.debt, 10) * 10}%;background:${level.color}"></span></div>
    <div class="muted small">${level.advice}</div></section>`;

  // tonight
  h += `<section class="card"><div class="card-title">${icon("moon")}Tonight</div>
    ${mel ? `<div class="kv"><span class="dot" style="background:var(--violet)"></span>Melatonin window<span class="v">${hm(mel.start)} – ${hm(mel.end)}</span></div>` : ""}
    <div class="kv"><span class="dot" style="background:var(--indigo)"></span>In bed by<span class="v">${hm(fc.idealBedtime)}</span></div>
    <div class="kv"><span class="dot" style="background:var(--accent)"></span>Last caffeine<span class="v">${hm(fc.caffeineCutoff)}</span></div>
    <div class="muted small" style="margin-top:6px">Bedtime gives you ${fmtHours(state.settings.need)} before your usual wake-up.</div></section>`;

  // last sleep
  if (last) {
    const diff = entryHours(last) - state.settings.need;
    h += `<section class="card"><div class="card-title">${icon("bed")}Last sleep</div>
      <div class="spread" style="margin-top:8px"><div class="baseline"><span class="mid">${fmtHours(entryHours(last))}</span>
      <span style="font-weight:650;color:${diff >= -0.25 ? "var(--teal)" : "var(--accent)"}">${diff >= 0 ? "+" : "−"}${fmtHours(Math.abs(diff))}</span></div>
      <span class="muted small">${hm(last.bed)} – ${hm(last.wake)}</span></div></section>`;
  }

  return h + `</div>`;
}

function renderSleep() {
  const t = now();
  const days = dailySleep(state.entries, 14, t);
  const debt = sleepDebt(state.entries, state.settings.need, t);
  const level = debtLevel(debt);
  const logged = days.filter(d => d.hours);
  const avg = logged.length ? logged.reduce((s, d) => s + d.hours, 0) / logged.length : 0;

  let h = header("Last 14 days", "Sleep");
  h += `<section class="card">
    <div class="spread">
      <div><div class="card-title">Average</div><div class="mid" style="margin-top:4px">${logged.length ? fmtHours(avg) : "–"}</div></div>
      <div style="text-align:right"><div class="card-title" style="justify-content:flex-end">Debt</div>
        <div class="mid" style="margin-top:4px;color:${level.color}">${fmtHours(debt)}</div></div>
    </div>
    ${historyChart(days, state.settings.need)}
  </section>`;

  h += `<div class="section-label">Sleep log</div><div class="list">`;
  if (!state.entries.length) {
    h += `<div class="empty">Nothing logged yet. Tap + each morning to add last night.</div>`;
  }
  for (const e of state.entries) {
    const hrs = entryHours(e);
    h += `<button class="entry" data-edit="${esc(e.id)}">
      <div><div class="date">${dayLabel(e.wake)}</div><div class="span">${hm(e.bed)} – ${hm(e.wake)}</div></div>
      <span class="stars">${e.quality ? "★".repeat(e.quality) : ""}</span>
      <span class="dur" style="color:${hrs >= state.settings.need - 0.25 ? "var(--teal)" : "var(--accent)"}">${fmtHours(hrs)}</span>
    </button>`;
  }
  h += `</div>`;
  h += `<p class="footer">Debt compares each night with your need of ${fmtHours(state.settings.need)}. Recent nights count more, extra sleep pays it back, nights you didn't log are left out.</p>`;
  return h;
}

function renderSettings() {
  const s = state.settings;
  const wh = wakeHour();
  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  let h = header("Ebb", "Settings", false);

  if (!standalone && !DEMO) {
    h += `<div class="card" style="margin-bottom:14px"><b>Install on your iPhone</b>
      <div class="muted small" style="margin-top:4px">In Safari tap the Share button, then “Add to Home Screen”. Ebb then opens full screen like an app.</div></div>`;
  }

  h += `<div class="section-label" style="margin-top:0">Sleep</div><div class="group">
    <div class="setting">Sleep need<div class="stepper">
      <button data-action="need-" aria-label="Less">−</button><span class="val">${fmtHours(s.need)}</span><button data-action="need+" aria-label="More">+</button>
    </div></div></div>
    <p class="footer">Most adults need 7–9 hours. Sleep debt is measured against this.</p>`;

  h += `<div class="section-label">Body clock</div><div class="group">
    <label class="setting">Detect from my sleep log
      <span class="switch"><input type="checkbox" data-setting="autoClock" ${s.autoClock ? "checked" : ""}><span></span></span></label>
    ${s.autoClock
      ? `<div class="setting">Usual wake time<span class="v">${hm(atHour(now(), wh))}</span></div>`
      : `<label class="setting">Usual wake time<input type="time" data-setting="manualWake" value="${hm(atHour(now(), s.manualWake))}"></label>`}
    </div>
    <p class="footer">Your energy curve and melatonin window follow your usual wake time. With detection on, Ebb averages your last 7 wake-ups.</p>`;

  h += `<div class="section-label">Data</div><div class="group">
    <button class="setting link" data-action="export">Export backup (JSON)</button>
    <button class="setting link" data-action="import">Restore from backup</button>
    <button class="setting link danger" data-action="wipe">Delete all data</button>
    </div>
    <p class="footer">Everything stays on this phone, in Safari's storage. Export a backup now and then: clearing Safari's website data deletes it.</p>
    <input type="file" id="import-file" accept="application/json,.json" hidden>`;

  h += `<div class="section-label">Compare</div><div class="group">
    <a class="setting link" href="../">Back to the current version</a></div>
    <p class="footer">This is the first design, kept for comparison. Both versions share your logged nights.</p>`;

  h += `<div class="section-label">How it works</div><div class="card muted small">
    Ebb estimates alertness with a two-process model: sleep pressure builds while you're awake and drains while you sleep, and a circadian rhythm anchored to your usual wake time adds a late-morning peak, an afternoon dip and an evening second wind. Short sleep and sleep debt lower the whole curve. The melatonin window starts about 15½ hours after your usual wake time. These are estimates, not medical advice.
  </div>`;
  return h;
}

function render() {
  const view = document.getElementById("view");
  view.innerHTML = tab === "today" ? renderToday() : tab === "sleep" ? renderSleep() : renderSettings();
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
}

// ---------- add / edit sheet ----------
let sheet = null; // { id?, mode, hours, wake, bed, quality }

function roundedNow() { const t = now().getTime(); return new Date(Math.floor(t / 300e3) * 300e3); }

/** Default wake time for a new entry: now, unless it's well past the usual wake time (logging later in the day). */
function defaultWake() {
  const n = roundedNow();
  const usual = atHour(n, wakeHour());
  return n - usual > 1.5 * HOUR ? usual : n;
}

function openSheet(entry) {
  if (entry) {
    sheet = { id: entry.id, mode: "times", wake: new Date(entry.wake), bed: new Date(entry.bed),
      hours: Math.round(entryHours(entry) * 4) / 4, quality: entry.quality || 0 };
  } else {
    const wake = defaultWake();
    sheet = { id: null, mode: "hours", wake, bed: new Date(wake - 7.5 * HOUR), hours: 7.5, quality: 0 };
  }
  renderSheet();
  document.getElementById("sheet-backdrop").hidden = false;
}
function closeSheet() { sheet = null; document.getElementById("sheet-backdrop").hidden = true; }

function resolvedBed() {
  if (sheet.mode === "hours") return new Date(sheet.wake - sheet.hours * HOUR);
  let b = new Date(sheet.bed);
  while (b >= sheet.wake) b = new Date(b - 24 * HOUR);
  return b;
}
function sheetDuration() { return (sheet.wake - resolvedBed()) / HOUR; }
function sheetValid() { const d = sheetDuration(); return d > 0.25 && d <= 18 && !isNaN(d); }

function renderSheet() {
  const s = sheet;
  let h = `<div class="grab"></div><div class="bar">
    <button data-action="cancel">Cancel</button><h2>${s.id ? "Edit sleep" : "Log sleep"}</h2>
    <button class="save" data-action="save" ${sheetValid() ? "" : "disabled"}>Save</button></div>
    <div class="segmented">
      <button data-mode="hours" class="${s.mode === "hours" ? "on" : ""}">Hours slept</button>
      <button data-mode="times" class="${s.mode === "times" ? "on" : ""}">Bed &amp; wake times</button>
    </div>`;

  if (s.mode === "hours") {
    h += `<div class="card"><div class="hours-big" id="hours-big">${fmtHours(s.hours)}</div>
      <div class="range-row"><button class="round" data-action="hours-">−</button>
      <input type="range" min="1" max="14" step="0.25" value="${s.hours}" data-field="hours">
      <button class="round" data-action="hours+">+</button></div></div>
      <div class="group" style="margin-top:12px"><label class="setting">Woke up<input type="datetime-local" data-field="wake" value="${toLocalInput(s.wake)}"></label></div>
      <p class="footer" id="sheet-foot">Asleep from about ${hm(resolvedBed())}.</p>`;
  } else {
    h += `<div class="group">
      <label class="setting">Fell asleep<input type="datetime-local" data-field="bed" value="${toLocalInput(s.bed)}"></label>
      <label class="setting">Woke up<input type="datetime-local" data-field="wake" value="${toLocalInput(s.wake)}"></label></div>
      <p class="footer" id="sheet-foot">${sheetValid() ? `Asleep for ${fmtHours(sheetDuration())}.` : "Check the times."}</p>`;
  }

  h += `<div class="section-label">How rested do you feel? (optional)</div>
    <div class="card"><div class="stars-pick">${[1, 2, 3, 4, 5].map(i =>
      `<button data-star="${i}" class="${i <= s.quality ? "on" : ""}">${i <= s.quality ? "★" : "☆"}</button>`).join("")}</div></div>`;
  if (s.id) h += `<button class="del" data-action="delete">Delete entry</button>`;
  document.getElementById("sheet").innerHTML = h;
}

function updateSheetLive() {
  const big = document.getElementById("hours-big");
  if (big) big.textContent = fmtHours(sheet.hours);
  const foot = document.getElementById("sheet-foot");
  if (foot) foot.textContent = sheet.mode === "hours"
    ? `Asleep from about ${hm(resolvedBed())}.`
    : (sheetValid() ? `Asleep for ${fmtHours(sheetDuration())}.` : "Check the times.");
  const saveBtn = document.querySelector(".sheet .save");
  if (saveBtn) saveBtn.disabled = !sheetValid();
}

function saveSheet() {
  if (!sheetValid()) return;
  const entry = { id: sheet.id || String(Date.now()), bed: resolvedBed(), wake: new Date(sheet.wake), quality: sheet.quality || null };
  const i = state.entries.findIndex(e => e.id === entry.id);
  if (i >= 0) state.entries[i] = entry; else state.entries.push(entry);
  save(); closeSheet(); render();
}

// ---------- events ----------
document.getElementById("tabbar").addEventListener("click", ev => {
  const b = ev.target.closest(".tab");
  if (!b) return;
  tab = b.dataset.tab;
  history.replaceState(null, "", "#" + tab);
  render();
  window.scrollTo(0, 0);
});

document.getElementById("view").addEventListener("click", ev => {
  const a = ev.target.closest("[data-action]");
  const edit = ev.target.closest("[data-edit]");
  if (edit) { const e = state.entries.find(x => x.id === edit.dataset.edit); if (e) openSheet(e); return; }
  if (!a) return;
  const s = state.settings;
  switch (a.dataset.action) {
    case "add": openSheet(null); break;
    case "need-": s.need = Math.max(5, s.need - 0.25); save(); render(); break;
    case "need+": s.need = Math.min(11, s.need + 0.25); save(); render(); break;
    case "export": exportData(); break;
    case "import": document.getElementById("import-file").click(); break;
    case "wipe":
      if (confirm("Delete all sleep data and settings?")) { state = { entries: [], settings: { ...defaults } }; save(); render(); }
      break;
  }
});

document.getElementById("view").addEventListener("change", ev => {
  const el = ev.target;
  if (el.id === "import-file" && el.files[0]) { importData(el.files[0]); return; }
  const key = el.dataset.setting;
  if (!key) return;
  if (key === "autoClock") state.settings.autoClock = el.checked;
  if (key === "manualWake" && el.value) {
    const [hh, mm] = el.value.split(":").map(Number);
    state.settings.manualWake = hh + mm / 60;
  }
  save(); render();
});

const sheetEl = document.getElementById("sheet");
sheetEl.addEventListener("click", ev => {
  const mode = ev.target.closest("[data-mode]");
  const star = ev.target.closest("[data-star]");
  const a = ev.target.closest("[data-action]");
  if (mode) { sheet.mode = mode.dataset.mode; renderSheet(); return; }
  if (star) { const n = +star.dataset.star; sheet.quality = sheet.quality === n ? 0 : n; renderSheet(); return; }
  if (!a) return;
  switch (a.dataset.action) {
    case "cancel": closeSheet(); break;
    case "save": saveSheet(); break;
    case "hours-": sheet.hours = Math.max(1, sheet.hours - 0.25); renderSheet(); break;
    case "hours+": sheet.hours = Math.min(14, sheet.hours + 0.25); renderSheet(); break;
    case "delete":
      if (confirm("Delete this entry?")) {
        state.entries = state.entries.filter(e => e.id !== sheet.id);
        save(); closeSheet(); render();
      }
      break;
  }
});
sheetEl.addEventListener("input", ev => {
  const f = ev.target.dataset.field;
  if (!f) return;
  if (f === "hours") sheet.hours = parseFloat(ev.target.value);
  if ((f === "wake" || f === "bed") && ev.target.value) sheet[f] = new Date(ev.target.value);
  updateSheetLive();
});
document.getElementById("sheet-backdrop").addEventListener("click", ev => {
  if (ev.target.id === "sheet-backdrop") closeSheet();
});

// ---------- backup ----------
function exportData() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `ebb-backup-${toLocalInput(now()).slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function importData(file) {
  file.text().then(txt => {
    const raw = JSON.parse(txt);
    if (!Array.isArray(raw.entries)) throw new Error("not an Ebb backup");
    state.settings = { ...defaults, ...raw.settings };
    state.entries = raw.entries.map(e => ({ ...e, bed: new Date(e.bed), wake: new Date(e.wake) }));
    save(); render();
    alert(`Restored ${state.entries.length} entries.`);
  }).catch(err => alert("Couldn't read that file: " + err.message));
}

// ---------- start ----------
load();
const initial = (location.hash || "").slice(1);
if (["today", "sleep", "settings"].includes(initial)) tab = initial;
render();
if (params.get("sheet")) {
  openSheet(params.get("sheet") === "edit" ? state.entries[0] : null);
}
window.addEventListener("resize", () => render());
document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });
setInterval(() => { if (tab === "today" && !sheet) render(); }, 60e3);

