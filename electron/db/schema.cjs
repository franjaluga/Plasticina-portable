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
    net INTEGER NOT NULL DEFAULT 0 CHECK (net = CAST(net AS INTEGER)),
    exempt INTEGER NOT NULL DEFAULT 0 CHECK (exempt = CAST(exempt AS INTEGER)),
    vat_rec INTEGER NOT NULL DEFAULT 0 CHECK (vat_rec = CAST(vat_rec AS INTEGER)),
    vat_no_rec INTEGER NOT NULL DEFAULT 0 CHECK (vat_no_rec = CAST(vat_no_rec AS INTEGER)),
    plus_oth_tax INTEGER NOT NULL DEFAULT 0 CHECK (plus_oth_tax = CAST(plus_oth_tax AS INTEGER)),
    minus_oth_tax INTEGER NOT NULL DEFAULT 0 CHECK (minus_oth_tax = CAST(minus_oth_tax AS INTEGER)),
    total INTEGER NOT NULL DEFAULT 0 CHECK (total = CAST(total AS INTEGER)),
    UNIQUE (owner_id, entity_id, document_type_id, folio)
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
    total_debit INTEGER NOT NULL DEFAULT 0 CHECK (total_debit = CAST(total_debit AS INTEGER)),
    total_credit INTEGER NOT NULL DEFAULT 0 CHECK (total_credit = CAST(total_credit AS INTEGER)),
    is_balanced INTEGER NOT NULL DEFAULT 1,
    imported INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (owner_id, year, entry_number)
  )`,
  `CREATE TABLE IF NOT EXISTS journal_entries (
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
  `CREATE TABLE IF NOT EXISTS closing_adjustments (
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
  `CREATE TABLE IF NOT EXISTS periods (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    year INTEGER NOT NULL,
    month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
    closed_at TEXT NOT NULL,
    reopened_at TEXT,
    UNIQUE (owner_id, year, month)
  )`,
  `CREATE TABLE IF NOT EXISTS tax_patterns (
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
  `CREATE TABLE IF NOT EXISTS quick_journal_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    slug TEXT NOT NULL,
    year INTEGER NOT NULL,
    month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
    journal_id INTEGER NOT NULL UNIQUE REFERENCES journals(id) ON DELETE CASCADE,
    iva_debito INTEGER NOT NULL DEFAULT 0 CHECK (iva_debito = CAST(iva_debito AS INTEGER)),
    iva_credito INTEGER NOT NULL DEFAULT 0 CHECK (iva_credito = CAST(iva_credito AS INTEGER)),
    result_kind TEXT NOT NULL CHECK (result_kind IN ('pago', 'remanente', 'cuadra')),
    result_amount INTEGER NOT NULL DEFAULT 0 CHECK (result_amount = CAST(result_amount AS INTEGER)),
    previous_run_id INTEGER,
    previous_remanente INTEGER NOT NULL DEFAULT 0 CHECK (previous_remanente = CAST(previous_remanente AS INTEGER)),
    remanente_applied INTEGER NOT NULL DEFAULT 0 CHECK (remanente_applied = CAST(remanente_applied AS INTEGER)),
    reajuste INTEGER NOT NULL DEFAULT 0 CHECK (reajuste = CAST(reajuste AS INTEGER)),
    utm_previous_key TEXT NOT NULL DEFAULT '',
    utm_previous TEXT NOT NULL DEFAULT '',
    utm_current_key TEXT NOT NULL DEFAULT '',
    utm_current TEXT NOT NULL DEFAULT '',
    sources_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (owner_id, slug, year, month)
  )`,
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
  'CREATE INDEX IF NOT EXISTS idx_owners_active ON owners(is_active)',
  'CREATE INDEX IF NOT EXISTS idx_journal_shortcuts_owner ON journal_shortcuts(owner_id, scope)',
  'CREATE INDEX IF NOT EXISTS idx_journal_shortcut_items_shortcut ON journal_shortcut_items(shortcut_id)',
  'CREATE INDEX IF NOT EXISTS idx_accounts_owner_code ON accounts(owner_id, code)',
  'CREATE INDEX IF NOT EXISTS idx_template_items_template ON account_template_items(template_id)',
  'CREATE INDEX IF NOT EXISTS idx_documents_owner_period ON vc_documents(owner_id, year_register, month_register, type_vc)',
  'CREATE INDEX IF NOT EXISTS idx_documents_owner ON vc_documents(owner_id)',
  'CREATE INDEX IF NOT EXISTS idx_journals_owner_period ON journals(owner_id, year, entry_number)',
  'CREATE INDEX IF NOT EXISTS idx_journals_document ON journals(vc_document_id)',
  'CREATE INDEX IF NOT EXISTS idx_journals_payment ON journals(ref_doc_payed)',
  'CREATE INDEX IF NOT EXISTS idx_journal_entries_journal ON journal_entries(journal_id)',
  'CREATE INDEX IF NOT EXISTS idx_journal_entries_code ON journal_entries(account_code)',
  'CREATE INDEX IF NOT EXISTS idx_closing_adjustments_owner_year ON closing_adjustments(owner_id, year)',
  'CREATE INDEX IF NOT EXISTS idx_periods_owner ON periods(owner_id, year, month)',
  'CREATE INDEX IF NOT EXISTS idx_quick_journal_runs_owner ON quick_journal_runs(owner_id, slug, year, month)',
  'CREATE INDEX IF NOT EXISTS idx_tax_patterns_owner ON tax_patterns(owner_id, applies_to)',
  'CREATE INDEX IF NOT EXISTS idx_document_taxes_document ON vc_document_taxes(document_id)',
];

const EXPECTED_VERSION = 7;

const MONEY_COLUMNS = {
  vc_documents: ['net', 'exempt', 'vat_rec', 'vat_no_rec', 'plus_oth_tax', 'minus_oth_tax', 'total'],
  journals: ['total_debit', 'total_credit'],
  journal_entries: ['debit', 'credit', 'tax_base_override'],
  closing_adjustments: ['amount'],
  vc_document_taxes: ['amount'],
};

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
    'date', 'description', 'total_debit', 'total_credit', 'is_balanced', 'imported',
    'created_at', 'updated_at',
  ],
  journal_entries: [
    'id', 'journal_id', 'account_code', 'component_name', 'debit', 'credit',
    'tax_base_override', 'created_at', 'updated_at',
  ],
  closing_adjustments: [
    'id', 'owner_id', 'source_entry_id', 'year', 'date', 'kind', 'amount',
    'created_at', 'updated_at',
  ],
  periods: ['id', 'owner_id', 'year', 'month', 'closed_at', 'reopened_at'],
  tax_patterns: [
    'id', 'owner_id', 'pattern', 'label', 'account_code', 'applies_to',
    'rate_bp', 'is_active', 'created_at', 'updated_at',
  ],
  vc_document_taxes: ['id', 'document_id', 'code', 'rate_bp', 'amount', 'created_at', 'updated_at'],
  journal_shortcuts: ['id', 'owner_id', 'scope', 'name', 'description', 'glosa', 'created_at', 'updated_at'],
  journal_shortcut_items: ['id', 'shortcut_id', 'line_order', 'account_code', 'account_name', 'side'],
};

