// Ebb model: sleep debt and a two-process alertness forecast.
// Process S (sleep pressure) builds while awake and drains while asleep.
// Process C (circadian rhythm) is anchored to the usual wake time.
"use strict";

const HOUR = 3600e3;
const TAU_RISE = 18.2;   // hours
const TAU_DECAY = 4.2;   // hours
const STEP = 5 * 60e3;
const DEBT_NIGHTS = 14;

const ZONES = {
  grogginess: {
    title: "Grogginess", color: "var(--fog)", icon: "fog",
    advice: "Sleep inertia is still wearing off. Get daylight and water, and leave hard decisions for later.",
  },
  morningPeak: {
    title: "Morning peak", color: "var(--teal)", icon: "sun",
    advice: "Your sharpest stretch of the day. Put deep, focused work here.",
  },
  afternoonDip: {
    title: "Afternoon dip", color: "var(--accent)", icon: "cup",
    advice: "Energy sags. Good for routine tasks, a walk outside or a nap under 20 minutes.",
  },
  eveningPeak: {
    title: "Evening peak", color: "var(--teal)", icon: "haze",
    advice: "A second wind. Fine for exercise or creative work. Don't let it push your bedtime back.",
  },
  windDown: {
    title: "Wind-down", color: "var(--indigo)", icon: "sunset",
    advice: "Dim the lights, put screens away and keep things calm.",
  },
  melatoninWindow: {
    title: "Melatonin window", color: "var(--violet)", icon: "moon",
    advice: "Your body is primed for sleep. Going to bed now makes falling asleep easiest.",
  },
};

// ---------- date helpers ----------

function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}
function hourOfDay(d) { return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; }
function atHour(day, h) {
  h = ((h % 24) + 24) % 24;
  const x = startOfDay(day);
  const hh = Math.floor(h);
  x.setHours(hh, Math.round((h - hh) * 60), 0, 0);
  return x;
}

function entryHours(e) { return (e.wake - e.bed) / HOUR; }

// ---------- sun ----------

/**
 * Sunrise and sunset for the local calendar day of `day` at lat/lon (degrees, east positive).
 * Returns { sunrise, sunset } in ms, or { polar: "night" | "day" } when the sun doesn't cross the horizon.
 */
function sunTimes(day, lat, lon) {
  const rad = Math.PI / 180;
  const noon = startOfDay(day); noon.setHours(12);
  const jd = noon.getTime() / 86400000 + 2440587.5;
  const n = Math.round(jd - 2451545.0 + 0.0008);
  const jStar = n - lon / 360;
  const M = (357.5291 + 0.98560028 * jStar) % 360;
  const C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
  const lambda = (M + C + 180 + 102.9372) % 360;
  const jTransit = 2451545.0 + jStar + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * lambda * rad);
  const sinDec = Math.sin(lambda * rad) * Math.sin(23.4397 * rad);
  const cosDec = Math.cos(Math.asin(sinDec));
  const cosW = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * sinDec) / (Math.cos(lat * rad) * cosDec);
  if (cosW > 1) return { polar: "night" };
  if (cosW < -1) return { polar: "day" };
  const w = Math.acos(cosW) / rad;
  const toMs = j => (j - 2440587.5) * 86400000;
  return { sunrise: toMs(jTransit - w / 360), sunset: toMs(jTransit + w / 360) };
}

// ---------- body clock ----------

function mainSleep(day, entries) {
  let best = null;
  for (const e of entries) {
    if (sameDay(e.wake, day) && (!best || entryHours(e) > entryHours(best))) best = e;
  }
  return best;
}

