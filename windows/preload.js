const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("screenView", {
  generateInviteQr: (url) => ipcRenderer.invoke("pairing:generate-qr", url),
  startLocalHost: () => ipcRenderer.invoke("local-host:start"),
  stopLocalHost: () => ipcRenderer.invoke("local-host:stop"),
  minimizeWindow: () => ipcRenderer.invoke("window:minimize"),
  toggleMaximizeWindow: () => ipcRenderer.invoke("window:toggle-maximize"),
  closeWindow: () => ipcRenderer.invoke("window:close")
});
