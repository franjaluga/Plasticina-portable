'use strict';

const { MONEY_COLUMNS } = require('./schema.cjs');

const TABLES_TO_REBUILD = ['vc_documents', 'journals', 'journal_entries', 'closing_adjustments'];

const NEW_TABLES = {
  vc_documents: `CREATE TABLE vc_documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    month_register INTEGER NOT NULL,
    year_register INTEGER NOT NULL,
    type_vc TEXT NOT NULL CHECK (type_vc IN ('V', 'C')),
    entity_id INTEGER NOT NULL REFERENCES entities(id),
    document_type_id INTEGER NOT NULL REFERENCES document_types(doctype),
    folio INTEGER NOT NULL,
    date TEXT NOT NULL,
    rut_ref TEXT,
    folio_ref INTEGER,
    td_ref INTEGER,
    date_centralize TEXT,
    net INTEGER NOT NULL DEFAULT 0 CHECK (net = CAST(net AS INTEGER)),
    exempt INTEGER NOT NULL DEFAULT 0 CHECK (exempt = CAST(exempt AS INTEGER)),
    vat_rec INTEGER NOT NULL DEFAULT 0 CHECK (vat_rec = CAST(vat_rec AS INTEGER)),
    vat_no_rec INTEGER NOT NULL DEFAULT 0 CHECK (vat_no_rec = CAST(vat_no_rec AS INTEGER)),
    plus_oth_tax INTEGER NOT NULL DEFAULT 0 CHECK (plus_oth_tax = CAST(plus_oth_tax AS INTEGER)),
    minus_oth_tax INTEGER NOT NULL DEFAULT 0 CHECK (minus_oth_tax = CAST(minus_oth_tax AS INTEGER)),
    total INTEGER NOT NULL DEFAULT 0 CHECK (total = CAST(total AS INTEGER)),
    UNIQUE (owner_id, entity_id, document_type_id, folio)
  )`,
  journals: `CREATE TABLE journals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    vc_document_id INTEGER REFERENCES vc_documents(id) ON DELETE CASCADE,
    ref_doc_payed INTEGER REFERENCES vc_documents(id) ON DELETE CASCADE,
    year INTEGER NOT NULL,
    entry_number INTEGER NOT NULL,
    date TEXT NOT NULL,
    description TEXT,
    total_debit INTEGER NOT NULL DEFAULT 0 CHECK (total_debit = CAST(total_debit AS INTEGER)),
    total_credit INTEGER NOT NULL DEFAULT 0 CHECK (total_credit = CAST(total_credit AS INTEGER)),
    is_balanced INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (owner_id, year, entry_number)
  )`,
  journal_entries: `CREATE TABLE journal_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    journal_id INTEGER NOT NULL REFERENCES journals(id) ON DELETE CASCADE,
    account_code TEXT NOT NULL,
    component_name TEXT NOT NULL DEFAULT 'manual',
    debit INTEGER NOT NULL DEFAULT 0 CHECK (debit = CAST(debit AS INTEGER)),
    credit INTEGER NOT NULL DEFAULT 0 CHECK (credit = CAST(credit AS INTEGER)),
    tax_base_override INTEGER CHECK (tax_base_override = CAST(tax_base_override AS INTEGER)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  closing_adjustments: `CREATE TABLE closing_adjustments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    source_entry_id INTEGER NOT NULL UNIQUE REFERENCES journal_entries(id) ON DELETE CASCADE,
    year INTEGER NOT NULL,
    date TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('a', 'b', 'c', 'd')),
    amount INTEGER NOT NULL CHECK (amount = CAST(amount AS INTEGER)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
};

const PERIODS_TABLE = `CREATE TABLE IF NOT EXISTS periods (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  closed_at TEXT NOT NULL,
  reopened_at TEXT,
  UNIQUE (owner_id, year, month)
)`;

