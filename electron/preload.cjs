const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('autoledgerDesktop', {
  isDesktop: true,
  platform: process.platform,
});