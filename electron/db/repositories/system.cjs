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

const DEFAULT_CASH_ACCOUNT_CODES = ['1010101', '1010102', '1010103'];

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
    templates: templatesRepo.templates.list(db),
    templateItems: templatesRepo.items.list(db),
    settings: {
      workingYear: Number.isInteger(workingYear) && workingYear >= 2000 ? workingYear : currentYear(),
      activeOwnerId: resolvedOwnerId,
      cashAccountCodes: cashAccountCodesFor(db, resolvedOwnerId, accounts),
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
