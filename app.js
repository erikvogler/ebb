"use strict";

// Ebb v2: the day drawn as a sun study. Shares model.js and saved data with v1.

const STORE_KEY = "ebb-v1";
const params = new URLSearchParams(location.search);
const DEMO = params.has("demo");
const FIXED_NOW = params.get("now") ? new Date(params.get("now")) : null;
const now = () => (FIXED_NOW ? new Date(FIXED_NOW) : new Date());

const PLACES = [
  ["Berlin", 52.52, 13.405], ["Hamburg", 53.55, 9.99], ["Munich", 48.14, 11.58], ["Cologne", 50.94, 6.96],
  ["Frankfurt", 50.11, 8.68], ["Vienna", 48.21, 16.37], ["Zurich", 47.38, 8.54], ["Amsterdam", 52.37, 4.9],
  ["Copenhagen", 55.68, 12.57], ["Stockholm", 59.33, 18.07], ["London", 51.51, -0.13], ["Paris", 48.86, 2.35],
  ["Madrid", 40.42, -3.7], ["Lisbon", 38.72, -9.14], ["Rome", 41.9, 12.5], ["Athens", 37.98, 23.73],
  ["Dubai", 25.2, 55.27], ["New York", 40.71, -74.01], ["Los Angeles", 34.05, -118.24], ["Tokyo", 35.68, 139.69],
];
const defaults = { need: 8, autoClock: true, manualWake: 7, targetWake: 7, followLog: false, theme: "auto", place: { name: "Berlin", lat: 52.52, lon: 13.405 } };
let state = { entries: [], settings: { ...defaults } };

const SHORT = {
  grogginess: "let it wear off: daylight, water, easy tasks",
  morningPeak: "best for focused work",
  afternoonDip: "routine tasks, a walk or a short nap",
  eveningPeak: "good for exercise or creative work",
  windDown: "dim the lights, screens away",
  melatoninWindow: "the easiest time to fall asleep",
};
const CALLOUT = { morningPeak: "Peak", afternoonDip: "Dip", eveningPeak: "Second wind" };

const ICON = {
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>',
};

// ---------- storage ----------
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

// ---------- appearance ----------
const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
function applyTheme() {
  const pref = params.get("theme") || state.settings.theme || "auto";
  const dark = pref === "dark" || (pref === "auto" && darkQuery.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = dark ? "#111316" : "#f3f4ef";
}
darkQuery.addEventListener?.("change", () => applyTheme());
// Safari can refuse website storage (e.g. "Block All Cookies"); never fail silently.
let storageOK = true;
function storageAvailable() {
  try { localStorage.setItem("ebb-test", "1"); localStorage.removeItem("ebb-test"); return true; } catch (_) { return false; }
}
function save() {
  sortEntries();
  if (DEMO) return true;
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); storageOK = true; }
  catch (_) { storageOK = false; }
  return storageOK;
}

function problemBanner() {
  if (storageOK) return "";
  return `<div class="problem" role="alert"><b>Your nights can't be saved on this phone.</b>
    Safari is blocking website data, so entries disappear when Ebb closes. On the iPhone: Settings › Apps › Safari, turn off “Block All Cookies”, then open Ebb again.</div>`;
}

// Show unexpected errors instead of failing silently.
window.addEventListener("error", e => {
  let el = document.getElementById("crash");
  if (!el) { el = document.createElement("div"); el.id = "crash"; el.className = "problem crash"; el.setAttribute("role", "alert"); document.body.appendChild(el); }
  el.innerHTML = `<b>Something went wrong.</b> ${esc(e.message || "Unknown error")} (line ${e.lineno || "?"}). Reload the page; if it keeps happening, send this text along.`;
});
function sortEntries() { state.entries.sort((a, b) => b.wake - a.wake); }

function demoState() {
  const base = startOfDay(now());
  const durations = [6.8, 7.4, 8.1, 6.2, 7.9, 8.3, 7.0, 6.5, 7.7, 8.0, 7.2, 6.9, 7.8, 8.2];
  const quality = [3, 4, 5, 2, 4, 5, 3, 3, 4, 4, 3, 3, 4, 5];
  const entries = durations.map((h, k) => {
    const day = addDays(base, -k), dow = day.getDay();
    const wake = atHour(day, dow === 0 || dow === 6 ? 8.4 + ((k * 3) % 4) * 0.1 : 7 + ((k * 7) % 5) * 0.1);
    if (k === 0 && params.has("early")) return { id: "d0", bed: atHour(day, 1), wake: atHour(day, 5), quality: 2, earlyWake: true };
    return { id: "d" + k, bed: new Date(wake - h * HOUR), wake, quality: quality[k] };
  });
  if (params.get("unlogged") !== null) entries.shift();
  return { entries, settings: { ...defaults } };
}

// The target wake time anchors the rhythm; single early or late mornings don't move it.
const targetHour = () => state.settings.targetWake ?? state.settings.manualWake ?? 7;
const wakeHour = () => state.settings.followLog
  ? typicalWakeHour(state.entries, now(), targetHour())
  : targetHour();
const suggestEarly = w => hourOfDay(w) >= 2 && w < atHour(w, targetHour()) - 0.75 * HOUR;

function currentForecast() {
  const t = now();
  const today = forecast(t, state.entries, state.settings.need, wakeHour(), state.settings.place);
  if (t < today.wake && !today.wakeIsLogged) return forecast(addDays(t, -1), state.entries, state.settings.need, wakeHour(), state.settings.place);
  return today;
}

// ---------- formatting ----------
const pad = n => String(n).padStart(2, "0");
const hm = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const toLocalInput = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function until(t) {
  const m = Math.round((t - now()) / 60e3);
  return m < 60 ? `in ${m} min` : `in ${fmtHours(m / 60)}`;
}
const lower = s => s.charAt(0).toLowerCase() + s.slice(1);

// ---------- the drawing ----------
let fcCache = null;
let geo = null;

