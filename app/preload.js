'use strict';
// What the window may ask of the app (nothing else of Node or Electron reaches the page).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('porter', {
  init: () => ipcRenderer.invoke('init'),
  chooseGameFolder: () => ipcRenderer.invoke('choose-game-folder'),
  chooseOutputFolder: () => ipcRenderer.invoke('choose-output-folder'),
  testPs4: host => ipcRenderer.invoke('test-ps4', host),
  start: job => ipcRenderer.invoke('start', job),
  openFolder: dir => ipcRenderer.invoke('open-folder', dir),
  onEvent: fn => ipcRenderer.on('event', (_e, m) => fn(m)),
});
