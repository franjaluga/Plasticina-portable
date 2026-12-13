import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const requireDesdeAqui = createRequire(import.meta.url);
const Database = requireDesdeAqui('better-sqlite3');
const { createDatabase } = requireDesdeAqui('../electron/db/connection.cjs') as {
  createDatabase: (ruta?: string) => any;
};
const { createService } = requireDesdeAqui('../electron/db/service.cjs') as {
  createService: (db: any) => any;
};
const { migrateV2ToV3, migrateV3ToV4 } = requireDesdeAqui('../electron/db/migration.cjs') as {
  migrateV2ToV3: (db: any) => any;
  migrateV3ToV4: (db: any) => any;
};

function crearBaseV2(archivo: string, montoFraccionario = false) {
  const db = new Database(archivo);
  db.exec(`
    CREATE TABLE schema_meta (version INTEGER NOT NULL);
    INSERT INTO schema_meta (version) VALUES (2);
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
    INSERT INTO settings (key, value) VALUES ('working_year', '2025'), ('active_owner_id', '1');
    CREATE TABLE owners (
      id INTEGER PRIMARY KEY AUTOINCREMENT, rut TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 0, account_plan_type TEXT NOT NULL DEFAULT 'standard_pyme',
      start_month INTEGER NOT NULL DEFAULT 1, start_year INTEGER NOT NULL DEFAULT 2000);
    INSERT INTO owners (id, rut, name, is_active, start_month, start_year) VALUES
      (1, '12345678-5', 'Empresa Uno', 1, 1, 2025),
      (2, '87654321-0', 'Empresa Dos', 0, 1, 2025);
    CREATE TABLE entities (id INTEGER PRIMARY KEY AUTOINCREMENT, rut TEXT NOT NULL UNIQUE, name TEXT NOT NULL);
    INSERT INTO entities (id, rut, name) VALUES (1, '11111111-1', 'Proveedor Uno');
    CREATE TABLE document_types (
      id INTEGER PRIMARY KEY AUTOINCREMENT, doctype INTEGER NOT NULL UNIQUE, name TEXT NOT NULL);
    INSERT INTO document_types (id, doctype, name) VALUES
      (1, 33, 'Factura Electrónica'),
      (2, 56, 'Nota de Debito'),
      (3, 61, 'Nota de Credito'),
      (4, 111, 'Nota de Debito Exportacion'),
      (5, 112, 'Nota de Credito Exportacion');
    CREATE TABLE accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
      code TEXT NOT NULL, name TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('activo', 'pasivo', 'patrimonio', 'perdida', 'ganancia')),
      UNIQUE (owner_id, code));
    INSERT INTO accounts (owner_id, code, name, category) VALUES
      (1, '1010101', 'Caja', 'activo'),
      (1, '1010401', 'Clientes', 'activo'),
      (1, '1010802', 'IVA crédito fiscal', 'activo'),
      (1, '2010920', 'IVA débito fiscal', 'pasivo'),
      (1, '3010100', 'Capital', 'patrimonio'),
      (1, '4010110', 'Ingresos', 'ganancia'),
      (2, '4010110', 'Ingresos', 'ganancia');
    CREATE TABLE account_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, description TEXT);
    CREATE TABLE account_template_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      template_id INTEGER NOT NULL REFERENCES account_templates(id) ON DELETE CASCADE,
      code TEXT NOT NULL, name TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('activo', 'pasivo', 'patrimonio', 'perdida', 'ganancia')),
      UNIQUE (template_id, code));
    CREATE TABLE vc_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
      month_register INTEGER NOT NULL, year_register INTEGER NOT NULL,
      type_vc TEXT NOT NULL CHECK (type_vc IN ('V', 'C')),
      entity_id INTEGER NOT NULL REFERENCES entities(id),
      document_type_id INTEGER NOT NULL REFERENCES document_types(doctype),
      folio INTEGER NOT NULL, date TEXT NOT NULL, rut_ref TEXT, folio_ref INTEGER, td_ref INTEGER,
      date_centralize TEXT,
      net REAL NOT NULL DEFAULT 0, exempt REAL NOT NULL DEFAULT 0, vat_rec REAL NOT NULL DEFAULT 0,
      vat_no_rec REAL NOT NULL DEFAULT 0, plus_oth_tax REAL NOT NULL DEFAULT 0,
      minus_oth_tax REAL NOT NULL DEFAULT 0, total REAL NOT NULL DEFAULT 0,
      UNIQUE (entity_id, document_type_id, folio));
    CREATE TABLE journals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
      vc_document_id INTEGER REFERENCES vc_documents(id) ON DELETE CASCADE,
      ref_doc_payed INTEGER REFERENCES vc_documents(id) ON DELETE CASCADE,
      year INTEGER NOT NULL, entry_number INTEGER NOT NULL, date TEXT NOT NULL, description TEXT,
      total_debit REAL NOT NULL DEFAULT 0, total_credit REAL NOT NULL DEFAULT 0,
      is_balanced INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
      UNIQUE (owner_id, year, entry_number));
    CREATE TABLE journal_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      journal_id INTEGER NOT NULL REFERENCES journals(id) ON DELETE CASCADE,
      account_code TEXT NOT NULL, component_name TEXT NOT NULL DEFAULT 'manual',
      debit REAL NOT NULL DEFAULT 0, credit REAL NOT NULL DEFAULT 0, tax_base_override REAL,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE closing_adjustments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
      source_entry_id INTEGER NOT NULL UNIQUE,
      year INTEGER NOT NULL, date TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('a', 'b', 'c', 'd')),
      amount INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    INSERT INTO journals (id, owner_id, year, entry_number, date, description, total_debit, total_credit, created_at, updated_at)
      VALUES (1, 1, 2025, 1, '2025-03-31', 'Aporte', 1000, 1000, '2025-03-31T00:00:00', '2025-03-31T00:00:00');
    INSERT INTO journal_entries (id, journal_id, account_code, component_name, debit, credit, created_at, updated_at) VALUES
      (1, 1, '1010101', 'manual', 1000, 0, '2025-03-31T00:00:00', '2025-03-31T00:00:00'),
      (2, 1, '3010100', 'manual', 0, 1000, '2025-03-31T00:00:00', '2025-03-31T00:00:00');
    INSERT INTO closing_adjustments (owner_id, source_entry_id, year, date, kind, amount, created_at, updated_at)
      VALUES (1, 1, 2025, '2025-12-31', 'a', -500, '2025-12-31T00:00:00', '2025-12-31T00:00:00');
  `);
  db.prepare(`INSERT INTO vc_documents
    (owner_id, month_register, year_register, type_vc, entity_id, document_type_id, folio, date, net, exempt, vat_rec, vat_no_rec, plus_oth_tax, minus_oth_tax, total)
    VALUES (1, 3, 2025, 'V', 1, 33, 100, '2025-03-05', ?, 0, 19000, 0, 0, 0, 119000)`)
    .run(montoFraccionario ? 100000.5 : 100000);
  db.close();
}

