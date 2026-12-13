const { app, BrowserWindow, desktopCapturer, session, shell, dialog, ipcMain, Menu, screen } = require("electron");
const path = require("node:path");
const QRCode = require("qrcode");
const { createLanServer, isPrivateIpv4 } = require("./lan-server.cjs");

let mainWindow;
let localHost;
let quittingAfterLocalShutdown = false;

function getWebRoot() {
  return app.isPackaged
    ? path.join(process.resourcesPath, "web")
    : path.join(__dirname, "..", "web");
}

async function startLocalHost() {
  if (localHost) return { port: localHost.port, addresses: localHost.addresses };
  const host = createLanServer({ webRoot: getWebRoot() });
  try {
    await host.start();
  } catch (error) {
    await host.stop();
    throw error;
  }
  localHost = host;
  return { port: host.port, addresses: host.addresses };
}

async function stopLocalHost() {
  const host = localHost;
  localHost = undefined;
  if (host) await host.stop();
}

function createWindow() {
  const { x, y, width: workAreaWidth, height: workAreaHeight } = screen.getPrimaryDisplay().workArea;
  const width = Math.min(1920, workAreaWidth);
  const height = Math.min(1080, workAreaHeight);
  mainWindow = new BrowserWindow({
    x: x + Math.round((workAreaWidth - width) / 2),
    y: y + Math.round((workAreaHeight - height) / 2),
    width,
    height,
    minWidth: Math.min(760, width),
    minHeight: Math.min(620, height),
    frame: false,
    title: "Screen View — Beta 0.1.2",
    backgroundColor: "#0a0e17",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, "preload.js")
    }
  });
  mainWindow.loadFile(path.join(__dirname, "index.html"));
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file://")) event.preventDefault();
  });
  mainWindow.on("closed", () => { mainWindow = undefined; });
  return mainWindow;
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  ipcMain.handle("pairing:generate-qr", async (event, inviteUrl) => {
    if (event.sender !== mainWindow?.webContents) throw new Error("Unauthorized QR generation request.");
    if (typeof inviteUrl !== "string" || inviteUrl.length > 2048) throw new Error("Invalid invite URL.");
    const parsedUrl = new URL(inviteUrl);
    const hostedHttps = parsedUrl.protocol === "https:";
    const localHttp = parsedUrl.protocol === "http:" && isPrivateIpv4(parsedUrl.hostname);
    if ((!hostedHttps && !localHttp) || parsedUrl.username || parsedUrl.password) {
      throw new Error("Invite links must use HTTPS or a private LAN address.");
    }
    return QRCode.toDataURL(inviteUrl, {
      errorCorrectionLevel: "M",
      margin: 2,
      width: 224,
      color: { dark: "#111827", light: "#f7f8fc" }
    });
  });
  ipcMain.handle("local-host:start", async (event) => {
    if (event.sender !== mainWindow?.webContents) throw new Error("Unauthorized local host request.");
    return startLocalHost();
  });
  ipcMain.handle("local-host:stop", async (event) => {
    if (event.sender !== mainWindow?.webContents) throw new Error("Unauthorized local host request.");
    await stopLocalHost();
  });
  ipcMain.handle("window:minimize", (event) => {
    if (event.sender !== mainWindow?.webContents) throw new Error("Unauthorized window control request.");
    mainWindow.minimize();
  });
  ipcMain.handle("window:toggle-maximize", (event) => {
    if (event.sender !== mainWindow?.webContents) throw new Error("Unauthorized window control request.");
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
    return mainWindow.isMaximized();
  });
  ipcMain.handle("window:close", (event) => {
    if (event.sender !== mainWindow?.webContents) throw new Error("Unauthorized window control request.");
    mainWindow.close();
  });

  const ses = session.defaultSession;
  ses.setDisplayMediaRequestHandler(async (request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ["screen", "window"] });
      if (sources.length === 0) {
        callback({});
        return;
      }

      let selectedIndex = 0;
      while (true) {
        const source = sources[selectedIndex];
        const { response } = await dialog.showMessageBox(mainWindow, {
          type: "info",
          title: "Wybierz ekran do udostępnienia",
          message: `Ekran lub okno ${selectedIndex + 1} z ${sources.length}:\n${source.name}`,
          detail: "Udostępnij wybrane źródło, sprawdź następne albo anuluj. Po anulowaniu obraz nie będzie udostępniany.",
          buttons: ["Udostępnij ten ekran", "Następny ekran", "Anuluj"],
          defaultId: 0,
          cancelId: 2,
          noLink: true
        });
        if (response === 0) {
          callback({ video: source });
          return;
        }
        if (response === 2 || response < 0) {
          callback({});
          return;
        }
        selectedIndex = (selectedIndex + 1) % sources.length;
      }
    } catch (error) {
      console.error("Could not open the Windows screen chooser:", error);
      callback({});
    }
  });

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow();
  });
}).catch((error) => {
  console.error("Windows host failed to initialize:", error);
  app.quit();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", (event) => {
  if (!localHost || quittingAfterLocalShutdown) return;
  event.preventDefault();
  quittingAfterLocalShutdown = true;
  void stopLocalHost().then(() => app.quit()).catch((error) => {
    console.error("Could not stop the local sharing server:", error);
    app.quit();
  });
});