/** Usual wake time (hour of day): circular mean of the last 7 main sleeps. */
function typicalWakeHour(entries, asOf, fallback) {
  const from = asOf - 21 * 24 * HOUR;
  const byDay = new Map();
  for (const e of entries) {
    if (e.wake > asOf || e.wake <= from || entryHours(e) < 3) continue;
    const key = startOfDay(e.wake).getTime();
    const cur = byDay.get(key);
    if (!cur || entryHours(e) > entryHours(cur)) byDay.set(key, e);
  }
  const recent = [...byDay.keys()].sort((a, b) => b - a).slice(0, 7).map(k => byDay.get(k));
  if (!recent.length) return fallback;
  let sx = 0, sy = 0;
  for (const e of recent) {
    const a = hourOfDay(e.wake) / 24 * 2 * Math.PI;
    sx += Math.cos(a); sy += Math.sin(a);
  }
  let mean = Math.atan2(sy, sx) / (2 * Math.PI) * 24;
  if (mean < 0) mean += 24;
  return mean;
}

// ---------- sleep debt ----------

/** Oldest first. hours = null when nothing was logged that day. */
function dailySleep(entries, days, asOf) {
  const today = startOfDay(asOf);
  const out = [];
  for (let k = days - 1; k >= 0; k--) {
    const day = addDays(today, -k);
    let slept = 0;
    for (const e of entries) if (sameDay(e.wake, day)) slept += entryHours(e);
    out.push({ day, hours: slept > 0 ? slept : null });
  }
  return out;
}

/** Weighted debt over the last 14 nights; recent nights count more, extra sleep pays back. */
function sleepDebt(entries, need, asOf) {
  const days = dailySleep(entries, DEBT_NIGHTS, asOf).reverse();
  let total = 0;
  days.forEach((d, i) => {
    if (d.hours == null) return;
    const w = 1 - i / DEBT_NIGHTS * 0.85;
    total += w * (need - d.hours);
  });
  return Math.max(0, total);
}

function debtLevel(h) {
  if (h < 2) return { title: "Low", color: "var(--teal)", advice: "You're well rested. Keep your schedule steady." };
  if (h < 5) return { title: "Moderate", color: "var(--accent)", advice: "Go to bed 30–60 minutes earlier for a few nights to pay it back." };
  return { title: "High", color: "var(--rose)", advice: "Expect lower energy. Prioritise sleep: earlier nights, short naps, less caffeine late." };
}

// ---------- forecast ----------

function circadian(x) {
  return 0.6 * Math.cos(2 * Math.PI * (x - 10.5) / 24) + 0.45 * Math.cos(4 * Math.PI * (x - 2.3) / 24);
}

