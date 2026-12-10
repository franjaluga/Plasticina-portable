'use strict';

const fs = require('node:fs');
const Database = require('better-sqlite3');
const { applySchema, validateSchema, EXPECTED_VERSION } = require('./schema.cjs');
const migration = require('./migration.cjs');
const systemRepo = require('./repositories/system.cjs');

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function quarantineDatabase(filePath) {
  const suffix = `.quarantine-${stamp()}`;
  for (const side of ['', '-wal', '-shm', '-journal']) {
    const source = `${filePath}${side}`;
    if (fs.existsSync(source)) fs.renameSync(source, `${filePath}${suffix}${side}`);
  }
  return `${filePath}${suffix}`;
}

function freshDatabase(target) {
  const db = new Database(target);
  applySchema(db);
  systemRepo.seedIfEmpty(db);
  return db;
}

function isCompatible(filePath) {
  if (!filePath || filePath === ':memory:' || !fs.existsSync(filePath)) return false;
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

function verifyBackup(backupPath, before, expectedVersion) {
  let backup = null;
  try {
    backup = new Database(backupPath, { readonly: true });
    if (migration.readVersion(backup) !== expectedVersion) return false;
    if (!migration.integrityOk(backup)) return false;
    return migration.statesEqual(before, migration.tableState(backup));
  } catch {
    return false;
  } finally {
    if (backup) backup.close();
  }
}

function createDatabase(filePath) {
  const target = filePath || ':memory:';

  if (target === ':memory:' || !fs.existsSync(target)) {
    return freshDatabase(target);
  }

  let db = null;
  try {
    db = new Database(target);
  } catch {
    const quarantined = quarantineDatabase(target);
    console.warn(`Base de datos ilegible; se preservó en ${quarantined} y se crea una nueva.`);
    return freshDatabase(target);
  }

  try {
    let version = null;
    try {
      version = migration.readVersion(db);
    } catch {
      db.close();
      db = null;
      const quarantined = quarantineDatabase(target);
      console.warn(`Base de datos ilegible; se preservó en ${quarantined} y se crea una nueva.`);
      return freshDatabase(target);
    }
    if (version === EXPECTED_VERSION) {
      if (!validateSchema(db)) {
        db.close();
        db = null;
        const quarantined = quarantineDatabase(target);
        console.warn(`Esquema v4 inválido; se preservó en ${quarantined} y se crea una nueva.`);
        return freshDatabase(target);
      }
      applySchema(db);
      systemRepo.seedIfEmpty(db);
      return db;
    }

    if (version === 3) {
      const before = migration.tableState(db);
      const backupPath = `${target}.pre-v4-${stamp()}.bak`;
      db.prepare('VACUUM INTO ?').run(backupPath);
      try { fs.chmodSync(backupPath, 0o600); } catch { void 0; }
      if (!verifyBackup(backupPath, before, 3)) {
        db.close();
        db = null;
        throw new Error('No se pudo verificar la copia de seguridad previa a la migración. Tu base quedó intacta (versión 3).');
      }
      try {
        migration.migrateV3ToV4(db);
        applySchema(db);
        if (!validateSchema(db) || !migration.integrityOk(db)) {
          throw new Error('La validación posterior a la migración no fue satisfactoria.');
        }
        systemRepo.seedIfEmpty(db);
      } catch (error) {
        db.close();
        db = null;
        throw new Error(`La migración a v4 no se aplicó; tu base quedó intacta (versión 3). Detalle: ${error.message}`);
      }
      console.warn(`Base migrada a v4. Copia previa conservada en ${backupPath}`);
      return db;
    }

    if (version === 2) {
      const problems = migration.preflight(db);
      if (problems.length) {
        db.close();
        db = null;
        throw new Error(`No se puede migrar la base de datos. ${problems.join(' ')} Tu base quedó intacta (versión 2); haz una copia de seguridad antes de continuar.`);
      }
      const before = migration.tableState(db);
      const backupPath = `${target}.pre-v3-${stamp()}.bak`;
      db.prepare('VACUUM INTO ?').run(backupPath);
      try { fs.chmodSync(backupPath, 0o600); } catch { void 0; }
      if (!verifyBackup(backupPath, before, 2)) {
        db.close();
        db = null;
        throw new Error('No se pudo verificar la copia de seguridad previa a la migración. Tu base quedó intacta (versión 2).');
      }
      migration.migrateV2ToV3(db);
      const beforeV4 = migration.tableState(db);
      const backupV4Path = `${target}.pre-v4-${stamp()}.bak`;
      db.prepare('VACUUM INTO ?').run(backupV4Path);
      try { fs.chmodSync(backupV4Path, 0o600); } catch { void 0; }
      if (!verifyBackup(backupV4Path, beforeV4, 3)) {
        db.close();
        db = null;
        throw new Error('No se pudo verificar la copia de seguridad previa a la migración. Tu base quedó intacta (versión 3).');
      }
      migration.migrateV3ToV4(db);
      applySchema(db);
      if (!validateSchema(db) || !migration.integrityOk(db)) {
        throw new Error('La validación posterior a la migración no fue satisfactoria.');
      }
      systemRepo.seedIfEmpty(db);
      console.warn(`Base migrada a v4. Copias previas conservadas en ${backupPath} y ${backupV4Path}`);
      return db;
    }

    db.close();
    db = null;
    const quarantined = quarantineDatabase(target);
    console.warn(`Versión de esquema desconocida (${version === null ? 'ilegible' : version}); se preservó en ${quarantined} y se crea una nueva.`);
    return freshDatabase(target);
  } catch (error) {
    if (db) {
      try { db.close(); } catch { void 0; }
      db = null;
    }
    const message = error && error.message ? error.message : '';
    if (message.startsWith('No se puede migrar') || message.startsWith('No se pudo verificar') || message.includes('validación posterior') || message.startsWith('La migración a v4')) {
      throw error;
    }
    if (message.startsWith('La migración') || message.startsWith('Los totales') || message.startsWith('No se pudo actualizar')) {
      throw new Error(`La migración a v3 no se aplicó; tu base quedó intacta (versión 2). Detalle: ${message}`);
    }
    throw error;
  }
}


module.exports = { createDatabase, isCompatible, quarantineDatabase };
