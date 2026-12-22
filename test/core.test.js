const test = require('node:test');
const assert = require('node:assert');
const core = require('../core');
const at = (h, m, s = 0) => new Date(2026, 0, 5, h, m, s).getTime();

test('set, edit and complete the one thing', () => {
  const s = core.defaults();
  core.apply(s, 'setTask', { title: '  Ship it  ' }, 1000);
  core.apply(s, 'setTask', { title: 'Ship it today' }, 2000);
  assert.deepStrictEqual(s.task, { title: 'Ship it today', createdAt: 1000 });
  core.apply(s, 'setTask', { title: '   ' });
  assert.equal(s.task.title, 'Ship it today');
  core.apply(s, 'complete', {}, 3000);
  core.apply(s, 'complete', {}, 4000);
  assert.equal(s.task, null);
  assert.equal(s.history.length, 1);
  assert.equal(s.celebration.title, 'Ship it today');
});

test('timer starts, pauses, resumes, finishes and resets', () => {
  const s = core.defaults();
  core.apply(s, 'timerDuration', { minutes: 15 });
  core.apply(s, 'timerToggle', {}, 0);
  core.apply(s, 'timerToggle', {}, 60000);
  assert.equal(s.timer.remaining, 840);
  core.apply(s, 'timerToggle', {}, 500000);
  assert.equal(core.tick(s, 1339000).length, 0);
  assert.equal(core.tick(s, 1340000)[0].title, "Time's up.");
  assert.equal(s.timer.running, false);
  core.apply(s, 'timerReset');
  assert.equal(s.timer.remaining, 900);
  core.apply(s, 'timerDuration', { minutes: -3 });
  assert.equal(s.timer.duration, 900);
});

test('timed reminder fires once a day, interval repeats', () => {
  const s = core.defaults();
  core.apply(s, 'setTask', { title: 'x' });
  core.apply(s, 'addReminder', { time: '09:30' }, at(8, 0));
  core.apply(s, 'addReminder', { time: '99:99' });
  assert.deepStrictEqual(s.reminders.times, ['09:30']);
  assert.equal(core.tick(s, at(9, 30)).length, 1);
  assert.equal(core.tick(s, at(9, 30, 30)).length, 0);
  core.apply(s, 'setEvery', { minutes: 15 }, at(10, 0));
  assert.equal(core.tick(s, at(10, 14)).length, 0);
  assert.equal(core.tick(s, at(10, 15)).length, 1);
});

test('parking, promoting, settings and reload', () => {
  const s = core.defaults();
  core.apply(s, 'setTask', { title: 'A' });
  core.apply(s, 'park', { text: 'B' });
  core.apply(s, 'promote', { id: s.parked[0].id });
  assert.equal(s.task.title, 'B');
  assert.equal(s.parked[0].text, 'A');
  core.apply(s, 'setting', { key: 'theme', value: 'neon' });
  core.apply(s, 'setting', { key: 'theme', value: 'lilac' });
  const back = core.load(JSON.parse(JSON.stringify(s)));
  assert.equal(back.settings.theme, 'lilac');
  assert.equal(back.task.title, 'B');
  assert.deepStrictEqual(core.load('junk'), core.defaults());
});

test('streak and titles', () => {
  const s = core.defaults();
  const done = (date) => { core.apply(s, 'setTask', { title: 't' }); core.apply(s, 'complete', {}, date); };
  const d = (n) => new Date(2026, 0, n, 10).getTime();
  assert.equal(core.stats(s, d(5)).streak, 0);
  done(d(3)); done(d(4));
  assert.equal(core.stats(s, d(5)).streak, 2);   // today still open
  done(d(5)); done(d(5));
  const g = core.stats(s, d(5));
  assert.deepStrictEqual([g.streak, g.today, g.total, g.title, g.toNext], [3, 2, 4, 'One-Thing Rookie', 1]);
  assert.equal(core.stats(s, d(7)).streak, 0);
});