function drawDay(fc, t) {
  const W = document.getElementById("view").clientWidth;
  const H = 258, L = 20, R = W - 20, top = 40, base = 200;
  const span = fc.end - fc.start;
  const x = v => L + ((v - fc.start) / span) * (R - L);
  const y = e => top + (1 - e / 100) * (base - top);
  geo = { W, H, L, R, top, base, x, y, span };

  let s = `<svg id="day" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Energy across the day">
  <defs>
    <pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <line x1="0" y1="0" x2="0" y2="5" stroke="#15181c" stroke-width="1" opacity="0.55"/>
    </pattern>
    <clipPath id="under"><path id="under-path"/></clipPath>
  </defs>`;

  // dark outside: before sunrise and after sunset
  const sun = fc.sun;
  if (sun && sun.polar === "night") {
    s += `<rect x="${L}" y="${top - 26}" width="${R - L}" height="${base - top + 26}" fill="var(--dark-hours)"/>`;
  } else if (sun && !sun.polar) {
    if (sun.sunrise > fc.start) s += `<rect x="${L}" y="${top - 26}" width="${x(Math.min(sun.sunrise, fc.end)) - L}" height="${base - top + 26}" fill="var(--dark-hours)"/>`;
    if (sun.sunset < fc.end) s += `<rect x="${x(Math.max(sun.sunset, fc.start))}" y="${top - 26}" width="${R - x(Math.max(sun.sunset, fc.start))}" height="${base - top + 26}" fill="var(--dark-hours)"/>`;
  }

  // night: wind-down and melatonin window as indigo fields
  const wd = zoneOf(fc, "windDown"), mel = zoneOf(fc, "melatoninWindow");
  if (wd) s += `<rect x="${x(wd.start)}" y="${top - 26}" width="${x(fc.end) - x(wd.start)}" height="${base - top + 26}" fill="var(--night-soft)"/>`;
  if (mel) {
    s += `<rect x="${x(mel.start)}" y="${top - 26}" width="${x(mel.end) - x(mel.start)}" height="${base - top + 26}" fill="var(--night-mid)"/>`;
    const mx = (x(mel.start) + x(mel.end)) / 2;
    s += `<path transform="translate(${mx - 7} ${top - 20})" d="M12 9.5A6 6 0 1 1 4.5 2a4.8 4.8 0 0 0 7.5 7.5z" fill="var(--night)"/>`;
  }

  // light gridlines at 50 and 100
  for (const g of [50, 100]) {
    s += `<line x1="${L}" x2="${R}" y1="${y(g)}" y2="${y(g)}" stroke="var(--rule)" stroke-dasharray="2 4"/>`;
  }

  // curve: sunlight field, hatched dip, ink line
  const pts = fc.points.map(p => [x(p.t), y(p.e)]);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
  const area = `${line}L${R},${base}L${L},${base}Z`;
  s += `<path d="${area}" fill="var(--sun)"/>`;
  const dip = zoneOf(fc, "afternoonDip");
  if (dip) {
    s += `<clipPath id="dipclip"><path d="${area}"/></clipPath>`;
    s += `<rect clip-path="url(#dipclip)" x="${x(dip.start)}" y="${top}" width="${x(dip.end) - x(dip.start)}" height="${base - top}" fill="url(#hatch)"/>`;
  }
  s += `<path d="${line}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;

  // callouts with leader lines
  for (const kind of ["morningPeak", "afternoonDip", "eveningPeak"]) {
    const z = zoneOf(fc, kind);
    if (!z) continue;
    const inZone = fc.points.filter(p => p.t >= z.start && p.t <= z.end);
    if (!inZone.length) continue;
    const ext = inZone.reduce((a, b) => (kind === "afternoonDip" ? (b.e < a.e ? b : a) : (b.e > a.e ? b : a)));
    const cx = x(ext.t), cy = y(ext.e);
    const anchor = cx < L + 40 ? "start" : cx > R - 50 ? "end" : "middle";
    s += `<line x1="${cx}" x2="${cx}" y1="${top - 8}" y2="${cy - 6}" stroke="var(--ink)" stroke-width="1"/>`;
    s += `<circle cx="${cx}" cy="${cy}" r="2.5" fill="var(--ink)"/>`;
    s += `<text class="callout" x="${cx}" y="${top - 13}" text-anchor="${anchor}">${CALLOUT[kind]}</text>`;
  }

  // ruler
  s += `<line x1="${L}" x2="${R}" y1="${base}" y2="${base}" stroke="var(--ink)" stroke-width="1.5"/>`;
  const first = new Date(fc.start); first.setMinutes(0, 0, 0);
  for (let g = first.getTime() + HOUR; g < fc.end; g += HOUR) {
    const h = new Date(g).getHours();
    const major = h % 3 === 0;
    s += `<line x1="${x(g)}" x2="${x(g)}" y1="${base}" y2="${base + (major ? 8 : 4)}" stroke="var(--ink)" stroke-width="1"/>`;
    if (major) s += `<text x="${x(g)}" y="${base + 22}" text-anchor="middle">${pad(h)}</text>`;
  }

  // activity windows as dimension lines under the ruler
  const dimY = base + 46;
  const dims = [];
  // Midday light is left out of the chart (the sun field already shows it); a morning
  // daylight walk is only drawn when its label stays clear of the training window.
  if (fc.daylight && !fc.daylight.late && !(fc.training && x(fc.training.start) - x(Math.min(fc.daylight.end, fc.end)) < 90))
    dims.push(["Daylight", fc.daylight.start, Math.min(fc.daylight.end, fc.end)]);
  if (fc.training) dims.push(["Training", fc.training.start, fc.training.end]);
  for (const [label, a, b] of dims) {
    const x1 = x(a), x2 = x(b), narrow = x2 - x1 < 64;
    s += `<g aria-hidden="true">
      <line x1="${x1}" x2="${x1}" y1="${base + 27}" y2="${dimY + 6}" stroke="var(--ink-3)" stroke-dasharray="2 2"/>
      <line x1="${x2}" x2="${x2}" y1="${base + 27}" y2="${dimY + 6}" stroke="var(--ink-3)" stroke-dasharray="2 2"/>
      <line x1="${x1}" x2="${x2}" y1="${dimY}" y2="${dimY}" stroke="var(--ink)" stroke-width="1.2"/>
      <path d="M${x1 - 4} ${dimY + 4}l8 -8M${x2 - 4} ${dimY + 4}l8 -8" stroke="var(--ink)" stroke-width="1.6"/>
      <text class="dimlabel" x="${narrow ? x2 + 8 : (x1 + x2) / 2}" y="${dimY - 6}" text-anchor="${narrow ? "start" : "middle"}">${label}</text></g>`;
  }

  // now marker (moved while scrubbing)
  s += `<g id="marker"></g>`;
  s += `<rect id="scrub" x="0" y="0" width="${W}" height="${H}" fill="transparent"/>`;
  return s + `</svg>`;
}

function placeMarker(t, scrubbing) {
  const g = document.getElementById("marker");
  if (!g || !geo || !fcCache) return;
  const e = energyAt(fcCache, t);
  if (e == null) { g.innerHTML = ""; return; }
  const cx = geo.x(t), cy = geo.y(e);
  g.innerHTML = `<line x1="${cx}" x2="${cx}" y1="${cy}" y2="${geo.base}" stroke="var(--ink)" stroke-width="1.5"/>
    <circle cx="${cx}" cy="${cy}" r="${scrubbing ? 8 : 6.5}" fill="var(--paper)" stroke="var(--ink)" stroke-width="2"/>
    <circle cx="${cx}" cy="${cy}" r="2.5" fill="var(--ink)"/>`;
}

function shortFor(fc, kind, t) {
  if (kind === "grogginess" && fc.dimUntil && t < fc.dimUntil) return "let it wear off: lights low, water, easy tasks";
  if (kind === "grogginess" && fc.lampUntil && t < fc.lampUntil) return "let it wear off: bright light, water, easy tasks";
  return SHORT[kind];
}

function statusFor(fc, t, scrubbing) {
  const z = zoneAt(fc, t);
  const e = energyAt(fc, t);
  const training = fc.training && t >= fc.training.start && t < fc.training.end;
  if (scrubbing) {
    return {
      title: z ? `${hm(t)}, ${lower(ZONES[z.kind].title)}` : `${hm(t)}`,
      sub: e != null ? `Energy <b>${Math.round(e)}</b> of 100${z ? ` · ${shortFor(fc, z.kind, t)}` : ""}${training ? " · good for training" : ""}` : "Asleep",
    };
  }
  if (!z) {
    return t < fc.start
      ? { title: "Still asleep", sub: `Your day starts around <b>${hm(fc.wake)}</b>.` }
      : { title: "Time to sleep", sub: "The melatonin window has passed. The forecast resets when you wake." };
  }
  const next = fc.zones.find(n => n.start >= z.end);
  return {
    title: ZONES[z.kind].title,
    sub: `Until <b>${hm(z.end)}</b>, ${shortFor(fc, z.kind, t)}.${next ? ` Then ${lower(ZONES[next.kind].title)}.` : ""}${training ? ` Good window for training until <b>${hm(fc.training.end)}</b>.` : ""}<br>Energy <b>${e != null ? Math.round(e) : "–"}</b> of 100`,
  };
}

function setStatus(st) {
  const h = document.getElementById("status-title"), p = document.getElementById("status-sub");
  if (h) h.textContent = st.title;
  if (p) p.innerHTML = st.sub;
}

// ---------- scale bar for sleep debt ----------
function scaleBar(debt) {
  const W = document.getElementById("view").clientWidth - 40, H = 46, max = 10;
  const seg = W / max;
  let s = `<svg class="scale" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Sleep debt ${fmtHours(debt)} on a 0 to 10 hour scale">`;
  for (let i = 0; i < max; i++) {
    s += `<rect x="${i * seg + 0.75}" y="14.75" width="${seg}" height="7" fill="${i % 2 ? "var(--paper)" : "var(--ink)"}" stroke="var(--ink)" stroke-width="1.5"/>`;
  }
  for (const i of [0, 2, 5, 10]) {
    s += `<text x="${Math.min(Math.max(i * seg, 4), W - 4)}" y="40" text-anchor="${i === 0 ? "start" : i === 10 ? "end" : "middle"}">${i}${i === 10 ? " h" : ""}</text>`;
  }
  const px = Math.min(debt, max) * seg;
  s += `<path d="M${px} 13 l-5 -9 h10 z" fill="var(--sun)" stroke="var(--ink)" stroke-width="1.5" stroke-linejoin="round"/>`;
  return s + `</svg>`;
}