describe('migración v2 a v7 y cierre de períodos', () => {
  let temporal: string;
  let bases: any[] = [];

  beforeEach(() => {
    temporal = fs.mkdtempSync(path.join(os.tmpdir(), 'plasticina-v4-'));
    bases = [];
  });

  afterEach(() => {
    bases.forEach((db) => { try { db.close(); } catch { void 0; } });
    fs.rmSync(temporal, { recursive: true, force: true });
  });

  const abrir = (archivo: string) => {
    const db = createDatabase(archivo);
    bases.push(db);
    return db;
  };

  it('migra una base v2 conservando datos, con respaldo previo y montos enteros', () => {
    const archivo = path.join(temporal, 'base.sqlite');
    crearBaseV2(archivo);
    const db = abrir(archivo);
    const version = db.prepare('SELECT version FROM schema_meta').get();
    expect(version.version).toBe(7);
    const documento = db.prepare('SELECT net, typeof(net) AS tipo FROM vc_documents').get();
    expect(documento.net).toBe(100000);
    expect(documento.tipo).toBe('integer');
    const ajuste = db.prepare('SELECT amount FROM closing_adjustments').get();
    expect(ajuste.amount).toBe(-500);
    const respaldos = fs.readdirSync(temporal).filter((name) => name.includes('.pre-v3-') && name.endsWith('.bak'));
    expect(respaldos.length).toBeGreaterThanOrEqual(1);
    const respaldosV4 = fs.readdirSync(temporal).filter((name) => name.includes('.pre-v4-') && name.endsWith('.bak'));
    expect(respaldosV4.length).toBeGreaterThanOrEqual(1);
    const respaldosV5 = fs.readdirSync(temporal).filter((name) => name.includes('.pre-v5-') && name.endsWith('.bak'));
    expect(respaldosV5.length).toBeGreaterThanOrEqual(1);
    const respaldosV6 = fs.readdirSync(temporal).filter((name) => name.includes('.pre-v6-') && name.endsWith('.bak'));
    expect(respaldosV6.length).toBeGreaterThanOrEqual(1);
    const respaldosV7 = fs.readdirSync(temporal).filter((name) => name.includes('.pre-v7-') && name.endsWith('.bak'));
    expect(respaldosV7.length).toBeGreaterThanOrEqual(1);
    expect(fs.readdirSync(temporal).some((name) => name.startsWith('base.sqlite.quarantine-'))).toBe(false);
    const nombres = Object.fromEntries(db.prepare('SELECT doctype, name FROM document_types').all()
      .map((row: any) => [row.doctype, row.name]));
    expect(nombres[56]).toBe('Nota de Débito Electrónica');
    expect(nombres[61]).toBe('Nota de Crédito Electrónica');
    expect(nombres[111]).toBe('Nota de Débito de Exportación');
    expect(nombres[112]).toBe('Nota de Crédito de Exportación');
  });

  it('migra v4 a v5 agregando tasa y limpiando los patrones antiguos', () => {
    const archivo = path.join(temporal, 'v4-patrones.sqlite');
    crearBaseV2(archivo);
    const v4 = new Database(archivo);
    migrateV2ToV3(v4);
    migrateV3ToV4(v4);
    expect(v4.prepare('SELECT version FROM schema_meta').get().version).toBe(4);
    const stamp = '2025-01-01T00:00:00';
    const insert = v4.prepare(`INSERT INTO tax_patterns
      (owner_id, pattern, label, account_code, applies_to, is_active, created_at, updated_at)
      VALUES (1, ?, ?, ?, 'C', 1, ?, ?)`);
    insert.run('24', 'Código 24 · ILA alcoholes (compra)', '1010810', stamp, stamp);
    insert.run('25', 'Código 25 · ILA alcoholes (compra)', '1010811', stamp, stamp);
    insert.run('99', 'Patrón propio', '1010804', stamp, stamp);
    v4.close();

    const db = abrir(archivo);
    expect(db.prepare('SELECT version FROM schema_meta').get().version).toBe(7);
    const columnas = db.prepare('PRAGMA table_info(tax_patterns)').all().map((row: any) => row.name);
    expect(columnas).toContain('rate_bp');
    const patrones = db.prepare('SELECT pattern, label, rate_bp FROM tax_patterns WHERE owner_id = 1').all();
    expect(patrones.some((row: any) => row.label === 'Código 24 · ILA alcoholes (compra)')).toBe(false);
    expect(patrones.some((row: any) => row.label === 'Código 25 · ILA alcoholes (compra)')).toBe(false);
    expect(patrones).toEqual(expect.arrayContaining([
      expect.objectContaining({ pattern: '99', label: 'Patrón propio', rate_bp: -1 }),
      expect.objectContaining({ pattern: '24', rate_bp: 3150 }),
      expect.objectContaining({ pattern: '24', rate_bp: 3200 }),
    ]));
    expect(fs.readdirSync(temporal).filter((name) => name.includes('.pre-v5-') && name.endsWith('.bak')).length)
      .toBeGreaterThanOrEqual(1);
  });

  it('aborta la migración si existen montos fraccionarios y deja la v2 intacta', () => {
    const archivo = path.join(temporal, 'fraccionaria.sqlite');
    crearBaseV2(archivo, true);
    expect(() => createDatabase(archivo)).toThrow(/decimales/);
    const db = new Database(archivo, { readonly: true });
    bases.push(db);
    expect(db.prepare('SELECT version FROM schema_meta').get().version).toBe(2);
    expect(db.prepare('SELECT COUNT(*) AS c FROM owners').get().c).toBe(2);
  });

  it('pone en cuarentena un archivo ilegible sin borrarlo', () => {
    const archivo = path.join(temporal, 'basura.sqlite');
    fs.writeFileSync(archivo, 'esto no es sqlite');
    const db = abrir(archivo);
    const servicio = createService(db);
    expect(servicio.getSnapshot().accounts.length).toBeGreaterThan(0);
    const cuarentena = fs.readdirSync(temporal).find((name) => name.startsWith('basura.sqlite.quarantine-'));
    expect(cuarentena).toBeTruthy();
    expect(fs.readFileSync(path.join(temporal, cuarentena as string), 'utf8')).toBe('esto no es sqlite');
  });

  it('permite el mismo folio en empresas distintas tras migrar', () => {
    const archivo = path.join(temporal, 'folio.sqlite');
    crearBaseV2(archivo);
    const db = abrir(archivo);
    const servicio = createService(db);
    servicio.activateOwner({ id: 2 });
    const creado = servicio.createDocument({
      monthRegister: 3, yearRegister: 2025, typeVc: 'V', rut: '11111111-1', entityName: 'Proveedor Uno',
      documentTypeId: 33, folio: 100, date: '2025-03-06', net: 50000, exempt: 0, vatRec: 9500,
      vatNoRec: 0, plusOthTax: 0, minusOthTax: 0, total: 59500,
    });
    expect(creado.documents.some((doc: any) => doc.ownerId === 2 && doc.folio === 100)).toBe(true);
  });

  it('cierre secuencial de períodos bloquea movimientos y permite pagar en mes abierto', () => {
    const archivo = path.join(temporal, 'periodos.sqlite');
    crearBaseV2(archivo);
    const db = abrir(archivo);
    const servicio = createService(db);

    servicio.postDocument({ id: 1, netAccount: '4010110' });
    expect(() => servicio.closePeriod({ year: 2025, month: 3 })).toThrow(/Primero debes cerrar el periodo 01\/2025/);
    servicio.closePeriod({ year: 2025, month: 1 });
    servicio.closePeriod({ year: 2025, month: 2 });
    servicio.closePeriod({ year: 2025, month: 3 });
    expect(() => servicio.closePeriod({ year: 2025, month: 3 })).toThrow(/ya está cerrado/);

    expect(() => servicio.createManualJournal({
      date: '2025-03-15',
      description: 'Bloqueado',
      entries: [
        { accountCode: '1010101', debit: 700, credit: 0 },
        { accountCode: '3010100', debit: 0, credit: 700 },
      ],
    })).toThrow(/está cerrado/);

    const pagado = servicio.recordPayment({
      documentId: 1, bankAccountCode: '1010101', amount: 1000, date: '2025-04-10',
    });
    expect(pagado.journals.some((journal: any) => journal.refDocPayed === 1)).toBe(true);

    servicio.reopenPeriod({ year: 2025, month: 3 });
    const asiento = servicio.createManualJournal({
      date: '2025-03-15',
      description: 'Permitido tras reapertura',
      entries: [
        { accountCode: '1010101', debit: 700, credit: 0 },
        { accountCode: '3010100', debit: 0, credit: 700 },
      ],
    });
    expect(asiento.journals.some((journal: any) => journal.date === '2025-03-15')).toBe(true);
    expect(asiento.periods.find((period: any) => period.month === 3)?.reopenedAt).not.toBeNull();
  });

  it('rechaza montos fraccionarios, pagos sin contabilizar y asientos con cuentas inexistentes', () => {
    const db = abrir(':memory:');
    const servicio = createService(db);
    const anio = servicio.getSnapshot().settings.workingYear;
    expect(() => servicio.createDocument({
      monthRegister: 1, yearRegister: anio, typeVc: 'V', rut: '11111111-1', entityName: 'Cliente',
      documentTypeId: 33, folio: 1, date: `${anio}-01-05`, net: 100.5, exempt: 0, vatRec: 0,
      vatNoRec: 0, plusOthTax: 0, minusOthTax: 0, total: 100.5,
    })).toThrow(/entero en pesos/);
    expect(() => servicio.createManualJournal({
      date: `${anio}-02-10`,
      description: 'Fraccionario',
      entries: [
        { accountCode: '1010101', debit: 100.5, credit: 0 },
        { accountCode: '3010100', debit: 0, credit: 100.5 },
      ],
    })).toThrow(/enteros en pesos/);
    expect(() => servicio.createManualJournal({
      date: `${anio}-02-10`,
      description: 'Cuenta inexistente',
      entries: [
        { accountCode: '9999999', debit: 100, credit: 0 },
        { accountCode: '3010100', debit: 0, credit: 100 },
      ],
    })).toThrow(/no existe para la empresa/);

    servicio.createDocument({
      monthRegister: 1, yearRegister: anio, typeVc: 'V', rut: '11111111-1', entityName: 'Cliente',
      documentTypeId: 33, folio: 7, date: `${anio}-01-05`, net: 100000, exempt: 0, vatRec: 19000,
      vatNoRec: 0, plusOthTax: 0, minusOthTax: 0, total: 119000,
    });
    const documento = servicio.getSnapshot().documents[0];
    expect(() => servicio.recordPayment({
      documentId: documento.id, bankAccountCode: '1010101', amount: 1000, date: `${anio}-02-01`,
    })).toThrow(/aún no ha sido contabilizado/);
  });

  it('contabiliza una nota de crédito de venta revirtiendo los lados', () => {
    const db = abrir(':memory:');
    const servicio = createService(db);
    const anio = servicio.getSnapshot().settings.workingYear;
    servicio.createDocument({
      monthRegister: 1, yearRegister: anio, typeVc: 'V', rut: '11111111-1', entityName: 'Cliente',
      documentTypeId: 61, folio: 9, date: `${anio}-01-05`, net: 100000, exempt: 0, vatRec: 19000,
      vatNoRec: 0, plusOthTax: 0, minusOthTax: 0, total: 119000,
    });
    const documento = servicio.getSnapshot().documents[0];
    servicio.postDocument({ id: documento.id, netAccount: '4010110' });
    const snap = servicio.getSnapshot();
    const journal = snap.journals.find((item: any) => item.vcDocumentId === documento.id);
    const entries = snap.journalEntries.filter((entry: any) => entry.journalId === journal.id);
    const total = entries.find((entry: any) => entry.componentName === 'total');
    const neto = entries.find((entry: any) => entry.componentName === 'net');
    expect(total.accountCode).toBe('1010401');
    expect(total.credit).toBe(119000);
    expect(neto.debit).toBe(100000);
  });

  it('prorratea la base imponible en pagos parciales del libro de caja', () => {
    const db = abrir(':memory:');
    const servicio = createService(db);
    const anio = servicio.getSnapshot().settings.workingYear;
    servicio.createDocument({
      monthRegister: 11, yearRegister: anio, typeVc: 'V', rut: '11111111-1', entityName: 'Cliente',
      documentTypeId: 33, folio: 21, date: `${anio}-11-05`, net: 100000, exempt: 0, vatRec: 19000,
      vatNoRec: 0, plusOthTax: 0, minusOthTax: 0, total: 119000,
    });
    const documento = servicio.getSnapshot().documents[0];
    servicio.postDocument({ id: documento.id, netAccount: '4010110' });
    servicio.recordPayment({
      documentId: documento.id, bankAccountCode: '1010101', amount: 59500, date: `${anio}-11-10`,
    });
    const texto = servicio.exportCsv({ kind: 'cash-book', params: { month: 11, year: anio } }) as string;
    expect(texto).toContain('59500;50000');
  });

  it('excluye el IVA de la base imponible en pagos parciales de un documento mixto', () => {
    const db = abrir(':memory:');
    const servicio = createService(db);
    const anio = servicio.getSnapshot().settings.workingYear;
    servicio.createDocument({
      monthRegister: 11, yearRegister: anio, typeVc: 'V', rut: '11111111-1', entityName: 'Cliente',
      documentTypeId: 33, folio: 22, date: `${anio}-11-05`, net: 100, exempt: 50, vatRec: 19,
      vatNoRec: 0, plusOthTax: 0, minusOthTax: 0, total: 169,
    });
    const documento = servicio.getSnapshot().documents[0];
    servicio.postDocument({ id: documento.id, netAccount: '4010110' });
    servicio.recordPayment({
      documentId: documento.id, bankAccountCode: '1010101', amount: 30, date: `${anio}-11-10`,
    });
    const parcial = servicio.exportCsv({ kind: 'cash-book', params: { month: 11, year: anio } }) as string;
    expect(parcial).toContain('30;27');

    servicio.recordPayment({
      documentId: documento.id, bankAccountCode: '1010101', amount: 139, date: `${anio}-11-11`,
    });
    const total = servicio.exportCsv({ kind: 'cash-book', params: { month: 11, year: anio } }) as string;
    expect(total).toContain('139;123');
    expect(total).toContain('169;0;169;150;0;150');
  });

  it('el respaldo JSON y SQLite conservan ajustes al cierre y períodos cerrados', () => {
    const db1 = abrir(':memory:');
    const servicio1 = createService(db1);
    const anio = servicio1.getSnapshot().settings.workingYear;
    servicio1.createManualJournal({
      date: `${anio}-11-10`,
      description: 'Gasto',
      entries: [
        { accountCode: '4010810', debit: 5000, credit: 0 },
        { accountCode: '1010101', debit: 0, credit: 5000 },
      ],
    });
    const entrada = servicio1.getSnapshot().journalEntries
      .find((entry: any) => entry.accountCode === '1010101' && entry.credit === 5000);
    servicio1.setCashBookTaxBaseExpanded({ entryId: entrada.id, taxBase: -5000, kind: 'a' });
    servicio1.closePeriod({ year: anio, month: servidorMesInicio(servicio1) });

    const json = servicio1.exportJson() as string;
    const db2 = abrir(':memory:');
    const servicio2 = createService(db2);
    servicio2.importJson({ text: json });
    const restauradoJson = servicio2.getSnapshot();
    expect(restauradoJson.closingAdjustments).toHaveLength(1);
    expect(restauradoJson.periods.length).toBeGreaterThanOrEqual(1);

    const bytes = servicio1.exportDatabaseBytes();
    const db3 = abrir(':memory:');
    const servicio3 = createService(db3);
    servicio3.importDatabaseBytes(bytes);
    const restauradoSqlite = servicio3.getSnapshot();
    expect(restauradoSqlite.closingAdjustments).toHaveLength(1);
    expect(restauradoSqlite.periods.length).toBeGreaterThanOrEqual(1);
  });
});

function servidorMesInicio(servicio: any): number {
  const snap = servicio.getSnapshot();
  const owner = snap.owners.find((item: any) => item.id === snap.settings.activeOwnerId);
  return owner ? owner.startMonth : 1;
}
