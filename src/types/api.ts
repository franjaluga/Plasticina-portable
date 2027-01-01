export type Category = 'activo' | 'pasivo' | 'patrimonio' | 'perdida' | 'ganancia';

export interface Owner {
  id: number;
  rut: string;
  name: string;
  isActive: boolean;
  accountPlanType: string;
  startMonth: number;
  startYear: number;
}

export interface Account {
  id: number;
  ownerId: number;
  code: string;
  name: string;
  category: Category;
}

export interface Entity {
  id: number;
  rut: string;
  name: string;
}

export interface DocumentType {
  id: number;
  doctype: number;
  name: string;
}

export interface DocumentTax {
  id: number;
  documentId: number;
  code: string;
  rateBp: number;
  amount: number;
}

export interface TaxPattern {
  id: number;
  ownerId: number;
  pattern: string;
  label: string;
  accountCode: string;
  appliesTo: 'C' | 'V' | 'both';
  rateBp: number;
  isActive: boolean;
}

export interface VcDocument {
  id: number;
  ownerId: number;
  monthRegister: number;
  yearRegister: number;
  typeVc: 'V' | 'C';
  entityId: number;
  documentTypeId: number;
  folio: number;
  date: string;
  rutRef: string | null;
  folioRef: number | null;
  tdRef: number | null;
  dateCentralize: string | null;
  net: number;
  exempt: number;
  vatRec: number;
  vatNoRec: number;
  plusOthTax: number;
  minusOthTax: number;
  total: number;
  otherTaxes?: DocumentTax[];
}