// ---------- 14 nights ----------
function nightsChart(days, need) {
  const W = document.getElementById("view").clientWidth - 40, H = 170, top = 18, base = 140;
  const max = Math.max(10, ...days.map(d => (d.hours || 0) + 0.5));
  const y = h => top + (1 - h / max) * (base - top);
  const slot = W / days.length, bw = Math.min(14, slot * 0.56);
  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Sleep per night, last 14 days">
    <defs><pattern id="hatch2" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <line x1="0" y1="0" x2="0" y2="4" stroke="var(--ink)" stroke-width="1"/></pattern></defs>`;
  days.forEach((d, i) => {
    const cx = slot * i + slot / 2;
    if (d.hours) {
      const met = d.hours >= need - 0.25;
      s += `<rect x="${cx - bw / 2}" y="${y(d.hours)}" width="${bw}" height="${base - y(d.hours)}" fill="${met ? "var(--ink)" : "url(#hatch2)"}" stroke="var(--ink)" stroke-width="1.2"/>`;
    }
    s += `<text x="${cx}" y="${base + 20}" text-anchor="middle" font-size="11" fill="var(--ink-2)">${d.day.toLocaleDateString("en-GB", { weekday: "narrow" })}</text>`;
  });
  s += `<line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="var(--ink)" stroke-width="1.5"/>`;
  s += `<line x1="0" x2="${W}" y1="${y(need)}" y2="${y(need)}" stroke="var(--ink)" stroke-dasharray="5 4"/>`;
  s += `<rect x="0" y="${y(need) - 17}" width="66" height="15" fill="var(--paper)"/><text x="0" y="${y(need) - 5}" font-size="11" fill="var(--ink)">need ${fmtHours(need)}</text>`;
  return s + `</svg>`;
}

