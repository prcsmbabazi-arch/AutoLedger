const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('autoledgerDesktop', {
  isDesktop: true,
  platform: process.platform,
  print: () => ipcRenderer.invoke('autoledger:print'),
});