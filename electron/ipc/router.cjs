const { dialog, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const { createService } = require('../db/service.cjs');

const METHODS = [
  'getSnapshot',
  'setWorkingYear',
  'setCashAccounts',
  'setCashBookTaxBase',
  'setCashBookTaxBaseExpanded',
  'updateClosingAdjustment',
  'deleteClosingAdjustment',
  'setNiifEsfMapping',
  'setNiifErrMapping',
  'createOwner',
  'updateOwner',
  'activateOwner',
  'deleteOwner',
  'createAccount',
  'updateAccount',
  'deleteAccount',
  'createDocument',
  'deleteDocument',
  'postDocument',
  'batchPostDocuments',
  'createManualJournal',
  'updateJournal',
  'updateManualJournal',
  'deleteJournal',
  'recordPayment',
  'createTemplate',
  'updateTemplate',
  'deleteTemplate',
  'previewImport',
  'validateImport',
  'confirmImport',
  'importGenericCsv',
  'exportCsv',
  'exportJson',
  'importJson',
  'reset',
  'saveDatabase',
  'loadDatabase',
];

function registerIpc(db) {
  const service = createService(db);

  ipcMain.handle('plasticina:call', async (_event, request) => {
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