// ---------- wake-up consistency ----------
function wakeChart(wc) {
  const W = document.getElementById("view").clientWidth - 40;
  const pts = [...wc.points].sort((a, b) => a.day - b.day);
  const maxDev = Math.max(...pts.map(p => Math.abs(p.dev)));
  const R = Math.max(1.5, Math.ceil(maxDev * 2) / 2 + 0.5); // hours each side
  const L = 62, top = 8, row = 24, H = top + pts.length * row + 34;
  const x = dev => L + ((dev + R) / (2 * R)) * (W - L - 6);
  const axisY = top + pts.length * row + 4;
  const base = startOfDay(now());
  let s = `<svg class="wake" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Wake-up times of the last ${pts.length} mornings">`;
  s += `<rect x="${x(-0.5)}" y="${top - 4}" width="${x(0.5) - x(-0.5)}" height="${axisY - top + 4}" fill="var(--sun-soft)"/>`;
  s += `<line x1="${x(0)}" x2="${x(0)}" y1="${top - 4}" y2="${axisY}" stroke="var(--ink)" stroke-dasharray="3 3"/>`;
  pts.forEach((p, i) => {
    const cy = top + i * row + row / 2;
    s += `<line x1="${L}" x2="${W - 6}" y1="${cy}" y2="${cy}" stroke="var(--rule)"/>`;
    s += `<text x="0" y="${cy + 4}">${p.day.toLocaleDateString("en-GB", { weekday: "short", day: "numeric" })}</text>`;
    if (p.early) s += `<circle cx="${x(p.dev)}" cy="${cy}" r="9" fill="none" stroke="var(--alert)" stroke-width="1.5"/>`;
    s += `<circle cx="${x(p.dev)}" cy="${cy}" r="5" fill="${p.weekend ? "var(--paper)" : "var(--ink)"}" stroke="var(--ink)" stroke-width="1.6"/>`;
  });
  s += `<line x1="${L}" x2="${W - 6}" y1="${axisY}" y2="${axisY}" stroke="var(--ink)" stroke-width="1.5"/>`;
  for (let d = -R; d <= R + 1e-9; d += 0.5) {
    const major = Math.abs(d) < 1e-9 || Math.abs(Math.abs(d) - R) < 1e-9;
    s += `<line x1="${x(d)}" x2="${x(d)}" y1="${axisY}" y2="${axisY + (major ? 7 : 4)}" stroke="var(--ink)"/>`;
    if (major) s += `<text x="${x(d)}" y="${axisY + 21}" text-anchor="${d < 0 ? "start" : d > 0 ? "end" : "middle"}" ${d === 0 ? 'class="usual"' : ""}>${hm(atHour(base, wc.ref + d))}${d === 0 ? (wc.isTarget ? " target" : " usual") : ""}</text>`;
  }
  s += `</svg>`;
  s += `<p class="legend"><svg viewBox="0 0 12 12"><circle cx="6" cy="6" r="4.5" fill="var(--ink)" stroke="var(--ink)" stroke-width="1.5"/></svg>weekday
    <svg viewBox="0 0 12 12"><circle cx="6" cy="6" r="4.5" fill="var(--paper)" stroke="var(--ink)" stroke-width="1.5"/></svg>weekend
    <i class="band"></i>within 30 min${wc.early ? `
    <svg viewBox="0 0 12 12"><circle cx="6" cy="6" r="5" fill="none" stroke="var(--alert)" stroke-width="1.5"/></svg>woke early` : ""}</p>`;
  return s;
}

// ---------- views ----------
let tab = "today";

function topbar(right) {
  return `<div class="topbar"><span class="wordmark">Ebb</span><span class="date">${now().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</span>${right || ""}</div>`;
}
const logButton = `<button class="ink-btn" data-action="add">${ICON.plus}Log sleep</button>`;

