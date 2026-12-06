'use strict';

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS schema_meta (
    version INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS owners (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rut TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 0,
    account_plan_type TEXT NOT NULL DEFAULT 'standard_pyme',
    start_month INTEGER NOT NULL DEFAULT 1,
    start_year INTEGER NOT NULL DEFAULT 2000
  )`,
  `CREATE TABLE IF NOT EXISTS entities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rut TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS document_types (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    doctype INTEGER NOT NULL UNIQUE,
    name TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('activo', 'pasivo', 'patrimonio', 'perdida', 'ganancia')),
    UNIQUE (owner_id, code)
  )`,
  `CREATE TABLE IF NOT EXISTS account_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS account_template_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    template_id INTEGER NOT NULL REFERENCES account_templates(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('activo', 'pasivo', 'patrimonio', 'perdida', 'ganancia')),
    UNIQUE (template_id, code)
  )`,
  `CREATE TABLE IF NOT EXISTS vc_documents (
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
    net REAL NOT NULL DEFAULT 0,
    exempt REAL NOT NULL DEFAULT 0,
    vat_rec REAL NOT NULL DEFAULT 0,
    vat_no_rec REAL NOT NULL DEFAULT 0,
    plus_oth_tax REAL NOT NULL DEFAULT 0,
    minus_oth_tax REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL DEFAULT 0,
    UNIQUE (entity_id, document_type_id, folio)
  )`,
  `CREATE TABLE IF NOT EXISTS journals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    vc_document_id INTEGER REFERENCES vc_documents(id) ON DELETE CASCADE,
    ref_doc_payed INTEGER REFERENCES vc_documents(id) ON DELETE CASCADE,
    year INTEGER NOT NULL,
    entry_number INTEGER NOT NULL,
    date TEXT NOT NULL,
    description TEXT,
    total_debit REAL NOT NULL DEFAULT 0,
    total_credit REAL NOT NULL DEFAULT 0,
    is_balanced INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (owner_id, year, entry_number)
  )`,
  `CREATE TABLE IF NOT EXISTS journal_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    journal_id INTEGER NOT NULL REFERENCES journals(id) ON DELETE CASCADE,
    account_code TEXT NOT NULL,
    component_name TEXT NOT NULL DEFAULT 'manual',
    debit REAL NOT NULL DEFAULT 0,
    credit REAL NOT NULL DEFAULT 0,
    tax_base_override REAL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS closing_adjustments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    source_entry_id INTEGER NOT NULL UNIQUE,
    year INTEGER NOT NULL,
    date TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('a', 'b', 'c', 'd')),
    amount INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS idx_owners_active ON owners(is_active)',
  'CREATE INDEX IF NOT EXISTS idx_accounts_owner_code ON accounts(owner_id, code)',
  'CREATE INDEX IF NOT EXISTS idx_template_items_template ON account_template_items(template_id)',
  'CREATE INDEX IF NOT EXISTS idx_documents_owner_period ON vc_documents(owner_id, year_register, month_register, type_vc)',
  'CREATE INDEX IF NOT EXISTS idx_documents_triple ON vc_documents(entity_id, document_type_id, folio)',
  'CREATE INDEX IF NOT EXISTS idx_documents_owner ON vc_documents(owner_id)',
  'CREATE INDEX IF NOT EXISTS idx_journals_owner_period ON journals(owner_id, year, entry_number)',
  'CREATE INDEX IF NOT EXISTS idx_journals_document ON journals(vc_document_id)',
  'CREATE INDEX IF NOT EXISTS idx_journals_payment ON journals(ref_doc_payed)',
  'CREATE INDEX IF NOT EXISTS idx_journal_entries_journal ON journal_entries(journal_id)',
  'CREATE INDEX IF NOT EXISTS idx_journal_entries_code ON journal_entries(account_code)',
  'CREATE INDEX IF NOT EXISTS idx_closing_adjustments_owner_year ON closing_adjustments(owner_id, year)',
];

const EXPECTED_VERSION = 2;

const REQUIRED_COLUMNS = {
  schema_meta: ['version'],
  settings: ['key', 'value'],
  owners: ['id', 'rut', 'name', 'is_active', 'account_plan_type', 'start_month', 'start_year'],
  entities: ['id', 'rut', 'name'],
  document_types: ['id', 'doctype', 'name'],
  accounts: ['id', 'owner_id', 'code', 'name', 'category'],
  account_templates: ['id', 'slug', 'name', 'description'],
  account_template_items: ['id', 'template_id', 'code', 'name', 'category'],
  vc_documents: [
    'id', 'owner_id', 'month_register', 'year_register', 'type_vc', 'entity_id',
    'document_type_id', 'folio', 'date', 'rut_ref', 'folio_ref', 'td_ref',
    'date_centralize', 'net', 'exempt', 'vat_rec', 'vat_no_rec', 'plus_oth_tax',
    'minus_oth_tax', 'total',
  ],
  journals: [
    'id', 'owner_id', 'vc_document_id', 'ref_doc_payed', 'year', 'entry_number',
    'date', 'description', 'total_debit', 'total_credit', 'is_balanced',
    'created_at', 'updated_at',
  ],
  journal_entries: [
    'id', 'journal_id', 'account_code', 'component_name', 'debit', 'credit',
    'tax_base_override', 'created_at', 'updated_at',
  ],
};

function validateSchema(db) {
  try {
    const meta = db.prepare('SELECT version FROM schema_meta LIMIT 1').get();
    if (!meta || Number(meta.version) !== EXPECTED_VERSION) return false;

    const tables = new Set(
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name),
    );

    for (const [table, required] of Object.entries(REQUIRED_COLUMNS)) {
      if (!tables.has(table)) return false;
      const found = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((row) => row.name));
      if (!required.every((column) => found.has(column))) return false;
    }

    return true;
  } catch {
    return false;
  }
}

function applySchema(db) {
  db.pragma('foreign_keys = ON');
  STATEMENTS.forEach((statement) => db.exec(statement));
  const meta = db.prepare('SELECT COUNT(*) AS count FROM schema_meta').get();
  if (!meta.count) db.prepare('INSERT INTO schema_meta (version) VALUES (?)').run(EXPECTED_VERSION);
  return db;
}

module.exports = { applySchema, validateSchema, EXPECTED_VERSION, STATEMENTS, REQUIRED_COLUMNS };
