'use strict';

const fs = require('node:fs');
const Database = require('better-sqlite3');
const { applySchema, validateSchema } = require('./schema.cjs');
const systemRepo = require('./repositories/system.cjs');

function removeDatabase(filePath) {
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    fs.rmSync(`${filePath}${suffix}`, { force: true });
  }
}

function isCompatible(filePath) {
  if (!fs.existsSync(filePath)) return false;
  let db = null;
  try {
    db = new Database(filePath, { readonly: true });
    return validateSchema(db);
  } catch {
    return false;
  } finally {
    if (db) db.close();
  }
}

function createDatabase(filePath) {
  const target = filePath || ':memory:';

  if (target !== ':memory:' && fs.existsSync(target) && !isCompatible(target)) {
    console.warn('Esquema de base incompatible; se recrea plasticina.sqlite');
    removeDatabase(target);
  }

  const db = new Database(target);
  applySchema(db);
  systemRepo.seedIfEmpty(db);
  return db;
}

module.exports = { createDatabase, isCompatible, removeDatabase };