function renderToday() {
  const t = now();
  const fc = currentForecast();
  fcCache = fc;
  const st = statusFor(fc, t.getTime(), false);
  const loggedToday = state.entries.some(e => sameDay(e.wake, t));
  const level = debtLevel(fc.debt);
  const mel = zoneOf(fc, "melatoninWindow");
  const last = mainSleep(t, state.entries) || state.entries.find(e => entryHours(e) >= 3);

  let h = topbar(logButton);
  h += `<div class="status"><h1 id="status-title">${st.title}</h1><p id="status-sub">${st.sub}</p></div>`;
  if (!loggedToday) {
    h += `<div class="prompt"><span><b>Last night isn't logged.</b> The curve assumes a usual night until you add it.</span>
      <button class="ink-btn ghost" data-action="add">Add</button></div>`;
  }
  h += `<div class="drawing" id="drawing">${drawDay(fc, t)}<span class="hint">${fc.sun ? '<span><i class="dark-key"></i>dark outside</span>' : "<span></span>"}<span>Drag to check any hour</span></span></div>`;

  // the day, as a schedule
  const usual = atHour(t, wakeHour());
  h += `<section class="section"><h2>Your day<span class="aside">woke ${hm(fc.wake)}${Math.abs(fc.wake - usual) > 20 * 60e3 ? `, ${state.settings.followLog ? "usually" : "target"} ${hm(usual)}` : ""}</span></h2><div class="ruled">`;
  const rows = fc.zones.map(z => ({ title: ZONES[z.kind].title, start: z.start, end: z.end,
    advice: z.kind === "grogginess" && fc.dimUntil
      ? "Sleep inertia is still wearing off. Water helps; keep lights low and leave hard decisions for later."
      : z.kind === "grogginess" && fc.lampUntil
      ? "Sleep inertia is still wearing off. Bright light and water help; leave hard decisions for later."
      : ZONES[z.kind].advice }));
  if (fc.dimUntil) rows.push({ act: true, title: "Keep lights dim", start: fc.wake, end: fc.dimUntil,
    hint: "up before your target time",
    advice: `You're up well before your target. Bright light this early pulls your body clock even earlier, so keep lights low until about ${hm(fc.dimUntil)}.` });
  if (fc.lampUntil) rows.push({ act: true, title: "Bright light indoors", start: fc.lampFrom || fc.wake, end: fc.lampUntil,
    hint: fc.sun && fc.sun.sunrise ? `still dark, sunrise ${hm(fc.sun.sunrise)}` : "the sun stays down today",
    advice: "It's still dark outside. Turn on bright lights or sit by a daylight lamp: light now tells your body clock the day has started." });
  if (fc.daylight) rows.push({ act: true, title: fc.daylight.late ? "Midday light" : "Daylight walk", start: fc.daylight.start, end: fc.daylight.end,
    hint: fc.daylight.late ? "the sun rises late, go out around midday" : fc.sun ? "outdoors from sunrise, any pace" : "outdoors, any pace",
    advice: fc.daylight.late
      ? "The sun comes up too late to help your morning. Get outside around midday, even when it's cloudy."
      : "Outdoor light in the first hours anchors your body clock and makes tonight's melatonin window more reliable. Even a cloudy sky is far brighter than indoor light." });
  if (fc.training) rows.push({ act: true, title: "Training window", start: fc.training.start, end: fc.training.end,
    hint: "strength, speed, hard sessions", advice: "Your body is at its warmest: strength, speed and hard sessions go best now." });
  rows.sort((a, b) => a.start - b.start || (a.act ? 1 : -1));
  const place = state.settings.place;
  if (fc.sun && place) {
    h += `<p class="lede">${fc.sun.polar === "night" ? `No sunrise today in ${esc(place.name)}.` : fc.sun.polar === "day" ? `The sun doesn't set today in ${esc(place.name)}.` : `Sunrise ${hm(fc.sun.sunrise)}, sunset ${hm(fc.sun.sunset)} in ${esc(place.name)}.`}</p>`;
  }
  const dimIcon = '<svg class="dimico" viewBox="0 0 20 10" aria-hidden="true"><path d="M3 5h14M1 8l4-6M15 8l4-6"/></svg>';
  for (const r of rows) {
    const isNow = t >= r.start && t < r.end, past = r.end <= t;
    const detail = isNow ? r.advice : r.act ? r.hint : "";
    h += `<div class="r ${isNow ? "now" : ""} ${past ? "past" : ""} ${r.act ? "act" : ""}">
      <span class="t">${hm(r.start)}–${hm(r.end)}</span>
      <span class="n">${r.act ? dimIcon : ""}${r.title}${detail ? `<small>${detail}</small>` : ""}</span>
      <span class="s">${isNow ? "now" : past ? "" : until(r.start)}</span></div>`;
  }
  h += `</div></section>`;

  // sleep debt
  h += `<section class="section"><h2>Sleep debt ${fmtHours(fc.debt)}<span class="aside">${level.title.toLowerCase()}</span></h2>
    ${scaleBar(fc.debt)}<p class="lede">${level.advice}</p></section>`;

  // tonight
  h += `<section class="section"><h2>Tonight</h2><div class="ruled kv">
    <div class="r"><span><i class="swatch" style="background:var(--sun)"></i>Last caffeine</span><span class="v">${hm(fc.caffeineCutoff)}</span></div>
    <div class="r"><span><i class="swatch" style="background:var(--ink)"></i>Finish hard training by</span><span class="v">${hm(fc.hardTrainingBy)}</span></div>
    ${mel ? `<div class="r"><span><i class="swatch" style="background:var(--night-mid)"></i>Melatonin window</span><span class="v">${hm(mel.start)}–${hm(mel.end)}</span></div>` : ""}
    <div class="r"><span><i class="swatch" style="background:var(--paper)"></i>In bed by</span><span class="v">${hm(fc.idealBedtime)}</span></div>
  </div><p class="lede">In bed by ${hm(fc.idealBedtime)} gives you ${fmtHours(state.settings.need)} before your usual wake-up.</p></section>`;

  if (last) {
    const diff = entryHours(last) - state.settings.need;
    h += `<section class="section"><h2>Last night ${fmtHours(entryHours(last))}<span class="aside">${hm(last.bed)}–${hm(last.wake)}</span></h2>
      <p class="lede">${Math.abs(diff) < 0.25 ? "Right on your need." : diff > 0 ? `${fmtHours(diff)} more than you need.` : `${fmtHours(-diff)} short of your ${fmtHours(state.settings.need)}.`}${last.earlyWake ? " Woke early and couldn't fall back asleep." : ""}</p></section>`;
  }
  return h;
}

