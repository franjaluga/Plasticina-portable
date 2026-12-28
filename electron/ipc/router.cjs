const { dialog, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const { createService } = require('../db/service.cjs');

const METHODS = [
  'getSnapshot',
  'convertContaRj',
  'setWorkingYear',
  'setEnabledModules',
  'setCountry',
  'setCashAccounts',
  'setCashBookRules',
  'setCashBookTaxBase',
  'setCashBookTaxBaseExpanded',
  'setUtmYear',
  'previewQuickJournal',
  'quickJournalOverview',
  'createQuickJournal',
  'regenerateQuickJournal',
  'deleteQuickJournal',
  'previewOpeningJournal',
  'createOpeningJournal',
  'updateClosingAdjustment',
  'deleteClosingAdjustment',
  'closePeriod',
  'reopenPeriod',
  'setNiifEsfMapping',
  'setNiifErrMapping',
  'createOwner',
  'updateOwner',
  'activateOwner',
  'deleteOwner',
  'createAccount',
  'updateAccount',
  'deleteAccount',
  'createTaxPattern',
  'updateTaxPattern',
  'deleteTaxPattern',
  'restoreTaxPatterns',
  'createDocument',
  'deleteDocument',
  'postDocument',
  'batchPostDocuments',
  'createManualJournal',
  'updateJournal',
  'updateManualJournal',
  'deleteJournal',
  'recordPayment',
  'batchRecordPayments',
  'createTemplate',
  'updateTemplate',
  'deleteTemplate',
  'createJournalShortcut',
  'updateJournalShortcut',
  'deleteJournalShortcut',
  'validateJournalShortcuts',
  'applyJournalShortcut',
  'previewImport',
  'validateImport',
  'confirmImport',
  'previewJournalImport',
  'validateJournalImport',
  'confirmJournalImport',
  'importGenericCsv',
  'exportCsv',
  'exportRows',
  'exportJson',
  'importJson',
  'reset',
  'saveDatabase',
  'loadDatabase',
];

function isTrustedSender(event, getWindow) {
  if (typeof getWindow !== 'function') return true;
  const win = getWindow();
  if (!win || !win.webContents) return true;
  if (event.sender !== win.webContents) return false;
  const frameUrl = event.senderFrame && event.senderFrame.url;
  if (!frameUrl) return true;
  try {
    const parsed = new URL(frameUrl);
    if (parsed.protocol === 'file:') return parsed.pathname.endsWith('/dist/index.html');
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    }
    return false;
  } catch {
    return false;
  }
}

function registerIpc(db, getWindow) {
  const service = createService(db);

  ipcMain.handle('plasticina:call', async (event, request) => {
    if (!isTrustedSender(event, getWindow)) {
      throw new Error('Solicitud IPC no autorizada.');
    }
    const method = request && request.method;
    const payload = request && request.payload ? request.payload : {};

    if (method === 'saveDatabase') {
      const result = await dialog.showSaveDialog({
        title: 'Exportar base de datos',
        defaultPath: 'plasticina.sqlite',
        filters: [{ name: 'SQLite', extensions: ['sqlite'] }],
      });
      if (result.canceled || !result.filePath) return 'cancelado';
      await fs.writeFile(result.filePath, service.exportDatabaseBytes());
      return result.filePath;
    }

    if (method === 'loadDatabase') {
      const result = await dialog.showOpenDialog({
        title: 'Importar base de datos',
        properties: ['openFile'],
        filters: [{ name: 'SQLite', extensions: ['sqlite', 'db'] }],
      });
      if (result.canceled || result.filePaths.length === 0) return service.getSnapshot();
      const confirmation = await dialog.showMessageBox({
        type: 'warning',
        title: 'Importar base de datos',
        message: 'La base de datos actual será reemplazada por la seleccionada.',
        detail: 'Antes de reemplazarla se guardará automáticamente una copia de seguridad de la base actual.',
        buttons: ['Cancelar', 'Importar'],
        defaultId: 0,
        cancelId: 0,
      });
      if (confirmation.response !== 1) return service.getSnapshot();
      const stats = await fs.stat(result.filePaths[0]);
      if (stats.size > 200 * 1024 * 1024) {
        throw new Error('El archivo de base de datos es demasiado grande para importar.');
      }
      const bytes = await fs.readFile(result.filePaths[0]);
      return service.importDatabaseBytes(bytes);
    }

    if (!METHODS.includes(method) || typeof service[method] !== 'function') {
      throw new Error(`Método no soportado: ${method}`);
    }

    return service[method](payload);
  });
}

module.exports = { METHODS, registerIpc };
