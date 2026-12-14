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
        console.warn(`Esquema v${EXPECTED_VERSION} inválido; se preservó en ${quarantined} y se crea una nueva.`);
        return freshDatabase(target);
      }
      applySchema(db);
      systemRepo.seedIfEmpty(db);
      return db;
    }

    const migrateWithBackup = (fromVersion, migrate) => {
      const before = migration.tableState(db);
      const backupPath = `${target}.pre-v${fromVersion + 1}-${stamp()}.bak`;
      db.prepare('VACUUM INTO ?').run(backupPath);
      try { fs.chmodSync(backupPath, 0o600); } catch { void 0; }
      if (!verifyBackup(backupPath, before, fromVersion)) {
        throw new Error(`No se pudo verificar la copia de seguridad previa a la migración (v${fromVersion}→v${fromVersion + 1}).`);
      }
      migrate();
      return { backupPath };
    };

    const finishMigration = (backups) => {
      applySchema(db);
      if (!validateSchema(db) || !migration.integrityOk(db)) {
        throw new Error('La validación posterior a la migración no fue satisfactoria.');
      }
      systemRepo.seedIfEmpty(db);
      const paths = backups.map((backup) => backup.backupPath);
      console.warn(`Base migrada a v${EXPECTED_VERSION}. Copia(s) previa(s) conservada(s) en ${paths.join(', ')}`);
      return db;
    };

    if (version === 7) {
      return finishMigration([migrateWithBackup(7, () => migration.migrateV7ToV8(db))]);
    }

    if (version === 6) {
      return finishMigration([
        migrateWithBackup(6, () => migration.migrateV6ToV7(db)),
        migrateWithBackup(7, () => migration.migrateV7ToV8(db)),
      ]);
    }

    if (version === 5) {
      return finishMigration([
        migrateWithBackup(5, () => migration.migrateV5ToV6(db)),
        migrateWithBackup(6, () => migration.migrateV6ToV7(db)),
        migrateWithBackup(7, () => migration.migrateV7ToV8(db)),
      ]);
    }

    if (version === 4) {
      return finishMigration([
        migrateWithBackup(4, () => migration.migrateV4ToV5(db)),
        migrateWithBackup(5, () => migration.migrateV5ToV6(db)),
        migrateWithBackup(6, () => migration.migrateV6ToV7(db)),
        migrateWithBackup(7, () => migration.migrateV7ToV8(db)),
      ]);
    }

    if (version === 3) {
      return finishMigration([
        migrateWithBackup(3, () => migration.migrateV3ToV4(db)),
        migrateWithBackup(4, () => migration.migrateV4ToV5(db)),
        migrateWithBackup(5, () => migration.migrateV5ToV6(db)),
        migrateWithBackup(6, () => migration.migrateV6ToV7(db)),
        migrateWithBackup(7, () => migration.migrateV7ToV8(db)),
      ]);
    }

    if (version === 2) {
      const problems = migration.preflight(db);
      if (problems.length) {
        throw new Error(`No se puede migrar la base de datos. ${problems.join(' ')} Tu base quedó intacta (versión 2); haz una copia de seguridad antes de continuar.`);
      }
      return finishMigration([
        migrateWithBackup(2, () => migration.migrateV2ToV3(db)),
        migrateWithBackup(3, () => migration.migrateV3ToV4(db)),
        migrateWithBackup(4, () => migration.migrateV4ToV5(db)),
        migrateWithBackup(5, () => migration.migrateV5ToV6(db)),
        migrateWithBackup(6, () => migration.migrateV6ToV7(db)),
        migrateWithBackup(7, () => migration.migrateV7ToV8(db)),
      ]);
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
    throw error;
  }
}

module.exports = { createDatabase, isCompatible, quarantineDatabase };