function forecast(day, entries, need, wakeHour, place) {
  const dayStart = startOfDay(day);
  const habitualWake = atHour(dayStart, wakeHour);
  const main = mainSleep(dayStart, entries);
  const wake = main ? main.wake : habitualWake;

  const simStart = new Date(wake - 72 * HOUR);
  const intervals = entries
    .filter(e => e.wake > simStart - 12 * HOUR)
    .map(e => [e.bed.getTime(), e.wake.getTime()]);
  for (let k = 0; k <= 3; k++) {
    const d = addDays(dayStart, -k);
    if (!entries.some(e => sameDay(e.wake, d))) {
      const w = atHour(d, wakeHour).getTime();
      intervals.push([w - need * HOUR, w]);
    }
  }

  const debt = sleepDebt(entries, need, wake);
  const end = wake.getTime() + 19 * HOUR;
  const points = [];
  let s = 0.35;
  for (let t = simStart.getTime(); t <= end; t += STEP) {
    const asleep = intervals.some(([a, b]) => t >= a && t < b);
    if (asleep) s *= Math.exp(-(STEP / HOUR) / TAU_DECAY);
    else s = 1 - (1 - s) * Math.exp(-(STEP / HOUR) / TAU_RISE);
    if (t >= wake.getTime()) {
      const x = (t - habitualWake) / HOUR;
      const awake = (t - wake) / HOUR;
      const inertia = 0.4 * Math.exp(-awake / 0.9);
      const a = circadian(x) - 1.6 * s - inertia - 0.015 * Math.min(debt, 12);
      points.push({ t, e: Math.min(100, Math.max(0, (a + 1.2) / 1.15 * 100)) });
    }
  }

  // zones
  const melStart = habitualWake.getTime() + 15.5 * HOUR;
  const melEnd = melStart + HOUR;
  const windStart = melStart - 1.5 * HOUR;
  const w0 = wake.getTime();
  const grogEnd = w0 + (1.25 + Math.min(debt, 10) * 0.05) * HOUR;

  const slice = (a, b) => points.filter(p => { const h = (p.t - w0) / HOUR; return h >= a && h <= b; });
  function region(pts, peak, tol) {
    if (!pts.length) return null;
    let idx = 0;
    pts.forEach((p, i) => { if (peak ? p.e > pts[idx].e : p.e < pts[idx].e) idx = i; });
    const ref = pts[idx].e;
    const inside = p => peak ? p.e >= ref - tol : p.e <= ref + tol;
    let lo = idx, hi = idx;
    while (lo > 0 && inside(pts[lo - 1])) lo--;
    while (hi < pts.length - 1 && inside(pts[hi + 1])) hi++;
    return [pts[lo].t, pts[hi].t];
  }

  const zones = [];
  const add = (kind, a, b) => { if (b - a >= 15 * 60e3) zones.push({ kind, start: a, end: b }); };
  add("grogginess", w0, grogEnd);
  let cursor = grogEnd;
  let r = region(slice(1.5, 7), true, 6);
  if (r) { add("morningPeak", Math.max(r[0], cursor), r[1]); cursor = Math.max(cursor, r[1]); }
  r = region(slice(5, 11), false, 6);
  if (r) { add("afternoonDip", Math.max(r[0], cursor), Math.min(r[1], windStart)); cursor = Math.max(cursor, r[1]); }
  r = region(slice(9, 15), true, 6);
  if (r) add("eveningPeak", Math.max(r[0], cursor), Math.min(r[1], windStart));
  add("windDown", Math.max(windStart, grogEnd), melStart);
  add("melatoninWindow", Math.max(melStart, w0), melEnd);
  zones.sort((a, b) => a.start - b.start);

  const nextWake = habitualWake.getTime() + 24 * HOUR;
  const idealBedtime = nextWake - (need + 0.25) * HOUR;
  // Physical performance peaks with body temperature, roughly 8.5-12 h after the usual wake time.
  // Hard sessions should end well before the wind-down.
  const trainStart = habitualWake.getTime() + 8.5 * HOUR;
  const trainEnd = Math.min(habitualWake.getTime() + 12 * HOUR, windStart);
  return {
    wake: w0,
    start: points[0].t,
    end: points[points.length - 1].t,
    points,
    zones,
    debt,
    wakeIsLogged: !!main,
    idealBedtime,
    caffeineCutoff: melStart - 8 * HOUR,
    // Activity windows overlap the energy zones, so they live outside `zones`.
    training: trainEnd - trainStart >= 30 * 60e3 ? { start: trainStart, end: trainEnd } : null,
    ...morningLight(w0, dayStart, place, habitualWake.getTime()),
    hardTrainingBy: idealBedtime - 2 * HOUR,
  };
}

/**
 * How steady the wake-up time is: RMS deviation (minutes) of the last 7 main sleeps
 * from their circular mean, plus the weekend shift when both kinds of day are present.
 */