function validateSchema(db) {
  try {
    const metaRows = db.prepare('SELECT version FROM schema_meta').all();
    if (metaRows.length !== 1 || Number(metaRows[0].version) !== EXPECTED_VERSION) return false;

    const tables = new Set(
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name),
    );

    for (const [table, required] of Object.entries(REQUIRED_COLUMNS)) {
      if (!tables.has(table)) return false;
      const found = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((row) => row.name));
      if (!required.every((column) => found.has(column))) return false;
    }

    for (const [table, columns] of Object.entries(MONEY_COLUMNS)) {
      const info = new Map(db.prepare(`PRAGMA table_info(${table})`).all().map((row) => [row.name, String(row.type).toUpperCase()]));
      for (const column of columns) {
        if (info.get(column) !== 'INTEGER') return false;
      }
    }

    const closingFks = db.prepare('PRAGMA foreign_key_list(closing_adjustments)').all();
    if (!closingFks.some((fk) => fk.table === 'journal_entries' && fk.from === 'source_entry_id' && String(fk.on_delete).toUpperCase() === 'CASCADE')) {
      return false;
    }

    const taxFks = db.prepare('PRAGMA foreign_key_list(vc_document_taxes)').all();
    if (!taxFks.some((fk) => fk.table === 'vc_documents' && fk.from === 'document_id' && String(fk.on_delete).toUpperCase() === 'CASCADE')) {
      return false;
    }

    const docSql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'vc_documents'").get();
    if (!docSql || !String(docSql.sql || '').replace(/\s+/g, '').includes('UNIQUE(owner_id,entity_id,document_type_id,folio)')) {
      return false;
    }

    const taxSql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'vc_document_taxes'").get();
    if (!taxSql || !String(taxSql.sql || '').replace(/\s+/g, '').includes('UNIQUE(document_id,code,rate_bp)')) {
      return false;
    }

    const patternSql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'tax_patterns'").get();
    if (!patternSql || !String(patternSql.sql || '').replace(/\s+/g, '').includes('UNIQUE(owner_id,pattern,applies_to,rate_bp)')) {
      return false;
    }

    const shortcutItemFks = db.prepare('PRAGMA foreign_key_list(journal_shortcut_items)').all();
    if (!shortcutItemFks.some((fk) => fk.table === 'journal_shortcuts' && fk.from === 'shortcut_id' && String(fk.on_delete).toUpperCase() === 'CASCADE')) {
      return false;
    }

    const shortcutItemSql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'journal_shortcut_items'").get();
    if (!shortcutItemSql || !String(shortcutItemSql.sql || '').replace(/\s+/g, '').includes('UNIQUE(shortcut_id,line_order)')) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

