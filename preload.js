/* FollowMate preload bridge. contextIsolation is enforced by main.js. */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('followmateAPI', Object.freeze({
  loadData: () => ipcRenderer.invoke('data:load'),
  saveData: customers => ipcRenderer.invoke('data:save', customers),
  exportJSON: customers => ipcRenderer.invoke('export:json', customers),
  exportCSV: csvText => ipcRenderer.invoke('export:csv', csvText),
  importFile: () => ipcRenderer.invoke('import:file'),
  notify: (title, body) => ipcRenderer.invoke('notify', { title, body }),
  openBackups: () => ipcRenderer.invoke('backups:open'),
  onDailyCheck: callback => {
    if (typeof callback !== 'function') return () => {};
    const listener = () => callback();
    ipcRenderer.on('daily-check', listener);
    return () => ipcRenderer.removeListener('daily-check', listener);
  },
}));