function renderSleep() {
  const t = now();
  const days = dailySleep(state.entries, 14, t);
  const debt = sleepDebt(state.entries, state.settings.need, t);
  const logged = days.filter(d => d.hours);
  const avg = logged.length ? logged.reduce((s, d) => s + d.hours, 0) / logged.length : 0;
  const short = logged.filter(d => d.hours < state.settings.need - 0.25).length;
  const earlyCount = state.entries.filter(e => e.earlyWake && t - e.wake < 14 * 24 * HOUR).length;

  let h = topbar(logButton);
  h += `<h1 class="page-title">Sleep</h1>`;
  h += logged.length
    ? `<p class="lede">Averaging <b>${fmtHours(avg)}</b> over ${logged.length} nights, ${short} of them short${earlyCount ? `, ${earlyCount} with an early wake-up` : ""}. Sleep debt <b>${fmtHours(debt)}</b>.</p>`
    : `<p class="lede">No nights logged yet.</p>`;
  h += `<section class="section"><h2>Last 14 nights<span class="aside"><i class="swatch" style="background:var(--ink)"></i>enough <i class="swatch" style="background:repeating-linear-gradient(45deg,var(--ink) 0 1px,transparent 1px 4px);margin-left:6px"></i>short</span></h2>
    <div style="margin-top:12px">${nightsChart(days, state.settings.need)}</div></section>`;

  const wc = wakeConsistency(state.entries, t, 7, state.settings.followLog ? null : targetHour());
  if (wc) {
    const shift = wc.weekendShift;
    const off = wc.meanOffset;
    const offsetText = wc.isTarget && Math.abs(off) >= 20
      ? ` On average you get up ${fmtHours(Math.abs(off) / 60)} ${off < 0 ? "earlier" : "later"} than your ${hm(atHour(t, wc.ref))} target.` : "";
    const shiftText = shift != null && Math.abs(shift) >= 30
      ? ` At weekends you wake about ${fmtHours(Math.abs(shift) / 60)} ${shift > 0 ? "later" : "earlier"} than on weekdays.` : "";
    h += `<section class="section"><h2>Wake-up time ±${Math.round(wc.spread)} min<span class="aside">${wc.level.title.toLowerCase()}</span></h2>
      ${wakeChart(wc)}<p class="lede">${wc.level.advice}${offsetText}${shiftText}</p></section>`;
  } else {
    h += `<section class="section"><h2>Wake-up time</h2><p class="lede">Log at least 3 nights to see how steady your wake-up time is.</p></section>`;
  }

  h += `<section class="section"><h2>Log</h2><div>`;
  if (!state.entries.length) h += `<p class="empty">Tap “Log sleep” each morning. One entry is enough to start the forecast.</p>`;
  for (const e of state.entries) {
    const hrs = entryHours(e), diff = hrs - state.settings.need;
    const dots = e.quality ? `<span class="dots" aria-label="Rested ${e.quality} of 5">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= e.quality ? "on" : ""}"></i>`).join("")}</span>` : "<span></span>";
    h += `<button class="entry" data-edit="${esc(e.id)}">
      <span class="d">${e.wake.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}<small>${hm(e.bed)}–${hm(e.wake)}${e.earlyWake ? " · woke early" : ""}</small></span>
      ${dots}
      <span class="h">${fmtHours(hrs)}<small>${diff >= -0.25 ? "enough" : `${fmtHours(-diff)} short`}</small></span>
    </button>`;
  }
  h += `</div></section>`;
  h += `<p class="note">Debt compares each night with your need of ${fmtHours(state.settings.need)}. Recent nights count more, extra sleep pays it back, nights you didn't log are left out.</p>`;
  return h;
}

function renderSettings() {
  const s = state.settings;
  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  let h = topbar();
  h += `<h1 class="page-title">Settings</h1>`;
  if (!standalone && !DEMO) {
    h += `<p class="lede">To install: in Safari tap Share, then “Add to Home Screen”.</p>`;
  }

  h += `<section class="section"><h2>Sleep need</h2>
    <div class="row">Hours per night<div class="stepper">
      <button data-action="need-" aria-label="Less sleep need">${ICON.minus}</button><span class="val">${fmtHours(s.need)}</span><button data-action="need+" aria-label="More sleep need">${ICON.plus}</button>
    </div></div><p class="note">Most adults need 7–9 hours. Sleep debt is measured against this.</p></section>`;

  h += `<section class="section"><h2>Wake-up target</h2>
    <label class="row">Get up at<input type="time" data-setting="targetWake" value="${hm(atHour(now(), targetHour()))}"></label>
    <label class="row">Follow my sleep log instead<span class="switch"><input type="checkbox" data-setting="followLog" ${s.followLog ? "checked" : ""}><span></span></span></label>
    ${s.followLog ? `<div class="row">Detected wake time<span class="v">${hm(atHour(now(), wakeHour()))}</span></div>` : ""}
    <p class="note">Your rhythm, the melatonin window and bedtime follow this time, not single early or late mornings. The day's curve still starts when you actually wake. Getting up at the same time every day, weekends included, is the strongest lever for steadier sleep.</p></section>`;

  const p = s.place;
  const listed = p && PLACES.some(([n]) => n === p.name);
  h += `<section class="section"><h2>Location</h2>
    <label class="row">Place<select data-setting="place" aria-label="Place">
      <option value="" ${!p ? "selected" : ""}>Not set</option>
      ${p && !listed ? `<option value="custom" selected>${esc(p.name)}</option>` : ""}
      ${PLACES.map(([n]) => `<option value="${n}" ${p && p.name === n ? "selected" : ""}>${n}</option>`).join("")}
    </select></label>
    <button class="row action" data-action="locate">Use my current location</button>
    <p class="note" id="locate-note">Ebb uses your location only on this phone, to work out sunrise and sunset for the daylight advice. Times follow the phone's time zone, so pick the place you're in.</p></section>`;

  const th = s.theme || "auto";
  h += `<section class="section"><h2>Appearance</h2>
    <div class="seg theme" role="radiogroup" aria-label="Appearance">
      ${[["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]].map(([v, l]) =>
        `<button data-theme-pick="${v}" class="${th === v ? "on" : ""}" role="radio" aria-checked="${th === v}">${l}</button>`).join("")}
    </div>
    <p class="note">Auto follows your iPhone's light or dark setting.</p></section>`;

  h += `<section class="section"><h2>Data</h2>
    <button class="row action" data-action="export">Export backup</button>
    <button class="row action" data-action="import">Restore from backup</button>
    <button class="row danger" data-action="wipe">Delete all data</button>
    <p class="note">Everything stays on this phone, in Safari's storage. Clearing Safari's website data deletes it, so export a backup now and then.</p>
    <input type="file" id="import-file" accept="application/json,.json" hidden></section>`;

  h += `<section class="section"><h2>Compare</h2><a class="row action" href="v1/">Open version 1</a>
    <p class="note">The first design, kept for comparison. It shares your logged nights with this version.</p></section>`;

  h += `<section class="section"><h2>How it works</h2><p class="note">Sleep pressure builds while you're awake and drains while you sleep. A body-clock rhythm anchored to your usual wake time adds a late-morning peak, an afternoon dip and a second wind in the evening. Short nights and sleep debt lower the whole curve. The melatonin window opens about 15½ hours after your usual wake time. Estimates, not medical advice.</p></section>`;
  return h;
}