function ensureColumns(db, table, columns) {
  const found = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((row) => row.name));
  columns.forEach(({ name, definition }) => {
    if (!found.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
  });
}

function applySchema(db) {
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  try {
    db.pragma('journal_mode = WAL');
  } catch {
    void 0;
  }
  try {
    db.pragma('synchronous = FULL');
  } catch {
    void 0;
  }
  STATEMENTS.forEach((statement) => db.exec(statement));
  ensureColumns(db, 'quick_journal_runs', [
    { name: 'previous_run_id', definition: 'INTEGER' },
    { name: 'previous_remanente', definition: 'INTEGER NOT NULL DEFAULT 0' },
    { name: 'remanente_applied', definition: 'INTEGER NOT NULL DEFAULT 0' },
    { name: 'reajuste', definition: 'INTEGER NOT NULL DEFAULT 0' },
    { name: 'utm_previous_key', definition: "TEXT NOT NULL DEFAULT ''" },
    { name: 'utm_previous', definition: "TEXT NOT NULL DEFAULT ''" },
    { name: 'utm_current_key', definition: "TEXT NOT NULL DEFAULT ''" },
    { name: 'utm_current', definition: "TEXT NOT NULL DEFAULT ''" },
  ]);
  const meta = db.prepare('SELECT COUNT(*) AS count FROM schema_meta').get();
  if (!meta.count) db.prepare('INSERT INTO schema_meta (version) VALUES (?)').run(EXPECTED_VERSION);
  return db;
}

module.exports = { applySchema, validateSchema, EXPECTED_VERSION, STATEMENTS, REQUIRED_COLUMNS, MONEY_COLUMNS };