export interface Journal {
  id: number;
  ownerId: number;
  vcDocumentId: number | null;
  refDocPayed: number | null;
  year: number;
  entryNumber: number;
  date: string;
  description: string | null;
  totalDebit: number;
  totalCredit: number;
  isBalanced: boolean;
  imported: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface JournalEntry {
  id: number;
  journalId: number;
  accountCode: string;
  componentName: string;
  debit: number;
  credit: number;
  taxBaseOverride: number | null;
}

export type ClosingAdjustmentKind = 'a' | 'b' | 'c' | 'd';

export interface ClosingAdjustment {
  id: number;
  ownerId: number;
  sourceEntryId: number;
  year: number;
  date: string;
  kind: ClosingAdjustmentKind;
  amount: number;
}

export interface Period {
  id: number;
  ownerId: number;
  year: number;
  closedAt: string;
  reopenedAt: string | null;
}

export interface QuickJournalSource {
  key: string;
  journalId: number;
  documentId: number | null;
  accountCode: string;
  debit: number;
  credit: number;
  journalUpdatedAt: string;
}

export type QuickJournalResultKind = 'pago' | 'remanente' | 'cuadra';

export interface QuickJournalRun {
  id: number;
  ownerId: number;
  slug: string;
  year: number;
  month: number;
  journalId: number;
  ivaDebito: number;
  ivaCredito: number;
  resultKind: QuickJournalResultKind;
  resultAmount: number;
  previousRunId: number | null;
  previousRemanente: number;
  remanenteApplied: number;
  reajuste: number;
  utmPreviousKey: string;
  utmPrevious: string;
  utmCurrentKey: string;
  utmCurrent: string;
  sources: QuickJournalSource[];
  createdAt: string;
  updatedAt: string;
  stale?: boolean;
  pendingCount?: number;
  ownPendingCount?: number;
  chainStale?: boolean;
  blocked?: boolean;
  blockedReason?: string;
  missingUtm?: boolean;
}

export interface QuickJournalPreview {
  slug: string;
  year: number;
  month: number;
  ownerId: number;
  ivaDebito: number;
  ivaCredito: number;
  resultKind: QuickJournalResultKind;
  resultAmount: number;
  entries: JournalLineInput[];
  sources: QuickJournalSource[];
  periodOpen: boolean;
  previousRemanente: number;
  remanenteApplied: number;
  reajuste: number;
  utmPreviousKey: string;
  utmPrevious: string;
  utmCurrentKey: string;
  utmCurrent: string;
  blocked: boolean;
  blockedReason: string;
  missingUtm: boolean;
  canGenerate: boolean;
  canRegenerate: boolean;
  run: QuickJournalRun | null;
  stale: boolean;
  pendingCount: number;
}

export interface QuickJournalMonth {
  year: number;
  month: number;
  periodOpen: boolean;
  status: 'generada' | 'pendiente' | 'sin_movimiento' | 'desincronizado' | 'bloqueado' | 'falta_utm' | 'cerrado';
  ivaDebito: number;
  ivaCredito: number;
  resultKind: QuickJournalResultKind;
  resultAmount: number;
  previousRemanente: number;
  remanenteApplied: number;
  reajuste: number;
  utmPreviousKey: string;
  utmPrevious: string;
  utmCurrentKey: string;
  utmCurrent: string;
  previewIvaDebito: number;
  previewIvaCredito: number;
  blocked: boolean;
  blockedReason: string;
  missingUtm: boolean;
  run: QuickJournalRun | null;
  stale: boolean;
  pendingCount: number;
}

export interface QuickJournalOverview {
  ownerId: number;
  slug: string;
  year: number;
  months: QuickJournalMonth[];
}

export interface OpeningJournalLine {
  accountCode: string;
  accountName: string;
  category: Category;
  componentName?: string;
  debit: number;
  credit: number;
}

export interface OpeningJournalResultDetail {
  accountCode: string;
  accountName: string;
  category: Category;
  debit: number;
  credit: number;
  netCredit: number;
}

export type OpeningJournalResultKind = 'utilidad' | 'perdida' | 'cuadra';

export interface OpeningJournalPreview {
  ownerId: number;
  originYear: number;
  openingYear: number;
  cutoffDate: string;
  openingDate: string;
  openingDescription: string;
  transferDescription: string;
  resultAccountsAmount: number;
  previousPnlBalance: number;
  resultAmount: number;
  resultKind: OpeningJournalResultKind;
  destinationCode: string | null;
  resultDetail: OpeningJournalResultDetail[];
  openingEntries: OpeningJournalLine[];
  openingTotalDebit: number;
  openingTotalCredit: number;
  transferEntries: OpeningJournalLine[];
  transferTotalDebit: number;
  transferTotalCredit: number;
  missingAccounts: string[];
  existingJournal: { id: number; entryNumber: number } | null;
  originClosed: boolean;
  destinationClosed: boolean;
  canGenerate: boolean;
  blockedReason: string;
}

export type JournalShortcutScope = 'company' | 'all';
export type JournalShortcutSide = 'debit' | 'credit';

export interface JournalShortcut {
  id: number;
  ownerId: number;
  scope: JournalShortcutScope;
  name: string;
  description: string | null;
  glosa: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface JournalShortcutItem {
  id: number;
  shortcutId: number;
  lineOrder: number;
  accountCode: string;
  accountName: string;
  side: JournalShortcutSide;
}

export interface JournalShortcutIssue {
  kind: 'missing' | 'renamed';
  accountCode: string;
  expectedName: string;
  actualName: string | null;
}

export interface JournalShortcutValidation {
  shortcutId: number;
  usable: boolean;
  issues: JournalShortcutIssue[];
}

export interface JournalShortcutInput {
  name: string;
  description?: string | null;
  glosa: string;
  scope: JournalShortcutScope;
  items: Array<{ accountCode: string; side: JournalShortcutSide }>;
}

export interface JournalShortcutApplied {
  id: number;
  name: string;
  description: string;
  amount: number;
  entries: JournalLineInput[];
}

export interface Template {
  id: number;
  slug: string;
  name: string;
  description: string | null;
}

export interface TemplateItem {
  id: number;
  templateId: number;
  code: string;
  name: string;
  category: Category;
}

export type NiifEsfMapping = Record<string, string>;
export type NiifErrMapping = Record<string, string>;

export type CashBookBaseMode = 'prorrateada' | 'pagado' | 'cero';

export interface CashBookRule {
  incluir: boolean;
  sentido: 'ingreso' | 'egreso';
  tipoOperacion: 1 | 2;
  registro: 'RV' | 'RC';
  glosa: string;
  baseMode: CashBookBaseMode;
}

export interface CashBookManualRule {
  incluir: boolean;
  exigirBase: boolean;
  glosaFallback: string;
}

export interface CashBookClosingRule {
  incluirAC: boolean;
  incluirB: boolean;
  incluirD: boolean;
  tasaBbp: number;
  tasaDbp: number;
}

export interface CashBookRulesVersion {
  effectiveFrom: string | null;
  savedAt: string;
  byKey: Record<string, CashBookRule>;
  manual: CashBookManualRule;
  closing: CashBookClosingRule;
}

export type CountryCode = 'CL' | 'other' | 'manual';

export interface Settings {
  workingYear: number;
  country?: CountryCode | null;
  activeOwnerId: number | null;
  cashAccountCodes: string[];
  cashBookRules?: CashBookRulesVersion[];
  niifEsfMapping: NiifEsfMapping;
  niifErrFuncionMapping: NiifErrMapping;
  niifErrNaturalezaMapping: NiifErrMapping;
  utmValues?: Record<string, string>;
  enabledModules?: string[];
  ownerSettings?: Record<string, string | null>;
}

export interface Snapshot {
  owners: Owner[];
  accounts: Account[];
  entities: Entity[];
  documentTypes: DocumentType[];
  documents: VcDocument[];
  journals: Journal[];
  journalEntries: JournalEntry[];
  closingAdjustments: ClosingAdjustment[];
  periods: Period[];
  quickJournalRuns?: QuickJournalRun[];
  journalShortcuts?: JournalShortcut[];
  journalShortcutItems?: JournalShortcutItem[];
  taxPatterns?: TaxPattern[];
  documentTaxes?: DocumentTax[];
  templates: Template[];
  templateItems: TemplateItem[];
  settings: Settings;
}

export interface JournalLineInput {
  key?: string;
  accountCode: string;
  componentName?: string;
  debit: number;
  credit: number;
}

export interface DocumentInput {
  monthRegister: number;
  yearRegister: number;
  typeVc: 'V' | 'C';
  rut: string;
  entityName: string;
  documentTypeId: number;
  documentTypeName?: string;
  folio: number;
  date: string;
  rutRef?: string | null;
  folioRef?: number | null;
  tdRef?: number | null;
  dateCentralize?: string | null;
  net: number;
  exempt: number;
  vatRec: number;
  vatNoRec: number;
  plusOthTax: number;
  minusOthTax: number;
  total: number;
  otherTaxes?: DocumentTaxInput[];
}

export interface DocumentTaxInput {
  code: string;
  rate?: number | string | null;
  amount: number;
  rateBp?: number;
}

export type ImportKind = 'purchases' | 'sales-invoice' | 'sales-boleta';

export type ImportCell = string | number | null | string[] | Record<string, string[]>;

export interface ImportRow {
  [key: string]: ImportCell | undefined;
}

export interface ImportPreview {
  headers: string[];
  rows: ImportRow[];
  issues: Record<string, string[]>;
  valid: boolean;
  groupCount?: number;
  notices?: string[];
}

export interface ImportValidation {
  rows: ImportRow[];
  issues: Record<string, string[]>;
  valid: boolean;
  groupCount?: number;
  notices?: string[];
}

export interface JournalImportRow {
  [key: string]: ImportCell | boolean | undefined;
}

export interface MissingJournalAccount {
  code: string;
  name: string;
  category: Category;
  rowCount: number;
}

export interface JournalImportPreview {
  headers: string[];
  rows: JournalImportRow[];
  issues: Record<string, string[]>;
  valid: boolean;
  groupCount: number;
  notices: string[];
  totalDebit: number;
  totalCredit: number;
  missingAccounts: MissingJournalAccount[];
}

export interface JournalImportValidation {
  rows: JournalImportRow[];
  issues: Record<string, string[]>;
  valid: boolean;
  groupCount: number;
  notices: string[];
  totalDebit: number;
  totalCredit: number;
  missingAccounts: MissingJournalAccount[];
}

export interface JournalImportResult {
  groups: Array<{ nasiento: string; date: string; description: string; totalDebit: number; totalCredit: number; lineCount: number }>;
  totalDebit: number;
  totalCredit: number;
}

export interface BatchResult {
  processed: number[];
  errors: Array<{ id: number; error: string }>;
  warnings: Array<{ id: number; message: string }>;
}

export type CsvKind =
  | 'system-journals'
  | 'tax-balance'
  | 'ledger'
  | 'documents'
  | 'journals'
  | 'journal-import-template'
  | 'cash-book'
  | 'niif-financial-position'
  | 'niif-income-statement'
  | 'financial-ratios';

export type PdfKind = Exclude<CsvKind, 'journal-import-template'> | 'system-journals-pdf';

export type ExportRows = Array<Array<string | number>>;

export interface ContaRjConversionResult {
  text: string;
  count: number;
}

export interface PlasticinaApi {
  getSnapshot(): Promise<Snapshot>;
  convertContaRj(payload: { bytes: ArrayBuffer }): Promise<ContaRjConversionResult>;
  setWorkingYear(payload: { year: number }): Promise<Snapshot>;
  setEnabledModules(payload: { modules: string[] }): Promise<Snapshot>;
  setCountry(payload: { country: CountryCode }): Promise<Snapshot>;
  setUtmYear(payload: { year: number; values: Record<string, string | number> }): Promise<Snapshot>;
  previewQuickJournal(payload: { slug: string; year: number; month: number }): Promise<QuickJournalPreview>;
  quickJournalOverview(payload: { slug: string; year: number }): Promise<QuickJournalOverview>;
  createQuickJournal(payload: { slug: string; year: number; month: number }): Promise<Snapshot>;
  regenerateQuickJournal(payload: { id: number }): Promise<Snapshot>;
  deleteQuickJournal(payload: { id: number }): Promise<Snapshot>;
  previewOpeningJournal(payload?: { year?: number }): Promise<OpeningJournalPreview>;
  createOpeningJournal(payload?: { year?: number }): Promise<Snapshot>;
  setNiifEsfMapping(payload: { mapping: NiifEsfMapping }): Promise<Snapshot>;
  setNiifErrMapping(payload: { kind: 'funcion' | 'naturaleza'; mapping: NiifErrMapping }): Promise<Snapshot>;
  createOwner(payload: {
    rut: string;
    name: string;
    accountPlanType?: string;
    startMonth: number;
    startYear: number;
  }): Promise<Snapshot>;
  updateOwner(payload: { id: number; rut: string; name: string }): Promise<Snapshot>;
  activateOwner(payload: { id: number }): Promise<Snapshot>;
  deleteOwner(payload: { id: number }): Promise<Snapshot>;
  createAccount(payload: {
    ownerId: number;
    code: string;
    name: string;
    category: Category;
  }): Promise<Snapshot>;
  updateAccount(payload: {
    id: number;
    code: string;
    name: string;
    category: Category;
  }): Promise<Snapshot>;
  deleteAccount(payload: { id: number }): Promise<Snapshot>;
  createTaxPattern(payload: {
    pattern: string;
    label: string;
    accountCode: string;
    appliesTo: 'C' | 'V' | 'both';
    rateBp: number;
    isActive: boolean;
  }): Promise<Snapshot>;
  updateTaxPattern(payload: {
    id: number;
    pattern: string;
    label: string;
    accountCode: string;
    appliesTo: 'C' | 'V' | 'both';
    rateBp: number;
    isActive: boolean;
  }): Promise<Snapshot>;
  deleteTaxPattern(payload: { id: number }): Promise<Snapshot>;
  restoreTaxPatterns(): Promise<Snapshot>;
  createDocument(payload: DocumentInput): Promise<Snapshot>;
  deleteDocument(payload: { id: number }): Promise<Snapshot>;
  postDocument(payload: { id: number; netAccount: string }): Promise<Snapshot>;
  batchPostDocuments(payload: {
    ids: number[];
    netAccounts: Record<number, string>;
    description: string;
  }): Promise<{ snapshot: Snapshot; result: BatchResult }>;
  createManualJournal(payload: {
    date: string;
    description: string;
    entries: JournalLineInput[];
  }): Promise<Snapshot>;
  updateJournal(payload: {
    id: number;
    date: string;
    description: string;
    entries: JournalLineInput[];
  }): Promise<Snapshot>;
  updateManualJournal(payload: {
    id: number;
    date: string;
    description: string;
    entries: JournalLineInput[];
  }): Promise<Snapshot>;
  deleteJournal(payload: { id: number; withDocument?: boolean }): Promise<Snapshot>;
  recordPayment(payload: {
    documentId: number;
    bankAccountCode: string;
    amount: number;
    date: string;
  }): Promise<Snapshot>;
  batchRecordPayments(payload: {
    payments: Array<{ documentId: number; amount: number }>;
    bankAccountCode: string;
    date: string;
  }): Promise<{ snapshot: Snapshot; result: BatchResult }>;
  createTemplate(payload: {
    slug: string;
    name: string;
    description?: string;
  }): Promise<Snapshot>;
  updateTemplate(payload: {
    id: number;
    name: string;
    description?: string;
    items: Array<{ id?: number; code: string; name: string; category: Category }>;
  }): Promise<Snapshot>;
  deleteTemplate(payload: { id: number }): Promise<Snapshot>;
  createJournalShortcut(payload: JournalShortcutInput): Promise<Snapshot>;
  updateJournalShortcut(payload: JournalShortcutInput & { id: number }): Promise<Snapshot>;
  deleteJournalShortcut(payload: { id: number }): Promise<Snapshot>;
  validateJournalShortcuts(): Promise<JournalShortcutValidation[]>;
  applyJournalShortcut(payload: { id: number; amount?: number }): Promise<JournalShortcutApplied>;
  previewImport(payload: {
    kind: ImportKind;
    text: string;
    month: number;
    year: number;
  }): Promise<ImportPreview>;
  validateImport(payload: {
    kind: ImportKind;
    rows: Array<Record<string, string | number | null>>;
    month: number;
    year: number;
  }): Promise<ImportValidation>;
  confirmImport(payload: {
    kind: ImportKind;
    rows: Array<Record<string, string | number | null>>;
    month: number;
    year: number;
  }): Promise<Snapshot>;
  previewJournalImport(payload: { text: string; imported?: boolean }): Promise<JournalImportPreview>;
  validateJournalImport(payload: { rows: Array<Record<string, string | number | null>>; createMissingAccounts?: boolean; imported?: boolean }): Promise<JournalImportValidation>;
  confirmJournalImport(payload: { rows: Array<Record<string, string | number | null>>; createMissingAccounts?: boolean; imported?: boolean }): Promise<Snapshot>;
  importGenericCsv(payload: { text: string }): Promise<Snapshot>;
  setCashAccounts(payload: { codes: string[] }): Promise<Snapshot>;
  setCashBookRules(payload: {
    recalcular: boolean;
    byKey: Record<string, CashBookRule>;
    manual: CashBookManualRule;
    closing: CashBookClosingRule;
  }): Promise<Snapshot>;
  setCashBookTaxBase(payload: { entryId: number; taxBase: number | null }): Promise<Snapshot>;
  setCashBookTaxBaseExpanded(payload: {
    entryId: number;
    taxBase: number;
    kind: ClosingAdjustmentKind;
  }): Promise<Snapshot>;
  updateClosingAdjustment(payload: {
    id: number;
    kind: ClosingAdjustmentKind;
    amount: number;
  }): Promise<Snapshot>;
  deleteClosingAdjustment(payload: { id: number }): Promise<Snapshot>;
  closePeriod(payload: { year: number }): Promise<Snapshot>;
  reopenPeriod(payload: { year: number }): Promise<Snapshot>;
  exportCsv(payload: { kind: CsvKind; params?: Record<string, unknown> }): Promise<string>;
  exportRows(payload: { kind: CsvKind | 'system-journals-pdf'; params?: Record<string, unknown> }): Promise<ExportRows>;
  exportJson(): Promise<string>;
  importJson(payload: { text: string }): Promise<Snapshot>;
  reset(): Promise<Snapshot>;
  saveDatabase(): Promise<string>;
  loadDatabase(): Promise<Snapshot>;
}
