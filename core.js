// All app state and rules. No Electron in here, so it can be tested on its own.
const THEMES = ['ivory', 'teal', 'tomato', 'mint', 'lilac'];
const WIDGET_SIZES = { small: [280, 150], medium: [340, 180], large: [430, 230] };

function defaults() {
  return {
    onboarded: false,
    task: null,               // { title, createdAt }
    parked: [],               // [{ id, text }]
    history: [],              // [{ title, completedAt }]
    timer: { duration: 25 * 60, remaining: 25 * 60, running: false, endsAt: null },
    reminders: { times: [], every: 0, lastIntervalAt: 0, fired: {} },
    settings: {
      theme: 'ivory', mode: 'light', widgetSize: 'medium', widgetVisible: false,
      widgetOnTop: true, notifications: true, sound: true
    },
    bounds: { main: null, widget: null },
    totalDone: 0,             // survives the 500-item history limit
    celebration: null         // { id, title }
  };
}

// Merge saved data over defaults so old or partial files still load.
function load(saved) {
  const d = defaults();
  if (!saved || typeof saved !== 'object') return d;
  const s = { ...d, ...saved };
  for (const k of ['timer', 'reminders', 'settings', 'bounds']) s[k] = { ...d[k], ...(saved[k] || {}) };
  if (!Array.isArray(s.parked)) s.parked = [];
  if (!Array.isArray(s.history)) s.history = [];
  s.celebration = null;
  s.totalDone = Math.max(Number(s.totalDone) || 0, s.history.length);
  return s;
}

const clean = (v) => String(v ?? '').trim().slice(0, 200);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function remaining(timer, now) {
  return timer.running ? Math.max(0, Math.ceil((timer.endsAt - now) / 1000)) : timer.remaining;
}

const freshTimer = (duration) => ({ duration, remaining: duration, running: false, endsAt: null });

function apply(s, action, p = {}, now = Date.now()) {
  switch (action) {
    case 'setTask': {
      const title = clean(p.title);
      if (!title) break;
      s.task = { title, createdAt: s.task?.createdAt ?? now };
      s.onboarded = true;
      s.celebration = null;
      break;
    }
    case 'complete': {
      if (!s.task) break;
      s.history.unshift({ title: s.task.title, completedAt: now });
      s.history = s.history.slice(0, 500);
      s.totalDone += 1;
      s.celebration = { id: newId(), title: s.task.title };
      s.task = null;
      s.timer = freshTimer(s.timer.duration);
      break;
    }
    case 'dismissCelebration': s.celebration = null; break;
    case 'park': {
      const text = clean(p.text);
      if (text) s.parked.push({ id: newId(), text });
      break;
    }
    case 'unpark': s.parked = s.parked.filter((x) => x.id !== p.id); break;
    case 'promote': {             // parked item becomes the one thing; old one gets parked
      const item = s.parked.find((x) => x.id === p.id);
      if (!item) break;
      s.parked = s.parked.filter((x) => x.id !== p.id);
      if (s.task) s.parked.push({ id: newId(), text: s.task.title });
      s.task = { title: item.text, createdAt: now };
      s.onboarded = true;
      break;
    }
    case 'clearHistory': s.history = []; s.totalDone = 0; break;
    case 'timerDuration': {
      const min = Math.round(Number(p.minutes));
      if (min >= 1 && min <= 600) s.timer = freshTimer(min * 60);
      break;
    }
    case 'timerToggle': {
      const t = s.timer;
      if (t.running) {
        t.remaining = remaining(t, now); t.running = false; t.endsAt = null;
      } else {
        if (t.remaining <= 0) t.remaining = t.duration;
        t.running = true; t.endsAt = now + t.remaining * 1000;
      }
      break;
    }
    case 'timerReset': s.timer = freshTimer(s.timer.duration); break;
    case 'addReminder': {
      if (/^([01]\d|2[0-3]):[0-5]\d$/.test(p.time) && !s.reminders.times.includes(p.time)) {
        s.reminders.times.push(p.time); s.reminders.times.sort();
        // A time that has already passed this minute waits for tomorrow.
        if (hhmm(now) === p.time) s.reminders.fired[p.time] = day(now);
      }
      break;
    }
    case 'removeReminder':
      s.reminders.times = s.reminders.times.filter((t) => t !== p.time);
      delete s.reminders.fired[p.time];
      break;
    case 'setEvery': {
      const m = Math.round(Number(p.minutes));
      if (m >= 0 && m <= 480) { s.reminders.every = m; s.reminders.lastIntervalAt = now; }
      break;
    }
    case 'setting': {
      const { key, value } = p;
      const ok = key === 'theme' ? THEMES.includes(value)
        : key === 'mode' ? ['light', 'dark'].includes(value)
        : key === 'widgetSize' ? Object.hasOwn(WIDGET_SIZES, value)
        : ['widgetVisible', 'widgetOnTop', 'notifications', 'sound'].includes(key) && typeof value === 'boolean';
      if (ok) s.settings[key] = value;
      break;
    }
  }
  return s;
}

const pad = (n) => String(n).padStart(2, '0');
const hhmm = (now) => { const d = new Date(now); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const day = (now) => new Date(now).toDateString();

// Call about once a second. Returns notifications to show.
function tick(s, now = Date.now()) {
  const notes = [];
  if (s.timer.running && remaining(s.timer, now) === 0) {
    s.timer = { ...s.timer, running: false, endsAt: null, remaining: 0 };
    notes.push({ title: "Time's up.", body: s.task ? `How is "${s.task.title}" going?` : 'Nice focus session.' });
  }
  const r = s.reminders;
  let due = false;
  const t = hhmm(now);
  if (r.times.includes(t) && r.fired[t] !== day(now)) { r.fired[t] = day(now); due = true; }
  if (r.every > 0 && now - r.lastIntervalAt >= r.every * 60000) { r.lastIntervalAt = now; due = true; }
  if (due && s.task) notes.push({ title: 'Psst. Just this.', body: s.task.title });
  return notes;
}

// Titles you earn: [things done, name]
const TITLES = [[0, 'Curious Starter'], [1, 'One-Thing Rookie'], [5, 'Tiny Finisher'], [15, 'Focus Goblin'],
  [30, 'Certified Tinkerer'], [60, 'Deep Work Wizard'], [120, 'Legend of Just This']];

// A streak is days in a row with at least one thing done. Today not being done yet doesn't break it.
function stats(s, now = Date.now()) {
  const days = new Set(s.history.map((h) => day(h.completedAt)));
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);       // noon, so daylight-saving shifts can't skip a day
  const today = s.history.filter((h) => day(h.completedAt) === day(now)).length;
  if (!today) d.setDate(d.getDate() - 1);
  let streak = 0;
  while (days.has(d.toDateString())) { streak++; d.setDate(d.getDate() - 1); }
  const i = TITLES.findLastIndex(([n]) => s.totalDone >= n);
  const next = TITLES[i + 1];
  return {
    today, streak, total: s.totalDone, title: TITLES[i][1],
    progress: next ? (s.totalDone - TITLES[i][0]) / (next[0] - TITLES[i][0]) : 1,
    toNext: next ? next[0] - s.totalDone : 0, nextTitle: next ? next[1] : null
  };
}

const api = { stats, THEMES, WIDGET_SIZES, defaults, load, apply, tick, remaining };
if (typeof module !== 'undefined') module.exports = api; else window.core = api;
