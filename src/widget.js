const $ = (id) => document.getElementById(id);
let state, offset = 0;
const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
function timer() {
  const t = state.timer;
  const left = t.running ? Math.max(0, Math.ceil((t.endsAt - (Date.now() + offset)) / 1000)) : t.remaining;
  $('clock').textContent = fmt(left);
  $('bar').style.width = `${100 * (1 - left / t.duration)}%`;
  $('toggle').textContent = t.running ? 'Pause' : left > 0 && left < t.duration ? 'Resume' : 'Start';
}
function render(s) {
  state = s; offset = s.now - Date.now();
  document.documentElement.dataset.theme = s.settings.theme;
  document.documentElement.dataset.mode = s.settings.mode;
  $('title').textContent = s.task?.title ?? (s.celebration ? 'Look at you. One thing done.' : 'Pick your one thing →');
  $('done').disabled = !s.task;
  $('label').textContent = `${s.task ? 'just this' : 'all clear'}${s.stats.streak ? ` · ${s.stats.streak}-day streak` : ''}`;
  timer();
}
$('done').onclick = () => window.api.send('complete');
$('toggle').onclick = () => window.api.send('timerToggle');
$('hide').onclick = () => window.api.send('setting', { key: 'widgetVisible', value: false });
$('open').onclick = () => window.api.showMain();
$('title').onclick = () => window.api.showMain('edit');
window.api.onState(render);
window.api.get().then(render);
setInterval(() => state && timer(), 250);
