'use strict';

const seedAccountsData = require('../seed-accounts.json');
const { num, today, parseDate, nullable } = require('../utils.cjs');
const ownersRepo = require('./owners.cjs');
const accountsRepo = require('./accounts.cjs');
const mastersRepo = require('./masters.cjs');
const documentsRepo = require('./documents.cjs');
const journalsRepo = require('./journals.cjs');
const templatesRepo = require('./templates.cjs');
const settingsRepo = require('./settings.cjs');
const closingAdjustmentsRepo = require('./closing-adjustments.cjs');

const DEFAULT_CASH_ACCOUNT_CODES = ['1010101', '1010102', '1010103'];
const NIIF_ESF_CLASSIFICATION_IDS = new Set([
  'efectivo_equivalentes',
  'deudores_comerciales',
  'activos_financieros',
  'inventarios',
  'impuestos_por_recuperar',
  'ppe',
  'propiedades_inversion',
  'activos_intangibles',
  'activos_biologicos',
  'inversiones_asociadas',
  'acreedores_comerciales',
  'pasivos_financieros',
  'impuestos_corrientes',
  'provisiones',
  'patrimonio',
]);

const NIIF_ERR_FUNCION_IDS = new Set([
  'ingresos_ordinarios',
  'costo_ventas',
  'otros_ingresos_funcion',
  'gastos_administracion',
  'gastos_ventas',
  'ingresos_financieros',
  'costos_financieros',
  'resultado_reajuste',
  'impuesto_ganancias',
]);

const NIIF_ERR_NATURALEZA_IDS = new Set([
  'ingresos_ordinarios',
  'otros_ingresos_naturaleza',
  'materias_primas',
  'depreciacion_amortizacion',
  'beneficios_empleados',
  'otros_gastos_naturaleza',
  'otras_perdidas',
  'costos_financieros',
  'diferencia_cambio',
  'impuesto_ganancias',
]);

function currentYear() {
  return Number(today().slice(0, 4));
}

function parseCashCodes(raw) {
  if (raw === undefined || raw === null) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed
      .map((code) => String(code === null || code === undefined ? '' : code).trim())
      .filter((code) => code !== '');
  } catch {
    return null;
  }
}

function cashAccountCodesFor(db, ownerId, accounts) {
  if (ownerId === null || ownerId === undefined) return [];
  const stored = parseCashCodes(settingsRepo.get(db, `cash_accounts_${ownerId}`));
  const codes = stored === null ? DEFAULT_CASH_ACCOUNT_CODES.slice() : stored;
  const existing = new Set(
    accounts
      .filter((account) => Number(account.ownerId) === Number(ownerId))
      .map((account) => account.code),
  );
  return codes.filter((code, index) => existing.has(code) && codes.indexOf(code) === index);
}

function defaultNiifClassification(code) {
  const value = String(code || '');
  const first = value.charAt(0);
  if (first === '4' || first === '5' || first === '6') return null;
  if (first === '3') return 'patrimonio';
  if (value.startsWith('101')) {
    if (/^10101/.test(value)) return 'efectivo_equivalentes';
    if (/^10102(10|20)/.test(value)) return 'activos_financieros';
    if (/^10103(10|20|50|51|52|53|70|80)/.test(value)) return 'deudores_comerciales';
    if (/^10104(01|15|20|30|31|32)/.test(value)) return 'deudores_comerciales';
    if (/^101044[01]/.test(value)) return 'impuestos_por_recuperar';
    if (/^10105/.test(value)) return 'deudores_comerciales';
    if (/^10106/.test(value)) return 'inventarios';
    if (/^10107/.test(value)) return 'activos_biologicos';
    if (/^10108/.test(value)) return 'impuestos_por_recuperar';
    if (/^10109/.test(value)) return 'deudores_comerciales';
    return 'deudores_comerciales';
  }
  if (value.startsWith('102')) {
    if (/^10201/.test(value)) return 'activos_financieros';
    if (/^10202|^10203|^10204/.test(value)) return 'deudores_comerciales';
    if (/^10205/.test(value)) return 'inversiones_asociadas';
    if (/^10206|^10207/.test(value)) return 'activos_intangibles';
    if (/^10208/.test(value)) return 'ppe';
    if (/^10209/.test(value)) return 'activos_biologicos';
    if (/^10210/.test(value)) return 'propiedades_inversion';
    if (/^10211/.test(value)) return 'impuestos_corrientes';
    return 'ppe';
  }
  if (value.startsWith('201')) {
    if (/^20101/.test(value)) return 'pasivos_financieros';
    if (/^20102/.test(value)) return 'acreedores_comerciales';
    if (/^2010230|^2010299|^2010910|^2010911|^2010920|^2010925|^2010930|^2010940|^2010990/.test(value)) return 'impuestos_corrientes';
    if (/^20104|^20105|^20110|^20111/.test(value)) return 'acreedores_comerciales';
    return 'acreedores_comerciales';
  }
  if (value.startsWith('202')) {
    if (/^20206/.test(value)) return 'provisiones';
    if (/^20201|^20202|^20203/.test(value)) return 'pasivos_financieros';
    return 'pasivos_financieros';
  }
  return null;
}

