const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  getSettings:  ()     => ipcRenderer.invoke('get-settings'),
  saveSettings: (s)    => ipcRenderer.invoke('save-settings', s),
  pickQrFiles:  ()     => ipcRenderer.invoke('pick-qr-files'),
  pickLogo:     ()     => ipcRenderer.invoke('pick-logo'),
  saveQr:       (o)    => ipcRenderer.invoke('save-qr', o),
  readFile:     (p)    => ipcRenderer.invoke('read-file', p),
  decodeQr:     (p)    => ipcRenderer.invoke('decode-qr', p),
  resolveUrl:   (url)  => ipcRenderer.invoke('resolve-url', url),
  openExternal: (url)  => ipcRenderer.invoke('open-external', url),
});