function wakeConsistency(entries, asOf, nights = 7, target = null) {
  const from = asOf - 21 * 24 * HOUR;
  const byDay = new Map();
  for (const e of entries) {
    if (e.wake > asOf || e.wake <= from || entryHours(e) < 3) continue;
    const key = startOfDay(e.wake).getTime();
    const cur = byDay.get(key);
    if (!cur || entryHours(e) > entryHours(cur)) byDay.set(key, e);
  }
  const recent = [...byDay.keys()].sort((a, b) => b - a).slice(0, nights).map(k => byDay.get(k));
  if (recent.length < 3) return null;
  const mean = typicalWakeHour(recent, asOf, 7);
  const ref = target == null ? mean : target; // deviations are measured from the target when one is set
  const points = recent.map(e => {
    const h = hourOfDay(e.wake);
    const dev = ((h - ref + 36) % 24) - 12; // hours, -12..12
    const dow = e.wake.getDay();
    return { day: startOfDay(e.wake), hour: h, dev, weekend: dow === 0 || dow === 6, early: !!e.earlyWake };
  });
  const spread = Math.sqrt(points.reduce((s, p) => s + p.dev * p.dev, 0) / points.length) * 60;
  const we = points.filter(p => p.weekend), wd = points.filter(p => !p.weekend);
  const avg = a => a.reduce((s, p) => s + p.dev, 0) / a.length;
  const weekendShift = we.length && wd.length ? (avg(we) - avg(wd)) * 60 : null;
  const meanOffset = avg(points) * 60;
  const isTarget = target != null;
  let level;
  if (spread <= 30) level = { title: isTarget ? "On target" : "Steady",
    advice: isTarget ? "You're getting up close to your target. Keep it, weekends included." : "Your body clock has a firm anchor. Keep it up, weekends included." };
  else if (spread <= 60) level = { title: isTarget ? "Near target" : "Fairly steady",
    advice: "Close. Getting up within 30 minutes of the same time every day makes the forecast and your evenings more reliable." };
  else level = { title: isTarget ? "Off target" : "Irregular",
    advice: isTarget ? "Many mornings are far from your target. Keep getting up at the target time, even after a bad night: that's what steadies sleep over the following weeks."
      : "Your wake-up time moves a lot, which shifts your whole rhythm. Pick one wake time and keep it within 30 minutes, weekends too." };
  return { mean, ref, isTarget, spread, meanOffset, points, weekendShift, level, early: points.filter(p => p.early).length };
}

/**
 * When to get outdoor light. Without a place: the first 90 minutes after waking.
 * With a place: from sunrise (or waking, if later); before sunrise, bright light indoors.
 */
function morningLight(wake, dayStart, place, habitualWake) {
  // Up well before the usual/target time: bright light this early would pull the clock even earlier,
  // so light advice starts shortly before the target and the time before it stays dim.
  const early = habitualWake != null && wake < habitualWake - 0.75 * HOUR;
  const from = early ? habitualWake - 0.5 * HOUR : wake;
  const base = { lampFrom: from, dimUntil: early ? from : null };
  if (!place) return { ...base, sun: null, daylight: { start: from, end: from + 1.5 * HOUR }, lampUntil: null };
  const sun = sunTimes(dayStart, place.lat, place.lon);
  if (sun.polar === "day") return { ...base, sun, daylight: { start: from, end: from + 1.5 * HOUR }, lampUntil: null };
  if (sun.polar === "night") return { ...base, sun, daylight: null, lampUntil: from + 1.5 * HOUR };
  const start = Math.max(from, sun.sunrise);
  if (start - from > 3 * HOUR || start >= sun.sunset) {
    // sun comes too late to anchor the morning: lamp after getting up, outdoors around midday
    const mid = (sun.sunrise + sun.sunset) / 2;
    return { ...base, sun, daylight: { start: mid - 0.5 * HOUR, end: mid + 0.5 * HOUR, late: true }, lampUntil: from + 1.5 * HOUR };
  }
  return {
    ...base,
    sun,
    daylight: { start, end: Math.min(start + HOUR, sun.sunset) },
    lampUntil: sun.sunrise > from + 10 * 60e3 ? sun.sunrise : null,
  };
}

function energyAt(fc, t) {
  if (t < fc.start || t > fc.end) return null;
  const i = Math.round((t - fc.start) / STEP);
  return fc.points[Math.min(Math.max(i, 0), fc.points.length - 1)].e;
}
function zoneAt(fc, t) { return fc.zones.find(z => t >= z.start && t < z.end) || null; }
function zoneOf(fc, kind) { return fc.zones.find(z => z.kind === kind) || null; }

function fmtHours(h) {
  const total = Math.round(h * 60);
  const hh = Math.floor(total / 60), mm = total % 60;
  if (hh === 0) return `${mm}m`;
  if (mm === 0) return `${hh}h`;
  return `${hh}h ${mm}m`;
}