function parseNiifEsfMap(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function niifEsfMappingFor(db, ownerId, accounts) {
  if (ownerId === null || ownerId === undefined) return {};
  const ownerAccounts = accounts.filter((account) => Number(account.ownerId) === Number(ownerId));
  const base = {};
  ownerAccounts.forEach((account) => {
    const classification = defaultNiifClassification(account.code);
    if (classification) base[String(account.id)] = classification;
  });
  const stored = parseNiifEsfMap(settingsRepo.get(db, `niif_esf_map_${ownerId}`));
  if (!stored) return base;
  const validIds = new Set(ownerAccounts.map((account) => String(account.id)));
  Object.keys(stored).forEach((key) => {
    const value = stored[key];
    if (!validIds.has(key)) return;
    if (typeof value === 'string' && NIIF_ESF_CLASSIFICATION_IDS.has(value)) base[key] = value;
    else if (value === null || value === '') delete base[key];
  });
  return base;
}

function defaultNiifErrLineId(code, kind) {
  const c = String(code || '');
  const first = c.charAt(0);
  if (first !== '4' && first !== '5' && first !== '6') return null;
  if (/^4010[1-3]/.test(c) || /^4010602/.test(c)) return 'ingresos_ordinarios';
  if (/^40106/.test(c)) return kind === 'naturaleza' ? 'otros_ingresos_naturaleza' : 'otros_ingresos_funcion';
  if (/^4012[1-3]/.test(c)) return 'ingresos_financieros';
  if (/^40124/.test(c)) return kind === 'naturaleza' ? 'diferencia_cambio' : 'resultado_reajuste';
  if (/^40125/.test(c)) return kind === 'naturaleza' ? 'diferencia_cambio' : 'resultado_reajuste';
  if (/^40193/.test(c)) return kind === 'naturaleza' ? 'otras_perdidas' : 'otros_ingresos_funcion';
  if (/^40102/.test(c) || /^4010250/.test(c)) return kind === 'naturaleza' ? 'materias_primas' : 'costo_ventas';
  if (/^401081[0-8]/.test(c)) return kind === 'naturaleza' ? 'beneficios_empleados' : 'gastos_administracion';
  if (/^4010895/.test(c)) return kind === 'naturaleza' ? 'depreciacion_amortizacion' : 'gastos_administracion';
  if (/^4010822/.test(c)) return kind === 'naturaleza' ? 'beneficios_empleados' : 'gastos_administracion';
  if (/^401089|^401090|^401091[0-7]|^40107|^40108|^40109/.test(c)) return kind === 'naturaleza' ? 'otros_gastos_naturaleza' : 'gastos_administracion';
  if (/^4010999|^4019101/.test(c)) return 'impuesto_ganancias';
  if (/^4011021/.test(c)) return kind === 'naturaleza' ? 'otros_gastos_naturaleza' : 'gastos_administracion';
  if (/^4012210/.test(c)) return 'costos_financieros';
  if (/^4019320/.test(c)) return kind === 'naturaleza' ? 'otras_perdidas' : 'gastos_administracion';
  if (kind === 'naturaleza') return (first === '5' || first === '6') ? 'otros_gastos_naturaleza' : null;
  return (first === '5' || first === '6') ? 'gastos_administracion' : null;
}

function niifErrMappingFor(db, ownerId, accounts, kind) {
  if (ownerId === null || ownerId === undefined) return {};
  const ownerAccounts = accounts.filter((account) => Number(account.ownerId) === Number(ownerId));
  const base = {};
  ownerAccounts.forEach((account) => {
    const lineId = defaultNiifErrLineId(account.code, kind);
    if (lineId) base[String(account.id)] = lineId;
  });
  const settingKey = kind === 'naturaleza' ? `niif_err_naturaleza_map_${ownerId}` : `niif_err_funcion_map_${ownerId}`;
  const stored = parseNiifEsfMap(settingsRepo.get(db, settingKey));
  if (!stored) return base;
  const validIds = new Set(ownerAccounts.map((account) => String(account.id)));
  const validLines = kind === 'naturaleza' ? NIIF_ERR_NATURALEZA_IDS : NIIF_ERR_FUNCION_IDS;
  Object.keys(stored).forEach((key) => {
    const value = stored[key];
    if (!validIds.has(key)) return;
    if (typeof value === 'string' && validLines.has(value)) base[key] = value;
    else if (value === null || value === '') delete base[key];
  });
  return base;
}

function pick(row, names, fallback) {
  for (const name of names) {
    if (row[name] !== undefined && row[name] !== null) return row[name];
  }
  return fallback;
}

function getSnapshot(db) {
  const settings = settingsRepo.all(db);
  const owners = ownersRepo.list(db);
  const accounts = accountsRepo.list(db);
  const workingYear = Number(settings.working_year);
  const activeOwnerId = Number(settings.active_owner_id);
  const resolvedOwnerId = owners.some((owner) => owner.id === activeOwnerId)
    ? activeOwnerId
    : (owners.find((owner) => owner.isActive) || owners[0] || {}).id || null;
  return {
    owners,
    accounts,
    entities: mastersRepo.entities.list(db),
    documentTypes: mastersRepo.documentTypes.list(db),
    documents: documentsRepo.list(db),
    journals: journalsRepo.list(db),
    journalEntries: journalsRepo.entries.listAll(db),
    closingAdjustments: closingAdjustmentsRepo.listAll(db),
    templates: templatesRepo.templates.list(db),
    templateItems: templatesRepo.items.list(db),
    settings: {
      workingYear: Number.isInteger(workingYear) && workingYear >= 2000 ? workingYear : currentYear(),
      activeOwnerId: resolvedOwnerId,
      cashAccountCodes: cashAccountCodesFor(db, resolvedOwnerId, accounts),
      niifEsfMapping: niifEsfMappingFor(db, resolvedOwnerId, accounts),
      niifErrFuncionMapping: niifErrMappingFor(db, resolvedOwnerId, accounts, 'funcion'),
      niifErrNaturalezaMapping: niifErrMappingFor(db, resolvedOwnerId, accounts, 'naturaleza'),
    },
  };
}

function seedTemplate(db) {
  let template = templatesRepo.templates.bySlug(db, 'standard_pyme');
  if (!template) {
    template = templatesRepo.templates.create(db, {
      slug: 'standard_pyme',
      name: 'Plan estándar PYME',
      description: 'Plan de cuentas estándar para PYME',
    });
  }
  if (templatesRepo.items.list(db, template.id).length === 0) {
    seedAccountsData.forEach((item) => templatesRepo.items.create(db, {
      templateId: template.id,
      code: String(item.code),
      name: String(item.name),
      category: String(item.category),
    }));
  }
  return template;
}

function seedIfEmpty(db) {
  const owners = ownersRepo.list(db);
  if (owners.length === 0) {
    return db.transaction(() => {
      const date = today();
      const owner = ownersRepo.create(db, {
        rut: '55555555-5',
        name: 'Test',
        isActive: true,
        accountPlanType: 'standard_pyme',
        startMonth: Number(date.slice(5, 7)),
        startYear: Number(date.slice(0, 4)),
      });
      seedAccountsData.forEach((item) => accountsRepo.create(db, {
        ownerId: owner.id,
        code: String(item.code),
        name: String(item.name),
        category: String(item.category),
      }));
      seedTemplate(db);
      settingsRepo.set(db, 'working_year', currentYear());
      settingsRepo.set(db, 'active_owner_id', owner.id);
      return getSnapshot(db);
    })();
  }
  if (settingsRepo.get(db, 'working_year') === undefined) settingsRepo.set(db, 'working_year', currentYear());
  const selected = ownersRepo.find(db, Number(settingsRepo.get(db, 'active_owner_id')));
  const owner = selected || ownersRepo.active(db) || owners[0];
  if (owner) {
    if (!owner.isActive) ownersRepo.setActiveOnly(db, owner.id);
    settingsRepo.set(db, 'active_owner_id', owner.id);
  } else {
    settingsRepo.set(db, 'active_owner_id', null);
  }
  return getSnapshot(db);
}

function clearAll(db) {
  db.exec(`
    DELETE FROM journal_entries;
    DELETE FROM journals;
    DELETE FROM vc_documents;
    DELETE FROM account_template_items;
    DELETE FROM account_templates;
    DELETE FROM accounts;
    DELETE FROM document_types;
    DELETE FROM entities;
    DELETE FROM owners;
    DELETE FROM settings;
    DELETE FROM sqlite_sequence;
  `);
}

function normalizeSnapshot(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('El estado JSON no es válido.');
  const source = raw.snapshot && typeof raw.snapshot === 'object' ? raw.snapshot : raw;
  const collection = (a, b) => (Array.isArray(source[a]) ? source[a] : (Array.isArray(source[b]) ? source[b] : []));
  const settings = source.settings && typeof source.settings === 'object' ? source.settings : {};
  const owners = collection('owners', 'owners').map((row) => ({
    id: Number(pick(row, ['id'], 0)),
    rut: String(pick(row, ['rut'], '')),
    name: String(pick(row, ['name'], '')),
    isActive: Boolean(pick(row, ['isActive', 'is_active'], false)),
    accountPlanType: String(pick(row, ['accountPlanType', 'account_plan_type'], 'standard_pyme')),
    startMonth: Number(pick(row, ['startMonth', 'start_month'], 1)),
    startYear: Number(pick(row, ['startYear', 'start_year'], currentYear())),
  }));
  const accounts = collection('accounts', 'accounts').map((row) => ({
    id: Number(pick(row, ['id'], 0)),
    ownerId: Number(pick(row, ['ownerId', 'owner_id'], 0)),
    code: String(pick(row, ['code'], '')),
    name: String(pick(row, ['name'], '')),
    category: String(pick(row, ['category'], 'activo')),
  }));
  const entities = collection('entities', 'entities').map((row) => ({
    id: Number(pick(row, ['id'], 0)),
    rut: String(pick(row, ['rut'], '')),
    name: String(pick(row, ['name'], '')),
  }));
  const documentTypes = collection('documentTypes', 'document_types').map((row) => ({
    id: Number(pick(row, ['id'], 0)),
    doctype: Number(pick(row, ['doctype', 'document_type'], 0)),
    name: String(pick(row, ['name'], '')),
  }));
  const documents = collection('documents', 'vc_documents').map((row) => ({
    id: Number(pick(row, ['id'], 0)),
    ownerId: Number(pick(row, ['ownerId', 'owner_id'], 0)),
    monthRegister: Number(pick(row, ['monthRegister', 'month_register'], 1)),
    yearRegister: Number(pick(row, ['yearRegister', 'year_register'], currentYear())),
    typeVc: String(pick(row, ['typeVc', 'type_vc'], 'C')),
    entityId: Number(pick(row, ['entityId', 'entity_id'], 0)),
    documentTypeId: Number(pick(row, ['documentTypeId', 'document_type_id', 'doctype'], 0)),
    folio: Number(pick(row, ['folio'], 0)),
    date: String(pick(row, ['date'], '')),
    rutRef: nullable(pick(row, ['rutRef', 'rut_ref'], null)),
    folioRef: pick(row, ['folioRef', 'folio_ref'], null),
    tdRef: pick(row, ['tdRef', 'td_ref'], null),
    dateCentralize: nullable(pick(row, ['dateCentralize', 'date_centralize'], null)),
    net: num(pick(row, ['net'], 0)),
    exempt: num(pick(row, ['exempt'], 0)),
    vatRec: num(pick(row, ['vatRec', 'vat_rec'], 0)),
    vatNoRec: num(pick(row, ['vatNoRec', 'vat_no_rec'], 0)),
    plusOthTax: num(pick(row, ['plusOthTax', 'plus_oth_tax'], 0)),
    minusOthTax: num(pick(row, ['minusOthTax', 'minus_oth_tax'], 0)),
    total: num(pick(row, ['total'], 0)),
  }));
  const journals = collection('journals', 'journals').map((row) => ({
    id: Number(pick(row, ['id'], 0)),
    ownerId: Number(pick(row, ['ownerId', 'owner_id'], 0)),
    vcDocumentId: pick(row, ['vcDocumentId', 'vc_document_id'], null) === null
      ? null
      : Number(pick(row, ['vcDocumentId', 'vc_document_id'], null)),
    refDocPayed: pick(row, ['refDocPayed', 'ref_doc_payed'], null) === null
      ? null
      : Number(pick(row, ['refDocPayed', 'ref_doc_payed'], null)),
    year: Number(pick(row, ['year'], currentYear())),
    entryNumber: Number(pick(row, ['entryNumber', 'entry_number'], 1)),
    date: String(pick(row, ['date'], '')),
    description: nullable(pick(row, ['description'], null)),
    totalDebit: num(pick(row, ['totalDebit', 'total_debit'], 0)),
    totalCredit: num(pick(row, ['totalCredit', 'total_credit'], 0)),
    isBalanced: Boolean(pick(row, ['isBalanced', 'is_balanced'], true)),
  }));
  const journalEntries = collection('journalEntries', 'journal_entries').map((row) => ({
    id: Number(pick(row, ['id'], 0)),
    journalId: Number(pick(row, ['journalId', 'journal_id'], 0)),
    accountCode: String(pick(row, ['accountCode', 'account_code'], '')),
    componentName: String(pick(row, ['componentName', 'component_name'], 'manual')),
    debit: num(pick(row, ['debit'], 0)),
    credit: num(pick(row, ['credit'], 0)),
    taxBaseOverride: pick(row, ['taxBaseOverride', 'tax_base_override'], null) === null
      ? null
      : num(pick(row, ['taxBaseOverride', 'tax_base_override'], null)),
  }));
  const templates = collection('templates', 'templates').map((row) => ({
    id: Number(pick(row, ['id'], 0)),
    slug: String(pick(row, ['slug'], '')),
    name: String(pick(row, ['name'], '')),
    description: nullable(pick(row, ['description'], null)),
  }));
  const templateItems = collection('templateItems', 'template_items').map((row) => ({
    id: Number(pick(row, ['id'], 0)),
    templateId: Number(pick(row, ['templateId', 'account_template_id', 'template_id'], 0)),
    code: String(pick(row, ['code'], '')),
    name: String(pick(row, ['name'], '')),
    category: String(pick(row, ['category'], 'activo')),
  }));
  const workingYear = Number(pick(settings, ['workingYear', 'working_year'], currentYear()));
  const activeOwnerIdRaw = pick(settings, ['activeOwnerId', 'active_owner_id'], null);
  const cashCodesRaw = pick(settings, ['cashAccountCodes', 'cash_account_codes'], null);
  const cashAccountCodes = Array.isArray(cashCodesRaw)
    ? cashCodesRaw
      .map((code) => String(code === null || code === undefined ? '' : code).trim())
      .filter((code) => code !== '')
    : null;
  return {
    owners,
    accounts,
    entities,
    documentTypes,
    documents,
    journals,
    journalEntries,
    templates,
    templateItems,
    settings: {
      workingYear: Number.isInteger(workingYear) && workingYear >= 2000 ? workingYear : currentYear(),
      activeOwnerId: activeOwnerIdRaw === null || activeOwnerIdRaw === undefined || activeOwnerIdRaw === ''
        ? null
        : Number(activeOwnerIdRaw),
      cashAccountCodes,
    },
  };
}

function replace(db, rawSnapshot) {
  const snapshot = normalizeSnapshot(rawSnapshot);
  return db.transaction(() => {
    clearAll(db);
    const documentTypes = snapshot.documentTypes.slice();
    const known = new Set(documentTypes.map((item) => item.doctype));
    snapshot.documents.forEach((document) => {
      if (known.has(document.documentTypeId)) return;
      known.add(document.documentTypeId);
      documentTypes.push({
        id: Math.max(0, ...documentTypes.map((item) => item.id)) + 1,
        doctype: document.documentTypeId,
        name: `Documento ${document.documentTypeId}`,
      });
    });
    const timestamp = new Date().toISOString();
    snapshot.owners.forEach((row) => ownersRepo.insertWithId(db, row));
    snapshot.entities.forEach((row) => mastersRepo.entities.insertWithId(db, row));
    documentTypes.forEach((row) => mastersRepo.documentTypes.insertWithId(db, row));
    snapshot.accounts.forEach((row) => accountsRepo.insertWithId(db, row));
    snapshot.templates.forEach((row) => templatesRepo.templates.insertWithId(db, row));
    snapshot.templateItems.forEach((row) => templatesRepo.items.insertWithId(db, row));
    snapshot.documents.forEach((row) => documentsRepo.insertWithId(db, row));
    snapshot.journals.forEach((row) => journalsRepo.insertWithId(db, row, timestamp));
    snapshot.journalEntries.forEach((row) => journalsRepo.entries.insertWithId(db, row, timestamp));
    const active = snapshot.owners.find((owner) => owner.id === snapshot.settings.activeOwnerId);
    if (active) ownersRepo.setActiveOnly(db, active.id);
    settingsRepo.set(db, 'working_year', snapshot.settings.workingYear);
    settingsRepo.set(db, 'active_owner_id', active ? active.id : null);
    if (active && Array.isArray(snapshot.settings.cashAccountCodes)) {
      settingsRepo.set(
        db,
        `cash_accounts_${active.id}`,
        JSON.stringify(snapshot.settings.cashAccountCodes),
      );
    }
    return getSnapshot(db);
  })();
}

function reset(db) {
  return db.transaction(() => {
    clearAll(db);
    seedIfEmpty(db);
    return getSnapshot(db);
  })();
}

function documentTypeName(doctype) {
  const names = {
    33: 'Factura Electrónica',
    34: 'Factura Exenta',
    39: 'Boleta Electrónica',
    41: 'Boleta Exenta',
    52: 'Guía de Despacho',
    56: 'Nota de Crédito',
    61: 'Nota de Débito',
    110: 'Factura de Exportación',
    111: 'Nota de Crédito de Exportación',
  };
  return names[Number(doctype)] || `Documento ${doctype}`;
}

module.exports = {
  seedAccountsData,
  DEFAULT_CASH_ACCOUNT_CODES,
  currentYear,
  getSnapshot,
  seedTemplate,
  seedIfEmpty,
  clearAll,
  normalizeSnapshot,
  replace,
  reset,
  documentTypeName,
  parseDate,
};
