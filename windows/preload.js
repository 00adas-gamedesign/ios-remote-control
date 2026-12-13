const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("screenView", {
  generateInviteQr: (url) => ipcRenderer.invoke("pairing:generate-qr", url),
  startLocalHost: () => ipcRenderer.invoke("local-host:start"),
  stopLocalHost: () => ipcRenderer.invoke("local-host:stop")
});
