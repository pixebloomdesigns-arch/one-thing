const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  get: () => ipcRenderer.invoke('get'),
  send: (action, payload) => ipcRenderer.send('action', action, payload),
  showMain: (view) => ipcRenderer.send('show-main', view),
  testNotification: () => ipcRenderer.send('test-notification'),
  onState: (fn) => ipcRenderer.on('state', (_e, s) => fn(s)),
  onCommand: (fn) => ipcRenderer.on('command', (_e, c) => fn(c))
});