function render() {
  const view = document.getElementById("view");
  view.innerHTML = problemBanner() + (tab === "today" ? renderToday() : tab === "sleep" ? renderSleep() : renderSettings());
  document.querySelectorAll(".tab").forEach(b => {
    const on = b.dataset.tab === tab;
    b.classList.toggle("active", on);
    b.setAttribute("aria-current", on ? "page" : "false");
  });
  if (tab === "today") { placeMarker(now().getTime(), false); bindScrub(); }
}

// ---------- scrubbing the curve ----------
function bindScrub() {
  const hit = document.getElementById("scrub");
  const svg = document.getElementById("day");
  if (!hit || !svg) return;
  const toTime = ev => {
    const r = svg.getBoundingClientRect();
    const px = Math.min(Math.max(ev.clientX - r.left, geo.L), geo.R);
    return fcCache.start + ((px - geo.L) / (geo.R - geo.L)) * geo.span;
  };
  let active = false;
  const move = ev => {
    if (!active) return;
    const t = toTime(ev);
    placeMarker(t, true);
    setStatus(statusFor(fcCache, t, true));
  };
  hit.addEventListener("pointerdown", ev => { active = true; hit.setPointerCapture(ev.pointerId); move(ev); });
  hit.addEventListener("pointermove", move);
  const end = () => {
    if (!active) return;
    active = false;
    placeMarker(now().getTime(), false);
    setStatus(statusFor(fcCache, now().getTime(), false));
  };
  hit.addEventListener("pointerup", end);
  hit.addEventListener("pointercancel", end);
}

// ---------- add / edit sheet ----------
let sheet = null;
function roundedNow() { const t = now().getTime(); return new Date(Math.floor(t / 300e3) * 300e3); }
function defaultWake() { const n = roundedNow(); const usual = atHour(n, wakeHour()); return n - usual > 1.5 * HOUR ? usual : n; }

