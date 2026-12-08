import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const requireDesdeAqui = createRequire(import.meta.url);
const Database = requireDesdeAqui('better-sqlite3');
const { createDatabase } = requireDesdeAqui('../electron/db/connection.cjs') as {
  createDatabase: (ruta?: string) => any;
  isCompatible: (ruta: string) => boolean;
};
const { createService } = requireDesdeAqui('../electron/db/service.cjs') as {
  createService: (db: unknown) => {
    getSnapshot: () => any;
    createOwner: (payload: any) => any;
    setUtmYear: (payload: any) => any;
  };
};

describe('compatibilidad del esquema SQLite', () => {
  let temporal: string;

  beforeEach(() => {
    temporal = fs.mkdtempSync(path.join(os.tmpdir(), 'plasticina-esquema-'));
  });

  afterEach(() => {
    fs.rmSync(temporal, { recursive: true, force: true });
  });

  it('pone en cuarentena una base con esquema antiguo (sin borrarla) y siembra una limpia', () => {
    const archivo = path.join(temporal, 'antigua.sqlite');
    const antigua = new Database(archivo);
    antigua.exec(`
      CREATE TABLE schema_meta (version INTEGER NOT NULL);
      INSERT INTO schema_meta (version) VALUES (1);
      CREATE TABLE account_template_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL,
        name TEXT NOT NULL,
        category TEXT NOT NULL
      );
    `);
    antigua.close();

    const db = createDatabase(archivo);
    const instantanea = createService(db).getSnapshot();
    expect(instantanea.accounts).toHaveLength(161);
    expect(instantanea.templateItems).toHaveLength(161);
    db.close();
    const cuarentena = fs.readdirSync(temporal).find((name) => name.startsWith('antigua.sqlite.quarantine-'));
    expect(cuarentena).toBeTruthy();
  });

  it('conserva los datos de una base compatible', () => {
    const archivo = path.join(temporal, 'compatible.sqlite');
    const primera = createDatabase(archivo);
    const servicio = createService(primera);
    servicio.createOwner({
      rut: '12345678-9',
      name: 'Empresa Persistida',
      startMonth: 1,
      startYear: 2025,
    });
    primera.close();

    const segunda = createDatabase(archivo);
    const instantanea = createService(segunda).getSnapshot();
    expect(instantanea.owners.some((owner: any) => owner.name === 'Empresa Persistida')).toBe(true);
    segunda.close();
  });

  it('siembra las UTM 2026 sin sobrescribir valores personalizados', () => {
    const archivo = path.join(temporal, 'utm.sqlite');
    const primera = createDatabase(archivo);
    const servicio = createService(primera);
    expect(servicio.getSnapshot().settings.utmValues.utm_2026_01).toBe('69751');

    servicio.setUtmYear({ year: 2026, values: { 1: '70000' } });
    primera.prepare('UPDATE settings SET value = ? WHERE key = ?').run('70000.00', 'utm_2026_01');
    primera.close();

    const segunda = createDatabase(archivo);
    const instantanea = createService(segunda).getSnapshot();
    expect(instantanea.settings.utmValues.utm_2026_01).toBe('70000');
    expect(instantanea.settings.utmValues.utm_2026_02).toBeUndefined();
    segunda.close();
  });
});
