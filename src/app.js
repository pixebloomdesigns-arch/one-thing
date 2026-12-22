const $ = (id) => document.getElementById(id);
const send = (a, p) => window.api.send(a, p);
let state, offset = 0, editing = false, shownParty = null;
const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

function el(tag, text, attrs = {}) {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;   // textContent only: task text is never treated as HTML
  Object.assign(n, attrs);
  return n;
}

function renderTimer() {
  const t = state.timer;
  const left = t.running ? Math.max(0, Math.ceil((t.endsAt - (Date.now() + offset)) / 1000)) : t.remaining;
  $('clock').textContent = fmt(left);
  $('prog').style.strokeDashoffset = 326.73 * (1 - left / t.duration);
  const status = t.running ? 'focusing' : left === 0 ? "time's up" : left < t.duration ? 'paused' : 'ready';
  $('timerState').textContent = status;
  $('startBtn').textContent = t.running ? 'Pause' : status === 'paused' ? 'Resume' : 'Start';
}

const QUIPS = [
  'one thing. not eleven. i counted.',
  'that other idea? park it, bestie.',
  'your to-do list called. i hung up.',
  'water first. heroics second.',
  'done is cuter than perfect.',
  'no tab number 47. step away.',
  'tiny progress still counts.',
  "i'd help, but i'm just glasses."
];
const WINS = ['The task never stood a chance.', 'Filed under: nailed it.', 'Your future self says thanks.', 'Suspiciously productive.'];
let quip = -1;
function say(text) { $('quip').textContent = text; }
function poke() {
  quip = (quip + 1) % QUIPS.length;
  say(QUIPS[quip]);
  $('buddy').classList.remove('wiggle'); void $('buddy').offsetWidth; $('buddy').classList.add('wiggle');
}
function renderGame(g) {
  $('rank').textContent = g.title;
  $('xp').style.width = `${g.progress * 100}%`;
  $('nextRank').textContent = g.nextTitle ? `${g.toNext} more → ${g.nextTitle}` : 'top level. wow.';
  $('streak').textContent = g.streak;
}

function render(s) {
  state = s;
  offset = s.now - Date.now();
  document.documentElement.dataset.theme = s.settings.theme;
  document.documentElement.dataset.mode = s.settings.mode;
  $('welcome').hidden = s.onboarded;
  $('app').hidden = !s.onboarded;

  const showForm = editing || !s.task;
  $('taskForm').hidden = !showForm;
  $('taskView').hidden = showForm;
  $('cancelBtn').hidden = !s.task;
  $('taskTitle').textContent = s.task?.title ?? '';

  renderTimer();
  renderGame(s.stats);
  document.querySelectorAll('#presets button').forEach((b) => b.setAttribute('aria-pressed', s.timer.duration === b.dataset.min * 60));

  $('parkList').replaceChildren(...s.parked.map((item) => {
    const li = el('li');
    const up = el('button', 'Make it the one', { onclick: () => { editing = false; send('promote', { id: item.id }); } });
    const x = el('button', '✕', { onclick: () => send('unpark', { id: item.id }) });
    x.setAttribute('aria-label', `Remove ${item.text}`);
    li.append(el('span', item.text), up, x);
    return li;
  }));

  $('remindList').replaceChildren(...s.reminders.times.map((time) => {
    const b = el('button', `${time} ✕`, { onclick: () => send('removeReminder', { time }) });
    b.setAttribute('aria-label', `Remove ${time} reminder`);
    return b;
  }));
  $('every').value = String(s.reminders.every);

  $('historyList').replaceChildren(...(s.history.length ? s.history.slice(0, 50).map((h) => {
    const li = el('li');
    li.append(el('span', `✓ ${h.title}`), el('small', new Date(h.completedAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })));
    return li;
  }) : [el('li', 'Nothing yet. Your first one is waiting.')]));

  $('widgetBtn').textContent = s.settings.widgetVisible ? 'Hide widget' : 'Float it ↗';
  $('size').value = s.settings.widgetSize;
  document.querySelector('[data-mode][type=checkbox]').checked = s.settings.mode === 'dark';
  document.querySelectorAll('[data-key]').forEach((c) => { c.checked = s.settings[c.dataset.key]; });
  document.querySelectorAll('.swatch').forEach((b) => b.setAttribute('aria-pressed', b.dataset.t === s.settings.theme));
  party(s.celebration);
}