function openSheet(entry) {
  sheet = entry
    ? { id: entry.id, mode: "times", wake: new Date(entry.wake), bed: new Date(entry.bed), hours: Math.round(entryHours(entry) * 4) / 4, quality: entry.quality || 0,
        early: !!entry.earlyWake, earlyTouched: true }
    : (() => { const wake = defaultWake(); return { id: null, mode: "hours", wake, bed: new Date(wake - 7.5 * HOUR), hours: 7.5, quality: 0,
        early: suggestEarly(wake), earlyTouched: false }; })();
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
const sheetDuration = () => (sheet.wake - resolvedBed()) / HOUR;
const sheetValid = () => { const d = sheetDuration(); return d > 0.25 && d <= 18 && !isNaN(d); };
function sheetFoot() {
  if (sheet.mode === "hours") return `Asleep from about ${hm(resolvedBed())}`;
  return sheetValid() ? `Asleep for ${fmtHours(sheetDuration())}` : "Check the times";
}

function renderSheet() {
  const s = sheet;
  let h = `<div class="grab"></div><div class="bar">
    <button class="link" data-action="cancel">Cancel</button><h2 id="sheet-title">${s.id ? "Edit night" : "Last night"}</h2>
    <button class="ink-btn" data-action="save" ${sheetValid() ? "" : "disabled"}>Save</button></div>
    <div class="seg" role="tablist">
      <button data-mode="hours" class="${s.mode === "hours" ? "on" : ""}" role="tab" aria-selected="${s.mode === "hours"}">Hours slept</button>
      <button data-mode="times" class="${s.mode === "times" ? "on" : ""}" role="tab" aria-selected="${s.mode === "times"}">Bed &amp; wake times</button>
    </div>`;
  if (s.mode === "hours") {
    h += `<div class="amount" id="amount">${fmtHours(s.hours)}</div><div class="amount-sub" id="sheet-foot">${sheetFoot()}</div>
      <div class="ruler-input"><button class="round" data-action="hours-" aria-label="15 minutes less">${ICON.minus}</button>
      <input type="range" min="1" max="14" step="0.25" value="${s.hours}" data-field="hours" aria-label="Hours slept">
      <button class="round" data-action="hours+" aria-label="15 minutes more">${ICON.plus}</button></div>
      <label class="row">Woke up<input type="datetime-local" data-field="wake" value="${toLocalInput(s.wake)}"></label>`;
  } else {
    h += `<label class="row">Fell asleep<input type="datetime-local" data-field="bed" value="${toLocalInput(s.bed)}"></label>
      <label class="row">Woke up<input type="datetime-local" data-field="wake" value="${toLocalInput(s.wake)}"></label>
      <p class="note" id="sheet-foot">${sheetFoot()}</p>`;
  }
  h += `<label class="row">Woke too early, couldn't fall back asleep<span class="switch"><input type="checkbox" data-field="early" ${s.early ? "checked" : ""}><span></span></span></label>`;
  h += `<h3>How rested do you feel?<span>optional</span></h3>
    <div class="rate" role="radiogroup" aria-label="How rested, 1 to 5">${[1, 2, 3, 4, 5].map(i =>
      `<button data-star="${i}" class="${i === s.quality ? "on" : ""}" role="radio" aria-checked="${i === s.quality}">${i}</button>`).join("")}</div>`;
  if (s.id) h += `<button class="del" data-action="delete">Delete this night</button>`;
  document.getElementById("sheet").innerHTML = h;
}

function updateSheetLive() {
  const a = document.getElementById("amount"); if (a) a.textContent = fmtHours(sheet.hours);
  const f = document.getElementById("sheet-foot"); if (f) f.textContent = sheetFoot();
  const b = document.querySelector('.sheet [data-action="save"]'); if (b) b.disabled = !sheetValid();
}

function saveSheet() {
  if (!sheetValid()) return;
  const entry = { id: sheet.id || String(Date.now()), bed: resolvedBed(), wake: new Date(sheet.wake), quality: sheet.quality || null, earlyWake: sheet.early || undefined };
  const i = state.entries.findIndex(e => e.id === entry.id);
  if (i >= 0) state.entries[i] = entry; else state.entries.push(entry);
  save(); closeSheet(); render();
  if (!storageOK) window.scrollTo(0, 0);
}

// ---------- events ----------
document.getElementById("tabbar").addEventListener("click", ev => {
  const b = ev.target.closest(".tab");
  if (!b) return;
  tab = b.dataset.tab;
  history.replaceState(null, "", location.search + "#" + tab);
  render();
  window.scrollTo(0, 0);
});

document.getElementById("view").addEventListener("click", ev => {
  const edit = ev.target.closest("[data-edit]");
  if (edit) { const e = state.entries.find(x => x.id === edit.dataset.edit); if (e) openSheet(e); return; }
  const pick = ev.target.closest("[data-theme-pick]");
  if (pick) { state.settings.theme = pick.dataset.themePick; save(); applyTheme(); render(); return; }
  const a = ev.target.closest("[data-action]");
  if (!a) return;
  const s = state.settings;
  switch (a.dataset.action) {
    case "add": openSheet(null); break;
    case "need-": s.need = Math.max(5, s.need - 0.25); save(); render(); break;
    case "need+": s.need = Math.min(11, s.need + 0.25); save(); render(); break;
    case "export": exportData(); break;
    case "locate": locate(); break;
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
  if (key === "followLog") state.settings.followLog = el.checked;
  if (key === "targetWake" && el.value) { const [hh, mm] = el.value.split(":").map(Number); state.settings.targetWake = hh + mm / 60; }
  if (key === "manualWake" && el.value) { const [hh, mm] = el.value.split(":").map(Number); state.settings.manualWake = hh + mm / 60; }
  if (key === "place" && el.value !== "custom") {
    const hit = PLACES.find(([n]) => n === el.value);
    state.settings.place = hit ? { name: hit[0], lat: hit[1], lon: hit[2] } : null;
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
      if (confirm("Delete this night?")) { state.entries = state.entries.filter(e => e.id !== sheet.id); save(); closeSheet(); render(); }
      break;
  }
});
sheetEl.addEventListener("input", ev => {
  const f = ev.target.dataset.field;
  if (!f) return;
  if (f === "early") return;
  if (f === "hours") sheet.hours = parseFloat(ev.target.value);
  if ((f === "wake" || f === "bed") && ev.target.value) sheet[f] = new Date(ev.target.value);
  if (f === "wake" && !sheet.earlyTouched) {
    sheet.early = suggestEarly(sheet.wake);
    const box = sheetEl.querySelector('[data-field="early"]'); if (box) box.checked = sheet.early;
  }
  updateSheetLive();
});
sheetEl.addEventListener("change", ev => {
  if (ev.target.dataset.field === "early") { sheet.early = ev.target.checked; sheet.earlyTouched = true; }
});
document.getElementById("sheet-backdrop").addEventListener("click", ev => { if (ev.target.id === "sheet-backdrop") closeSheet(); });
document.addEventListener("keydown", ev => { if (ev.key === "Escape" && sheet) closeSheet(); });

// ---------- location ----------
function locate() {
  const note = document.getElementById("locate-note");
  if (!navigator.geolocation) { if (note) note.textContent = "This browser can't share a location. Pick a city instead."; return; }
  if (note) note.textContent = "Finding your location…";
  navigator.geolocation.getCurrentPosition(pos => {
    // one decimal (~10 km) is plenty for sun times and keeps the stored value coarse
    const lat = Math.round(pos.coords.latitude * 10) / 10, lon = Math.round(pos.coords.longitude * 10) / 10;
    state.settings.place = { name: `My location (${lat}, ${lon})`, lat, lon };
    save(); render();
  }, err => {
    if (note) note.textContent = err.code === 1
      ? "Location access was declined. Pick a city instead, or allow it in Settings › Privacy › Location Services › Safari."
      : "Couldn't get your location right now. Pick a city instead.";
  }, { maximumAge: 6 * 3600e3, timeout: 15000 });
}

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
    if (!Array.isArray(raw.entries)) throw new Error("this isn't an Ebb backup");
    state.settings = { ...defaults, ...raw.settings };
    state.entries = raw.entries.map(e => ({ ...e, bed: new Date(e.bed), wake: new Date(e.wake) }));
    save(); render();
    alert(`Restored ${state.entries.length} nights.`);
  }).catch(err => alert(`Couldn't restore: ${err.message}. Pick a file exported from Ebb.`));
}

// ---------- start ----------
if (!DEMO) storageOK = storageAvailable();
load();
applyTheme();
const initial = (location.hash || "").slice(1);
if (["today", "sleep", "settings"].includes(initial)) tab = initial;
render();
if (params.get("sheet")) openSheet(params.get("sheet") === "edit" ? state.entries[0] : null);
if (params.get("scrub")) {
  const t = new Date(params.get("scrub")).getTime();
  placeMarker(t, true); setStatus(statusFor(fcCache, t, true));
}
window.addEventListener("resize", () => { if (!sheet) render(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden && !sheet) render(); });
setInterval(() => { if (tab === "today" && !sheet) render(); }, 60e3);

if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