const V4_TABLES = [
  `CREATE TABLE IF NOT EXISTS tax_patterns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    pattern TEXT NOT NULL,
    label TEXT NOT NULL,
    account_code TEXT NOT NULL,
    applies_to TEXT NOT NULL DEFAULT 'both' CHECK (applies_to IN ('C', 'V', 'both')),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (owner_id, pattern, applies_to)
  )`,
  `CREATE TABLE IF NOT EXISTS vc_document_taxes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    document_id INTEGER NOT NULL REFERENCES vc_documents(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    rate_bp INTEGER NOT NULL DEFAULT -1,
    amount INTEGER NOT NULL DEFAULT 0 CHECK (amount = CAST(amount AS INTEGER)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (document_id, code, rate_bp)
  )`,
  'CREATE INDEX IF NOT EXISTS idx_tax_patterns_owner ON tax_patterns(owner_id, applies_to)',
  'CREATE INDEX IF NOT EXISTS idx_document_taxes_document ON vc_document_taxes(document_id)',
];

const V6_TABLES = [
  `CREATE TABLE IF NOT EXISTS journal_shortcuts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    scope TEXT NOT NULL DEFAULT 'company' CHECK (scope IN ('company', 'all')),
    name TEXT NOT NULL,
    description TEXT,
    glosa TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS journal_shortcut_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shortcut_id INTEGER NOT NULL REFERENCES journal_shortcuts(id) ON DELETE CASCADE,
    line_order INTEGER NOT NULL,
    account_code TEXT NOT NULL,
    account_name TEXT NOT NULL,
    side TEXT NOT NULL CHECK (side IN ('debit', 'credit')),
    UNIQUE (shortcut_id, line_order)
  )`,
  'CREATE INDEX IF NOT EXISTS idx_journal_shortcuts_owner ON journal_shortcuts(owner_id, scope)',
  'CREATE INDEX IF NOT EXISTS idx_journal_shortcut_items_shortcut ON journal_shortcut_items(shortcut_id)',
];

const V8_PERIODS_TABLE = `CREATE TABLE periods (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  year INTEGER NOT NULL,
  closed_at TEXT NOT NULL,
  reopened_at TEXT,
  UNIQUE (owner_id, year)
)`;

const V5_PATTERNS_TABLE = `CREATE TABLE tax_patterns_v5 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
  pattern TEXT NOT NULL,
  label TEXT NOT NULL,
  account_code TEXT NOT NULL,
  applies_to TEXT NOT NULL DEFAULT 'both' CHECK (applies_to IN ('C', 'V', 'both')),
  rate_bp INTEGER NOT NULL DEFAULT -1 CHECK (rate_bp = CAST(rate_bp AS INTEGER) AND rate_bp BETWEEN -1 AND 100000),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, pattern, applies_to, rate_bp)
)`;

const DOCUMENT_TYPE_NAMES = {
  56: 'Nota de Débito Electrónica',
  61: 'Nota de Crédito Electrónica',
  111: 'Nota de Débito de Exportación',
  112: 'Nota de Crédito de Exportación',
};

const INDEXES = [
  'CREATE INDEX IF NOT EXISTS idx_documents_owner_period ON vc_documents(owner_id, year_register, month_register, type_vc)',
  'CREATE INDEX IF NOT EXISTS idx_documents_owner ON vc_documents(owner_id)',
  'CREATE INDEX IF NOT EXISTS idx_journals_owner_period ON journals(owner_id, year, entry_number)',
  'CREATE INDEX IF NOT EXISTS idx_journals_document ON journals(vc_document_id)',
  'CREATE INDEX IF NOT EXISTS idx_journals_payment ON journals(ref_doc_payed)',
  'CREATE INDEX IF NOT EXISTS idx_journal_entries_journal ON journal_entries(journal_id)',
  'CREATE INDEX IF NOT EXISTS idx_journal_entries_code ON journal_entries(account_code)',
  'CREATE INDEX IF NOT EXISTS idx_closing_adjustments_owner_year ON closing_adjustments(owner_id, year)',
  'CREATE INDEX IF NOT EXISTS idx_periods_owner ON periods(owner_id, year, month)',
];