function party(c) {
  $('party').hidden = !c;
  $('app').inert = !!c;
  if (!c || c.id === shownParty) return;
  shownParty = c.id;
  if ($('settings').open) $('settings').close();
  $('partyTask').textContent = c.title;
  const g = state.stats;
  const win = WINS[g.total % WINS.length];
  $('partyReward').textContent = `${win} ${g.streak}-day streak · ${g.title}`;
  say(win.toLowerCase());
  const colours = ['#FF704F', '#B7E4D2', '#D7C5F2', '#F3EBDD'];
  $('confetti').replaceChildren(...Array.from({ length: 70 }, (_, i) => {
    const n = el('i');
    n.style.cssText = `left:${Math.random() * 100}%;background:${colours[i % 4]};animation-duration:${1.8 + Math.random() * 2}s;animation-delay:${Math.random() * .6}s`;
    return n;
  }));
  $('nextBtn').focus();
}

function edit(clear) {
  if (!state.onboarded) return $('welcomeInput').focus();
  if (state.celebration) send('dismissCelebration');
  editing = true;
  render(state);
  $('taskInput').value = clear ? '' : state.task?.title ?? '';
  $('taskInput').focus();
}
function openPark() { if (state.onboarded && !state.celebration) { $('parkInput').scrollIntoView({ block: 'center' }); $('parkInput').focus(); } }

function onSubmit(form, fn) { $(form).addEventListener('submit', (e) => { e.preventDefault(); fn(); }); }
onSubmit('welcomeForm', () => send('setTask', { title: $('welcomeInput').value }));
onSubmit('taskForm', () => {
  const title = $('taskInput').value.trim();
  if (!title) return;
  editing = false;
  send('setTask', { title });
});
onSubmit('parkForm', () => { send('park', { text: $('parkInput').value }); $('parkInput').value = ''; });
onSubmit('customForm', () => { send('timerDuration', { minutes: $('customMin').value }); $('customMin').value = ''; });
onSubmit('remindForm', () => { send('addReminder', { time: $('remindTime').value }); $('remindTime').value = ''; });

$('buddy').onclick = poke;
$('doneBtn').onclick = () => send('complete');
$('editBtn').onclick = () => edit(false);
$('replaceBtn').onclick = () => edit(true);
$('cancelBtn').onclick = () => { editing = false; render(state); };
$('startBtn').onclick = () => send('timerToggle');
$('resetBtn').onclick = () => send('timerReset');
document.querySelectorAll('#presets button').forEach((b) => { b.onclick = () => send('timerDuration', { minutes: +b.dataset.min }); });
$('every').onchange = (e) => send('setEvery', { minutes: +e.target.value });
$('nextBtn').onclick = () => { editing = false; send('dismissCelebration'); setTimeout(() => $('taskInput').focus(), 80); };
$('widgetBtn').onclick = () => send('setting', { key: 'widgetVisible', value: !state.settings.widgetVisible });
$('settingsBtn').onclick = () => $('settings').showModal();
$('closeBtn').onclick = () => $('settings').close();
$('testBtn').onclick = () => window.api.testNotification();
$('clearBtn').onclick = () => { if (confirm('Clear all completed history?')) send('clearHistory'); };
$('size').onchange = (e) => send('setting', { key: 'widgetSize', value: e.target.value });
document.querySelector('[data-mode][type=checkbox]').onchange = (e) => send('setting', { key: 'mode', value: e.target.checked ? 'dark' : 'light' });
document.querySelectorAll('[data-key]').forEach((c) => { c.onchange = () => send('setting', { key: c.dataset.key, value: c.checked }); });
[['ivory', '#F3EBDD'], ['teal', '#2F8F87'], ['tomato', '#FF704F'], ['mint', '#B7E4D2'], ['lilac', '#D7C5F2']].forEach(([t, colour]) => {
  const b = el('button', t, { className: 'swatch', type: 'button', onclick: () => send('setting', { key: 'theme', value: t }) });
  b.dataset.t = t; b.style.background = colour;
  $('themes').append(b);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && editing && state.task) { editing = false; return render(state); }
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.repeat) return;
  const run = { e: () => edit(false), p: () => send('timerToggle'), enter: () => send('complete'), k: openPark }[e.key.toLowerCase()];
  if (run && state.onboarded) { e.preventDefault(); run(); }
});

window.api.onState(render);
window.api.onCommand((c) => (c === 'edit' ? edit(false) : c === 'park' ? openPark() : null));
window.api.get().then((s) => { render(s); if (!s.onboarded) $('welcomeInput').focus(); });
setInterval(() => state && renderTimer(), 250);
