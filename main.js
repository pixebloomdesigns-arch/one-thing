const { app, BrowserWindow, ipcMain, Notification, Tray, Menu, globalShortcut, screen, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');
const core = require('./core');

let state, main, widget, tray, file, saveTimer, quitting = false;

function read(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }

function saveNow() {
  clearTimeout(saveTimer); saveTimer = null;
  try {
    if (fs.existsSync(file) && read(file)) fs.copyFileSync(file, file + '.bak');
    fs.writeFileSync(file + '.tmp', JSON.stringify(state, null, 2));
    fs.renameSync(file + '.tmp', file);   // atomic: a crash can't leave half a file
  } catch (e) { console.error('Save failed:', e); }
}
const save = () => { if (!saveTimer) saveTimer = setTimeout(saveNow, 300); };

const snapshot = () => ({ ...state, stats: core.stats(state), now: Date.now() });
function broadcast() {
  for (const w of [main, widget]) if (w && !w.isDestroyed()) w.webContents.send('state', snapshot());
}

// Ignore saved positions that are now off screen (e.g. a monitor was unplugged).
function visibleBounds(b) {
  if (!b) return {};
  const onScreen = screen.getAllDisplays().some(({ workArea: a }) =>
    b.x < a.x + a.width - 40 && b.x + b.width > a.x + 40 && b.y >= a.y - 10 && b.y < a.y + a.height - 40);
  return onScreen ? b : { width: b.width, height: b.height };
}

function remember(win, key) {
  const store = () => { if (!win.isDestroyed() && !win.isMinimized()) { state.bounds[key] = win.getBounds(); save(); } };
  win.on('moved', store); win.on('resized', store); win.on('move', store); win.on('resize', store);
}

const webPreferences = { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true };
const icon = path.join(__dirname, 'assets', 'icon.png');

function harden(win) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

function createMain() {
  main = new BrowserWindow({
    width: 1040, height: 760, ...visibleBounds(state.bounds.main), minWidth: 420, minHeight: 560,
    title: 'ONE THING', icon, backgroundColor: '#F3EBDD', autoHideMenuBar: true, webPreferences
  });
  harden(main); remember(main, 'main');
  main.loadFile('src/index.html');
  main.on('close', (e) => { if (!quitting) { e.preventDefault(); main.hide(); } });
}

function showMain(view) {
  if (!main || main.isDestroyed()) createMain();
  if (main.isMinimized()) main.restore();
  main.show(); main.focus();
  if (view) {
    const send = () => main.webContents.send('command', view);
    main.webContents.isLoading() ? main.webContents.once('did-finish-load', send) : send();
  }
}

function syncWidget() {
  const { widgetVisible, widgetOnTop, widgetSize } = state.settings;
  if (!widgetVisible) { if (widget && !widget.isDestroyed()) widget.destroy(); widget = null; return; }
  if (!widget || widget.isDestroyed()) {
    const [width, height] = core.WIDGET_SIZES[widgetSize];
    const area = screen.getPrimaryDisplay().workArea;
    widget = new BrowserWindow({
      width, height, x: area.x + area.width - width - 24, y: area.y + 24,
      ...visibleBounds(state.bounds.widget),
      minWidth: 240, minHeight: 130, frame: false, resizable: true, maximizable: false, minimizable: false,
      fullscreenable: false, skipTaskbar: true, show: false, icon, backgroundColor: '#102B30', webPreferences
    });
    harden(widget); remember(widget, 'widget');
    widget.on('close', (e) => { if (!quitting) { e.preventDefault(); dispatch('setting', { key: 'widgetVisible', value: false }); } });
    widget.loadFile('src/widget.html');
    widget.once('ready-to-show', () => widget && widget.showInactive());
  }
  widget.setAlwaysOnTop(widgetOnTop, 'floating');
  widget.setVisibleOnAllWorkspaces(widgetOnTop, { visibleOnFullScreen: true });
}

function notify({ title, body }) {
  if (!state.settings.notifications || !Notification.isSupported()) return;
  const n = new Notification({ title, body, icon, silent: !state.settings.sound });
  n.on('click', () => showMain());
  n.show();
}

function dispatch(action, payload) {
  const before = state.settings.widgetSize;
  core.apply(state, action, payload);
  if (state.settings.widgetSize !== before && widget && !widget.isDestroyed()) {
    widget.setSize(...core.WIDGET_SIZES[state.settings.widgetSize]);
    state.bounds.widget = widget.getBounds();
  }
  syncWidget(); updateTray(); save(); broadcast();
}

function updateTray() {
  if (!tray) return;
  tray.setToolTip(state.task ? `ONE THING: ${state.task.title}` : 'ONE THING');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open ONE THING', click: () => showMain() },
    { label: state.settings.widgetVisible ? 'Hide widget' : 'Show widget',
      click: () => dispatch('setting', { key: 'widgetVisible', value: !state.settings.widgetVisible }) },
    { label: state.timer.running ? 'Pause timer' : 'Start timer', click: () => dispatch('timerToggle') },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() }
  ]));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => showMain());
  app.whenReady().then(() => {
    app.setAppUserModelId('com.shee.onething');   // needed for Windows notifications
    file = path.join(app.getPath('userData'), 'one-thing.json');
    state = core.load(read(file) || read(file + '.bak'));

    const fromOurPages = (e) => e.senderFrame && e.senderFrame.url.startsWith('file://');
    ipcMain.handle('get', (e) => (fromOurPages(e) ? snapshot() : null));
    ipcMain.on('action', (e, action, payload) => { if (fromOurPages(e)) dispatch(action, payload); });
    ipcMain.on('show-main', (e, view) => { if (fromOurPages(e)) showMain(view); });
    ipcMain.on('test-notification', (e) => { if (fromOurPages(e)) notify({ title: 'Psst. Just this.', body: state.task?.title || 'Notifications work.' }); });

    createMain();
    syncWidget();
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png')));
    tray.on('click', () => showMain());
    updateTray();

    // Shortcuts that work even when another app is in front.
    globalShortcut.register('CommandOrControl+Alt+E', () => showMain('edit'));
    globalShortcut.register('CommandOrControl+Alt+P', () => dispatch('timerToggle'));
    globalShortcut.register('CommandOrControl+Alt+D', () => dispatch('complete'));
    globalShortcut.register('CommandOrControl+Alt+K', () => showMain('park'));

    // The clock lives here, so it keeps going when windows are minimised or hidden.
    setInterval(() => {
      const before = JSON.stringify([state.timer.running, state.reminders]);
      const notes = core.tick(state);
      notes.forEach(notify);
      if (JSON.stringify([state.timer.running, state.reminders]) !== before) { save(); updateTray(); broadcast(); }
    }, 1000);
  });
  app.on('activate', () => app.isReady() && showMain());
  app.on('before-quit', () => { quitting = true; if (state) saveNow(); });
  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.on('window-all-closed', () => { /* stay in the tray */ });
}
