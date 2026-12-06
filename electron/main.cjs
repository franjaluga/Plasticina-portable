const { app, BrowserWindow, dialog, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { createDatabase } = require('./db/connection.cjs');
const { registerIpc } = require('./ipc/router.cjs');

const databasePath = path.join(app.getPath('userData'), 'plasticina.sqlite');
let mainWindow = null;
let dbReference = null;

function isAllowedNavigation(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'file:') return parsed.pathname.endsWith('/dist/index.html');
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    }
    return false;
  } catch {
    return false;
  }
}

function sweepStaleTempFiles() {
  const dir = path.join(app.getPath('userData'), 'plasticina-tmp');
  try {
    const now = Date.now();
    for (const name of fs.readdirSync(dir)) {
      if (!name.startsWith('plasticina-export-') && !name.startsWith('plasticina-import-')) continue;
      const full = path.join(dir, name);
      try {
        if (now - fs.statSync(full).mtimeMs > 24 * 60 * 60 * 1000) fs.unlinkSync(full);
      } catch {
        void 0;
      }
    }
  } catch {
    void 0;
  }
}

function guardWebContents(contents) {
  contents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:' || parsed.protocol === 'mailto:') {
        shell.openExternal(url).catch(() => {});
      }
    } catch {
      void 0;
    }
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigation(url)) event.preventDefault();
  });
  contents.on('will-redirect', (event, url) => {
    if (!isAllowedNavigation(url)) event.preventDefault();
  });
  if (app.isPackaged) {
    contents.on('before-input-event', (event, input) => {
      const devtoolsShortcut = input.key === 'F12'
        || (input.control && input.shift && ['i', 'j', 'c'].includes(String(input.key).toLowerCase()));
      if (devtoolsShortcut) event.preventDefault();
    });
  }
}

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
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      devTools: !app.isPackaged,
    },
  });
  mainWindow = window;

  window.loadFile(path.join(__dirname, '..', 'dist', 'index.html')).catch((error) => {
    console.error(error);
    dialog.showErrorBox(
      'No se pudo cargar la aplicación',
      'No se encontró la interfaz de la aplicación (dist/index.html). Reinstala Plasticina o contacta a soporte.',
    );
  });

  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null;
  });
}

app.on('web-contents-created', (_event, contents) => {
  guardWebContents(contents);
});

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    sweepStaleTempFiles();
    const db = createDatabase(databasePath);
    dbReference = db;
    registerIpc(db, () => mainWindow);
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
}

app.on('before-quit', () => {
  if (dbReference) {
    try { dbReference.close(); } catch { void 0; }
    dbReference = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