const COLUMNS = {
  vc_documents: ['id', 'owner_id', 'month_register', 'year_register', 'type_vc', 'entity_id', 'document_type_id', 'folio', 'date', 'rut_ref', 'folio_ref', 'td_ref', 'date_centralize', 'net', 'exempt', 'vat_rec', 'vat_no_rec', 'plus_oth_tax', 'minus_oth_tax', 'total'],
  journals: ['id', 'owner_id', 'vc_document_id', 'ref_doc_payed', 'year', 'entry_number', 'date', 'description', 'total_debit', 'total_credit', 'is_balanced', 'created_at', 'updated_at'],
  journal_entries: ['id', 'journal_id', 'account_code', 'component_name', 'debit', 'credit', 'tax_base_override', 'created_at', 'updated_at'],
  closing_adjustments: ['id', 'owner_id', 'source_entry_id', 'year', 'date', 'kind', 'amount', 'created_at', 'updated_at'],
};

function tableExists(db, name) {
  return Boolean(db.prepare("SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
}

function readVersion(db) {
  if (!tableExists(db, 'schema_meta')) return null;
  const rows = db.prepare('SELECT version FROM schema_meta').all();
  if (rows.length !== 1) return null;
  const version = Number(rows[0].version);
  return Number.isInteger(version) ? version : null;
}

function integrityOk(db) {
  const rows = db.prepare('PRAGMA integrity_check').all();
  return rows.length > 0 && rows.every((row) => row.integrity_check === 'ok');
}

function tableState(db) {
  const state = {};
  for (const table of TABLES_TO_REBUILD) {
    const count = db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count;
    const sums = {};
    (MONEY_COLUMNS[table] || []).forEach((column) => {
      sums[column] = db.prepare(`SELECT COALESCE(SUM(${column}), 0) AS total FROM ${table}`).get().total;
    });
    state[table] = { count, sums };
  }
  return state;
}

function statesEqual(left, right) {
  for (const table of TABLES_TO_REBUILD) {
    if (!left[table] || !right[table]) return false;
    if (Number(left[table].count) !== Number(right[table].count)) return false;
    for (const [column, value] of Object.entries(left[table].sums)) {
      if (Number(value) !== Number(right[table].sums[column] || 0)) return false;
    }
  }
  return true;
}

function preflight(db) {
  const problems = [];
  if (!integrityOk(db)) problems.push('La base de datos no supera la verificación de integridad (PRAGMA integrity_check).');

  for (const [table, columns] of Object.entries(MONEY_COLUMNS)) {
    if (!tableExists(db, table)) continue;
    for (const column of columns) {
      const row = db.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE ${column} IS NOT NULL AND ${column} <> CAST(${column} AS INTEGER)`).get();
      if (Number(row.count) > 0) {
        problems.push(`Existen montos con decimales en ${table}.${column} (${row.count} fila(s)). La moneda es CLP entero: corrige esos datos antes de migrar.`);
      }
    }
  }

  if (tableExists(db, 'closing_adjustments')) {
    const orphans = db.prepare(`SELECT COUNT(*) AS count FROM closing_adjustments c
      LEFT JOIN journal_entries e ON e.id = c.source_entry_id WHERE e.id IS NULL`).get();
    if (Number(orphans.count) > 0) {
      problems.push(`Existen ${orphans.count} ajuste(s) al cierre sin movimiento de origen. Elimínalos antes de migrar.`);
    }
    const crossOwner = db.prepare(`SELECT COUNT(*) AS count FROM closing_adjustments c
      JOIN journal_entries e ON e.id = c.source_entry_id
      JOIN journals j ON j.id = e.journal_id WHERE j.owner_id <> c.owner_id`).get();
    if (Number(crossOwner.count) > 0) {
      problems.push(`Existen ${crossOwner.count} ajuste(s) al cierre asociados a movimientos de otra empresa.`);
    }
  }

  if (tableExists(db, 'vc_documents')) {
    const duplicates = db.prepare(`SELECT COUNT(*) AS count FROM (
      SELECT 1 FROM vc_documents GROUP BY owner_id, entity_id, document_type_id, folio HAVING COUNT(*) > 1
    )`).get();
    if (Number(duplicates.count) > 0) {
      problems.push(`Existen ${duplicates.count} documento(s) duplicado(s) por empresa, RUT, tipo y folio.`);
    }
  }
  return problems;
}

function migrateV3ToV4(db) {
  db.transaction(() => {
    V4_TABLES.forEach((statement) => db.exec(statement));
    const updateDocumentType = db.prepare('UPDATE document_types SET name = ? WHERE doctype = ?');
    Object.entries(DOCUMENT_TYPE_NAMES).forEach(([doctype, name]) => {
      updateDocumentType.run(name, Number(doctype));
    });
    const updated = db.prepare('UPDATE schema_meta SET version = 4').run();
    if (updated.changes !== 1) throw new Error('No se pudo actualizar la versión del esquema (schema_meta).');
    const fkRows = db.prepare('PRAGMA foreign_key_check').all();
    if (fkRows.length > 0) throw new Error('La migración dejó referencias inconsistentes; se revierte.');
  })();
  return db;
}

function migrateV4ToV5(db) {
  db.transaction(() => {
    db.exec('DROP TABLE IF EXISTS tax_patterns_v5');
    db.exec(V5_PATTERNS_TABLE);
    db.exec(`INSERT INTO tax_patterns_v5
      (id, owner_id, pattern, label, account_code, applies_to, rate_bp, is_active, created_at, updated_at)
      SELECT id, owner_id, pattern, label, account_code, applies_to, -1, is_active, created_at, updated_at
      FROM tax_patterns`);
    db.exec('DROP TABLE tax_patterns');
    db.exec('ALTER TABLE tax_patterns_v5 RENAME TO tax_patterns');
    db.exec('CREATE INDEX IF NOT EXISTS idx_tax_patterns_owner ON tax_patterns(owner_id, applies_to)');
    const updated = db.prepare('UPDATE schema_meta SET version = 5').run();
    if (updated.changes !== 1) throw new Error('No se pudo actualizar la versión del esquema (schema_meta).');
    const fkRows = db.prepare('PRAGMA foreign_key_check').all();
    if (fkRows.length > 0) throw new Error('La migración dejó referencias inconsistentes; se revierte.');
  })();
  return db;
}

function migrateV5ToV6(db) {
  db.transaction(() => {
    V6_TABLES.forEach((statement) => db.exec(statement));
    const updated = db.prepare('UPDATE schema_meta SET version = 6').run();
    if (updated.changes !== 1) throw new Error('No se pudo actualizar la versión del esquema (schema_meta).');
    const fkRows = db.prepare('PRAGMA foreign_key_check').all();
    if (fkRows.length > 0) throw new Error('La migración dejó referencias inconsistentes; se revierte.');
  })();
  return db;
}

function migrateV6ToV7(db) {
  db.transaction(() => {
    const columns = new Set(db.prepare('PRAGMA table_info(journals)').all().map((row) => row.name));
    if (!columns.has('imported')) {
      db.exec('ALTER TABLE journals ADD COLUMN imported INTEGER NOT NULL DEFAULT 0');
    }
    const updated = db.prepare('UPDATE schema_meta SET version = 7').run();
    if (updated.changes !== 1) throw new Error('No se pudo actualizar la versión del esquema (schema_meta).');
    const fkRows = db.prepare('PRAGMA foreign_key_check').all();
    if (fkRows.length > 0) throw new Error('La migración dejó referencias inconsistentes; se revierte.');
  })();
  return db;
}

function migrateV7ToV8(db) {
  db.transaction(() => {
    db.exec('ALTER TABLE periods RENAME TO periods_old_v7');
    db.exec(V8_PERIODS_TABLE);
    db.exec(`INSERT INTO periods (owner_id, year, closed_at, reopened_at)
      SELECT
        p.owner_id,
        p.year,
        MAX(CASE WHEN p.reopened_at IS NULL THEN p.closed_at END) AS closed_at,
        CASE
          WHEN SUM(CASE WHEN p.reopened_at IS NULL THEN 1 ELSE 0 END) = COUNT(*)
            AND COUNT(*) = (12 - MIN(CASE WHEN o.start_year = p.year THEN o.start_month ELSE 1 END) + 1)
          THEN NULL
          ELSE MAX(COALESCE(p.reopened_at, p.closed_at))
        END AS reopened_at
      FROM periods_old_v7 p
      LEFT JOIN owners o ON o.id = p.owner_id
      GROUP BY p.owner_id, p.year`);
    db.exec('DROP TABLE periods_old_v7');
    db.exec('CREATE INDEX IF NOT EXISTS idx_periods_owner ON periods(owner_id, year)');
    const updated = db.prepare('UPDATE schema_meta SET version = 8').run();
    if (updated.changes !== 1) throw new Error('No se pudo actualizar la versión del esquema (schema_meta).');
    const fkRows = db.prepare('PRAGMA foreign_key_check').all();
    if (fkRows.length > 0) throw new Error('La migración dejó referencias inconsistentes; se revierte.');
  })();
  return db;
}

function migrateV2ToV3(db) {
  const before = tableState(db);
  db.pragma('foreign_keys = OFF');
  db.pragma('legacy_alter_table = ON');
  try {
    db.transaction(() => {
      for (const table of ['closing_adjustments', 'journal_entries', 'journals', 'vc_documents']) {
        db.exec(`ALTER TABLE ${table} RENAME TO ${table}_old_v2`);
      }
      for (const table of TABLES_TO_REBUILD) {
        db.exec(NEW_TABLES[table]);
        const columns = COLUMNS[table];
        const selectList = columns
          .map((column) => ((MONEY_COLUMNS[table] || []).includes(column) ? `CAST(${column} AS INTEGER) AS ${column}` : column))
          .join(', ');
        db.exec(`INSERT INTO ${table} (${columns.join(', ')}) SELECT ${selectList} FROM ${table}_old_v2`);
      }
      db.exec(PERIODS_TABLE);
      for (const table of ['closing_adjustments', 'journal_entries', 'journals', 'vc_documents']) {
        db.exec(`DROP TABLE ${table}_old_v2`);
      }
      INDEXES.forEach((statement) => db.exec(statement));
      const updated = db.prepare('UPDATE schema_meta SET version = 3').run();
      if (updated.changes !== 1) throw new Error('No se pudo actualizar la versión del esquema (schema_meta).');
      const after = tableState(db);
      if (!statesEqual(before, after)) throw new Error('Los totales cambiaron durante la migración; se revierte.');
      const fkRows = db.prepare('PRAGMA foreign_key_check').all();
      if (fkRows.length > 0) throw new Error('La migración dejó referencias inconsistentes; se revierte.');
    })();
  } finally {
    try {
      db.pragma('legacy_alter_table = OFF');
    } catch {
      void 0;
    }
    db.pragma('foreign_keys = ON');
  }
  return db;
}

module.exports = {
  TABLES_TO_REBUILD,
  MONEY_COLUMNS,
  tableExists,
  readVersion,
  integrityOk,
  tableState,
  statesEqual,
  preflight,
  migrateV2ToV3,
  migrateV3ToV4,
  migrateV4ToV5,
  migrateV5ToV6,
  migrateV6ToV7,
  migrateV7ToV8,
  V4_TABLES,
  V5_PATTERNS_TABLE,
  V6_TABLES,
  V8_PERIODS_TABLE,
};
