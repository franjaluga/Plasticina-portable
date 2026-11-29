const { app, BrowserWindow, dialog, shell } = require('electron');
const path = require('node:path');
const { createDatabase } = require('./db/connection.cjs');
const { registerIpc } = require('./ipc/router.cjs');

const databasePath = path.join(app.getPath('userData'), 'plasticina.sqlite');

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  window.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  window.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  const db = createDatabase(databasePath);
  registerIpc(db);
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}).catch((error) => {
  console.error(error);
  dialog.showErrorBox(
    'No se pudo iniciar Plasticina',
    error instanceof Error ? error.message : String(error),
  );
  app.quit();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
