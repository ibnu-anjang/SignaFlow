const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kioskApi', {
  getState: () => ipcRenderer.invoke('kiosk:get-state'),
  saveSettings: (payload) => ipcRenderer.invoke('kiosk:save-settings', payload),
  clearCache: () => ipcRenderer.invoke('kiosk:clear-cache'),
  resetPairing: () => ipcRenderer.invoke('kiosk:reset-pairing'),
  openMediaFolder: () => ipcRenderer.invoke('kiosk:open-media-dir'),
  toggleFullscreen: () => ipcRenderer.invoke('kiosk:toggle-fullscreen'),
  reportPlaybackError: (msg) => ipcRenderer.invoke('kiosk:report-playback-error', msg),
  quitApp: () => ipcRenderer.invoke('kiosk:quit'),
  onStateUpdate: (cb) => ipcRenderer.on('kiosk:state', (_e, payload) => cb(payload)),
});
