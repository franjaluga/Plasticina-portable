const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('plasticina', {
  call: (method, payload) => ipcRenderer.invoke('plasticina:call', { method, payload }),
});
