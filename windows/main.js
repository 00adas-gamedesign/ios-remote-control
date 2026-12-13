const { app, BrowserWindow, desktopCapturer, session, shell, dialog } = require("electron");
const path = require("node:path");

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 470,
    height: 680,
    minWidth: 380,
    minHeight: 560,
    title: "Screen View — Windows Host",
    backgroundColor: "#101522",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true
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
          title: "Choose a screen to share",
          message: `Screen or window ${selectedIndex + 1} of ${sources.length}:\n${source.name}`,
          detail: "Choose this source, inspect the next one, or cancel. Nothing is shared if you cancel.",
          buttons: ["Share this source", "Next source", "Cancel"],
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
