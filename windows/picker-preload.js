'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('deuaPicker', {
  daftar: () => ipcRenderer.invoke('deua:picker-list'),
  pilih: (id) => ipcRenderer.send('deua:picker-pick', id),
});
