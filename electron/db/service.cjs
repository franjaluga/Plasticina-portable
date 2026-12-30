'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const utils = require('./utils.cjs');
const systemRepo = require('./repositories/system.cjs');
const ownersRepo = require('./repositories/owners.cjs');
const accountsRepo = require('./repositories/accounts.cjs');
const mastersRepo = require('./repositories/masters.cjs');
const documentsRepo = require('./repositories/documents.cjs');
const journalsRepo = require('./repositories/journals.cjs');
const templatesRepo = require('./repositories/templates.cjs');
const settingsRepo = require('./repositories/settings.cjs');
const closingAdjustmentsRepo = require('./repositories/closing-adjustments.cjs');
const Database = require('better-sqlite3');
const schemaModule = require('./schema.cjs');
const migrationModule = require('./migration.cjs');
const periodsRepo = require('./repositories/periods.cjs');
const quickJournalsRepo = require('./repositories/quick-journals.cjs');
const journalShortcutsRepo = require('./repositories/journal-shortcuts.cjs');
const taxPatternsRepo = require('./repositories/tax-patterns.cjs');
const documentTaxesRepo = require('./repositories/document-taxes.cjs');
const modulesModule = require('./modules.cjs');
const contaRjCompat = require('./compat/conta-rj.cjs');

const CATEGORIES = new Set(accountsRepo.CATEGORIES);
const MAX_IMPORT_ROWS = 2000;
const GENERIC_CUSTOMER_RUT = '66666666-6';
const GENERIC_CUSTOMER_NAME = 'cliente con boletas';
const DOCTYPE_NAMES = {
  33: 'Factura Electrónica',
  34: 'Factura Exenta',
  39: 'Boleta Electrónica',
  41: 'Boleta Exenta',
  56: 'Nota de Débito Electrónica',
  61: 'Nota de Crédito Electrónica',
  110: 'Factura de Exportación',
  111: 'Nota de Débito de Exportación',
  112: 'Nota de Crédito de Exportación',
};

function isCreditNoteDocument(document) {
  return document.documentTypeId === 61 || document.documentTypeId === 112;
}

function signedDocumentAmount(document, amount) {
  return isCreditNoteDocument(document) ? -amount : amount;
}

function cashBookDefaultRule(side) {
  return side === 'V'
    ? {
      incluir: true, sentido: 'ingreso', tipoOperacion: 1,
      registro: 'RV', glosa: 'Cobro a clientes', baseMode: 'prorrateada',
    }
    : {
      incluir: true, sentido: 'egreso', tipoOperacion: 2,
      registro: 'RC', glosa: 'Pago a Proveedores', baseMode: 'prorrateada',
    };
}

function cashBookDefaultManualRule() {
  return { incluir: true, exigirBase: true, glosaFallback: 'Asiento manual' };
}

function cashBookDefaultClosingRule() {
  return {
    incluirAC: true, incluirB: true, incluirD: true, tasaBbp: 4000, tasaDbp: 1000,
  };
}

function sanitizeCashBookRule(raw, side) {
  const base = cashBookDefaultRule(side);
  if (!raw || typeof raw !== 'object') return base;
  return {
    incluir: typeof raw.incluir === 'boolean' ? raw.incluir : base.incluir,
    sentido: raw.sentido === 'ingreso' || raw.sentido === 'egreso' ? raw.sentido : base.sentido,
    tipoOperacion: raw.tipoOperacion === 1 || raw.tipoOperacion === 2 ? raw.tipoOperacion : base.tipoOperacion,
    registro: raw.registro === 'RV' || raw.registro === 'RC' ? raw.registro : base.registro,
    glosa: typeof raw.glosa === 'string' && raw.glosa.trim() !== '' ? raw.glosa : base.glosa,
    baseMode: ['prorrateada', 'pagado', 'cero'].includes(raw.baseMode) ? raw.baseMode : base.baseMode,
  };
}

function sanitizeCashBookManualRule(raw) {
  const base = cashBookDefaultManualRule();
  if (!raw || typeof raw !== 'object') return base;
  return {
    incluir: typeof raw.incluir === 'boolean' ? raw.incluir : base.incluir,
    exigirBase: typeof raw.exigirBase === 'boolean' ? raw.exigirBase : base.exigirBase,
    glosaFallback: typeof raw.glosaFallback === 'string' && raw.glosaFallback.trim() !== ''
      ? raw.glosaFallback
      : base.glosaFallback,
  };
}

function sanitizeCashBookClosingRule(raw) {
  const base = cashBookDefaultClosingRule();
  if (!raw || typeof raw !== 'object') return base;
  const tasa = (value, fallback) => (Number.isInteger(value) && value >= 0 && value <= 10000 ? value : fallback);
  return {
    incluirAC: typeof raw.incluirAC === 'boolean' ? raw.incluirAC : base.incluirAC,
    incluirB: typeof raw.incluirB === 'boolean' ? raw.incluirB : base.incluirB,
    incluirD: typeof raw.incluirD === 'boolean' ? raw.incluirD : base.incluirD,
    tasaBbp: tasa(raw.tasaBbp, base.tasaBbp),
    tasaDbp: tasa(raw.tasaDbp, base.tasaDbp),
  };
}

function resolveCashBookVersion(versions, periodKey) {
  if (!Array.isArray(versions)) return null;
  let best = null;
  versions.forEach((version) => {
    if (!version || typeof version !== 'object') return;
    if (version.effectiveFrom !== null && version.effectiveFrom !== undefined
      && String(version.effectiveFrom) > String(periodKey)) return;
    if (!best || String(version.savedAt || '') >= String(best.savedAt || '')) best = version;
  });
  return best;
}

function resolveCashBookRule(versions, periodKey, doctype, side) {
  const version = resolveCashBookVersion(versions, periodKey);
  const raw = version && version.byKey ? version.byKey[`${doctype}:${side}`] : null;
  return sanitizeCashBookRule(raw, side);
}

function resolveCashBookManualRule(versions, periodKey) {
  const version = resolveCashBookVersion(versions, periodKey);
  return sanitizeCashBookManualRule(version ? version.manual : null);
}

function resolveCashBookClosingRule(versions, periodKey) {
  const version = resolveCashBookVersion(versions, periodKey);
  return sanitizeCashBookClosingRule(version ? version.closing : null);
}

function expenseOtherTaxesAmount(snap, document) {
  const posting = (snap.journals || []).find(
    (journal) => journal.ownerId === document.ownerId && journal.vcDocumentId === document.id,
  );
  if (!posting) return 0;
  const accountByCode = new Map(
    (snap.accounts || [])
      .filter((account) => account.ownerId === document.ownerId)
      .map((account) => [account.code, account]),
  );
  const gross = (snap.journalEntries || [])
    .filter((entry) => entry.journalId === posting.id
      && (entry.componentName === 'plusOthTax' || String(entry.componentName).startsWith('plusOthTax:')))
    .filter((entry) => {
      const account = accountByCode.get(entry.accountCode);
      return account && account.category === 'perdida';
    })
    .reduce((sum, entry) => sum + (entry.debit !== 0 ? entry.debit : entry.credit), 0);
  const headroom = Math.max(0, document.total - (document.net + document.exempt));
  return Math.min(Math.max(0, gross), headroom, Math.max(0, document.plusOthTax));
}

function cashBookClosingIncluded(rule, kind) {
  if (kind === 'a' || kind === 'c') return rule.incluirAC;
  if (kind === 'b') return rule.incluirB;
  if (kind === 'd') return rule.incluirD;
  return true;
}

function cashBookRateLabel(bp) {
  const pct = bp / 100;
  return Number.isInteger(pct) ? String(pct) : String(pct).replace('.', ',');
}
const REQUIRED_HEADERS = {
  purchases: ['Tipo Doc', 'RUT Proveedor', 'Razon Social', 'Folio', 'Fecha Docto', 'Monto Total'],
  'sales-invoice': ['Tipo Doc', 'Rut cliente', 'Razon Social', 'Folio', 'Fecha Docto', 'Monto Exento', 'Monto Neto', 'Monto IVA', 'Monto total'],
  'sales-boleta': ['Tipo Doc', 'RUT Receptor', 'Folio', 'Fecha Docto', 'Monto Exento', 'Monto Neto', 'Monto IVA', 'Monto Total'],
};
const FIELD_ALIASES = {
  monthRegister: ['mesregistro', 'monthregister', 'month_register', 'mes'],
  yearRegister: ['anoregistro', 'yearregister', 'year_register', 'ano'],
  typeVc: ['tipovc', 'typevc', 'type_vc', 'tipo'],
  rut: ['rutproveedor', 'rutcliente', 'rutreceptor', 'rut'],
  entityName: ['razonsocial', 'entityname', 'entity_name', 'nombre'],
  documentTypeId: ['tipodoc', 'documenttypeid', 'document_type_id', 'documenttypeid', 'doctype'],
  documentTypeName: ['nombredocumento', 'documenttypename', 'document_type_name'],
  folio: ['folio', 'nro', 'numero'],
  date: ['fechadocto', 'date', 'fecha'],
  rutRef: ['rutref', 'rut_ref'],
  folioRef: ['foliodoctoreferencia', 'folioref', 'folio_ref'],
  tdRef: ['tipodocreferencia', 'tdref', 'td_ref'],
  dateCentralize: ['fecharecepcion', 'datecentralize', 'date_centralize'],
  net: ['montoneto', 'net'],
  exempt: ['montoexento', 'exempt'],
  vatRec: ['montoivarecuperable', 'montoiva', 'vatrec', 'vat_rec'],
  vatNoRec: ['montoivanorecuperable', 'vatnorec', 'vat_no_rec'],
  plusOthTax: ['valorotroimpuesto', 'valorotroimp', 'plusothtax', 'plus_oth_tax'],
  taxCode: ['codigootroimpuesto', 'codotroimpuesto', 'codimp', 'codigoimpuesto', 'codigoimp'],
  taxRate: ['tasaotroimpuesto', 'tasaotroimp', 'tasa'],
  purchaseType: ['tipocompra', 'purchase_type'],
  minusOthTax: ['ivaretenidototal', 'minusothtax', 'minus_oth_tax'],
  total: ['montototal', 'total'],
};
const MAX_JOURNAL_IMPORT_ROWS = 5000;
const MAX_JOURNAL_LINES = 1000;
const JOURNAL_IMPORT_HEADERS = ['N° Asiento', 'Fecha', 'Glosa / Descripción', 'Código Cuenta', 'Nombre Cuenta', 'Debe', 'Haber'];
const JOURNAL_FIELD_ALIASES = {
  entryGroup: ['nasiento', 'numeroasiento', 'nroasiento', 'noasiento', 'asiento', 'asienton', 'numerocomprobante', 'nrocomprobante', 'comprobante', 'referencia', 'ref', 'entrynumber', 'entry', 'journalnumber', 'n'],
  date: ['fecha', 'fechacontable', 'fechaasiento', 'fechadocto', 'fechacontabilizacion', 'fechamovimiento', 'date'],
  description: ['glosa', 'glosadescripcion', 'glosadetalle', 'glosageneral', 'descripcion', 'descripcionasiento', 'detalle', 'concepto', 'description'],
  accountCode: ['codigocuenta', 'codigocontable', 'codcuenta', 'codcta', 'cuentacontable', 'cuenta', 'codigo', 'cod', 'cta', 'code', 'accountcode', 'account'],
  accountName: ['nombrecuenta', 'nombrecuentacontable', 'cuentacontablenombre', 'descripcioncuenta', 'nombre', 'accountname'],
  debit: ['debe', 'debitos', 'debito', 'cargo', 'cargos', 'debit', 'db'],
  credit: ['haber', 'creditos', 'credito', 'abono', 'abonos', 'credit', 'cr'],
};
const JOURNAL_FIELD_HEADERS = {
  entryGroup: 'N° Asiento',
  date: 'Fecha',
  description: 'Glosa / Descripción',
  accountCode: 'Código Cuenta',
  accountName: 'Nombre Cuenta',
  debit: 'Debe',
  credit: 'Haber',
};

const MAX_DOCUMENT_TAXES = 20;
const FALLBACK_TAX_ACCOUNTS = { C: '1010804', V: '2010925' };
const QUICK_JOURNAL_SLUGS = new Set(['iva-monthly']);
const IVA_ACCOUNTS = {
  debito: '2010920',
  credito: '1010802',
  pago: '2010230',
  remanente: '1010803',
  reajuste: '4012501',
};
const OPENING_PNL_ACCOUNT = '3020300';
const OPENING_ACCUMULATED_LOSS_ACCOUNT = '3020100';
const OPENING_ACCUMULATED_PROFIT_ACCOUNT = '3020200';

function createService(db) {
  function snapshot() {
    return systemRepo.getSnapshot(db);
  }

  function run(fn) {
    return db.transaction(fn)();
  }

  function privateTempDir() {
    const base = db.name && db.name !== ':memory:' ? path.dirname(db.name) : os.tmpdir();
    const dir = path.join(base, 'plasticina-tmp');
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    return dir;
  }

  function tempDbPath(prefix) {
    return path.join(privateTempDir(), `${prefix}-${crypto.randomUUID()}.sqlite`);
  }

  function backupCurrentDatabase(label) {
    if (!db.name || db.name === ':memory:') return null;
    const backupPath = path.join(privateTempDir(), `${label}-${new Date().toISOString().replace(/[:.]/g, '-')}.bak`);
    if (fs.existsSync(backupPath)) fs.unlinkSync(backupPath);
    db.prepare('VACUUM INTO ?').run(backupPath);
    try { fs.chmodSync(backupPath, 0o600); } catch { void 0; }
    return backupPath;
  }

  function workingYear() {
    return settingsRepo.getNumber(db, 'working_year', systemRepo.currentYear());
  }

  function requireActiveOwner() {
    return utils.requireActiveOwner({ active: () => ownersRepo.active(db) });
  }

  function monthPeriodKey(year, month) {
    return Number(year) * 12 + Number(month);
  }

  function documentPeriod(document) {
    if (!document) return null;
    const end = utils.monthEnd(document.yearRegister, document.monthRegister)
      || (document.dateCentralize ? utils.monthEnd(document.dateCentralize) : null)
      || utils.parseDate(document.date);
    if (!end) return null;
    return { year: Number(end.slice(0, 4)), month: Number(end.slice(5, 7)) };
  }

  function journalPeriod(journal) {
    if (!journal) return null;
    if (journal.vcDocumentId) {
      const document = documentsRepo.find(db, journal.vcDocumentId);
      const fromDocument = document ? documentPeriod(document) : null;
      if (fromDocument) return fromDocument;
    }
    const iso = utils.parseDate(journal.date);
    return iso ? { year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)) } : null;
  }

  function assertPeriodOpen(ownerId, year, month) {
    const owner = ownersRepo.find(db, ownerId);
    utils.assert(owner, 'La empresa asociada al movimiento no existe.');
    const startYear = Number(owner.startYear);
    utils.assert(
      Number(year) >= startYear,
      month === undefined || month === null
        ? `El año ${year} es anterior al inicio de actividades (${owner.startYear}).`
        : `El periodo ${periodLabel(month, year)} es anterior al inicio de actividades (${periodLabel(owner.startMonth, owner.startYear)}).`,
    );
    if (Number(year) === startYear && month !== undefined && month !== null) {
      utils.assert(
        Number(month) >= Number(owner.startMonth),
        `El periodo ${periodLabel(month, year)} es anterior al inicio de actividades (${periodLabel(owner.startMonth, owner.startYear)}).`,
      );
    }
    utils.assert(
      !periodsRepo.isClosed(db, ownerId, year),
      `El año ${year} está cerrado. Reabre el período antes de registrar movimientos.`,
    );
  }

  function assertJournalPeriodOpen(journal) {
    const period = journalPeriod(journal);
    if (period) assertPeriodOpen(journal.ownerId, period.year, period.month);
  }

  function assertEntryAccountsExist(ownerId, entries) {
    entries.forEach((entry) => {
      utils.assert(
        accountsRepo.byCode(db, ownerId, entry.accountCode),
        `La cuenta contable ${entry.accountCode} no existe para la empresa.`,
      );
    });
  }

  function assertActiveOwnerOfRecord(ownerId, label) {
    const owner = requireActiveOwner();
    utils.assert(owner.id === Number(ownerId), `${label} no pertenece a la empresa activa.`);
    return owner;
  }

  function pickValue(source, names, fallback) {
    for (const name of names) {
      if (source[name] !== undefined && source[name] !== null) return source[name];
    }
    return fallback;
  }

  function readInteger(value, label, min, max, errors) {
    if (!utils.isIntegerValue(value, min, max)) {
      errors.push(`El campo ${label} debe ser un número entero válido.`);
      return 0;
    }
    return Number(value);
  }

  function readText(value, label, max, errors, required) {
    const text = String(value === null || value === undefined ? '' : value).trim();
    if (text === '') {
      if (required) errors.push(`El campo ${label} es obligatorio.`);
      return '';
    }
    if (max && text.length > max) errors.push(`El campo ${label} no puede superar ${max} caracteres.`);
    return text;
  }

  function readNumber(value, label, errors, required) {
    if (value === null || value === undefined || String(value).trim() === '') {
      if (required) errors.push(`El campo ${label} es obligatorio.`);
      return 0;
    }
    const parsed = utils.parseAmount(value);
    if (!Number.isFinite(parsed)) {
      errors.push(`El campo ${label} debe ser numérico.`);
      return 0;
    }
    const entero = utils.pesosEnteros(value);
    if (entero === null) {
      errors.push(`El campo ${label} debe ser un monto entero en pesos, sin decimales.`);
      return 0;
    }
    return entero;
  }

  function readDate(value, label, errors) {
    const iso = utils.parseDate(value);
    if (!iso) errors.push(`El campo ${label} debe ser una fecha válida.`);
    return iso || '';
  }

  function normalizeTaxCode(value) {
    const text = String(value === null || value === undefined ? '' : value).trim();
    if (!/^\d{1,3}$/.test(text)) return null;
    const numeric = Number(text);
    return numeric > 0 ? String(numeric) : null;
  }

  function readTaxRateBp(value, label, errors) {
    if (value === null || value === undefined || String(value).trim() === '') return -1;
    const text = String(value).trim().replace(/%$/, '').replace(',', '.');
    if (!/^\d+(?:\.\d{1,2})?$/.test(text)) {
      errors.push(`${label} debe ser una tasa válida con hasta dos decimales.`);
      return -1;
    }
    const rateBp = Math.round(Number(text) * 100);
    if (!Number.isSafeInteger(rateBp) || rateBp > 100000) {
      errors.push(`${label} está fuera del rango permitido.`);
      return -1;
    }
    return rateBp;
  }

  function parseTaxRows(value, errors) {
    if (value === undefined || value === null) return [];
    utils.assert(Array.isArray(value), 'El detalle de otros impuestos no es válido.');
    utils.assert(value.length <= MAX_DOCUMENT_TAXES, `El documento no puede tener más de ${MAX_DOCUMENT_TAXES} impuestos adicionales.`);
    const merged = new Map();
    value.forEach((item, index) => {
      const row = item && typeof item === 'object' ? item : {};
      const label = `El impuesto adicional ${index + 1}`;
      const codeRaw = pickValue(row, ['code', 'codigo', 'codigoOtroImpuesto', 'codImp'], null);
      const amountRaw = pickValue(row, ['amount', 'monto', 'valor', 'value'], null);
      const rateRaw = pickValue(row, ['rate', 'tasa'], null);
      const rateBpRaw = pickValue(row, ['rateBp', 'rate_bp', 'tasabp'], null);
      const hasCode = codeRaw !== null && String(codeRaw).trim() !== '';
      const hasAmount = amountRaw !== null && String(amountRaw).trim() !== '';
      if (!hasCode && !hasAmount) return;
      if (!hasCode) {
        errors.push(`${label} debe indicar un código.`);
        return;
      }
      const code = normalizeTaxCode(codeRaw);
      if (!code) {
        errors.push(`${label} debe tener un código numérico de hasta tres dígitos.`);
        return;
      }
      if (!hasAmount) {
        errors.push(`${label} debe indicar un monto.`);
        return;
      }
      const amount = utils.pesosEnteros(amountRaw);
      if (amount === null || amount < 0) {
        errors.push(`${label} debe tener un monto entero en pesos mayor o igual a cero.`);
        return;
      }
      if (amount === 0) {
        errors.push(`${label} debe tener un monto mayor que cero.`);
        return;
      }
      let rateBp;
      if (rateBpRaw !== null && String(rateBpRaw).trim() !== '') {
        const numeric = Number(rateBpRaw);
        if (!Number.isSafeInteger(numeric) || numeric < -1 || numeric > 100000) {
          errors.push(`La tasa del impuesto adicional ${index + 1} está fuera del rango permitido.`);
          rateBp = -1;
        } else {
          rateBp = numeric;
        }
      } else {
        rateBp = readTaxRateBp(rateRaw, `La tasa del impuesto adicional ${index + 1}`, errors);
      }
      const key = `${code}:${rateBp}`;
      const existing = merged.get(key);
      if (existing) existing.amount += amount;
      else merged.set(key, { code, rateBp, amount });
    });
    return [...merged.values()];
  }

  function parseDocumentPayload(payload, expectedYear, errors, options) {
    const settings = options || {};
    const source = payload && typeof payload === 'object' ? payload : {};
    const monthRegister = readInteger(pickValue(source, ['monthRegister', 'month_register', 'monthregister', 'mes'], null), 'Mes de registro', 1, 12, errors);
    const yearRegister = readInteger(pickValue(source, ['yearRegister', 'year_register', 'yearregister', 'ano'], null), 'Año de registro', 2000, undefined, errors);
    const typeVc = String(pickValue(source, ['typeVc', 'type_vc', 'typevc', 'tipo'], '')).trim().toUpperCase();
    if (typeVc !== 'V' && typeVc !== 'C') errors.push('El tipo de documento debe ser V (venta) o C (compra).');
    const rut = readText(utils.normalizeRut(pickValue(source, ['rut', 'RUT'], '')), 'RUT', 12, errors, true);
    const entityName = readText(pickValue(source, ['entityName', 'entity_name', 'entityname', 'razonsocial'], ''), 'Razón social', 100, errors, true);
    const documentTypeId = readInteger(pickValue(source, ['documentTypeId', 'document_type_id', 'documenttypeid', 'doctype'], null), 'Tipo de documento', 1, undefined, errors);
    if (documentTypeId === 52) errors.push('Las guías de despacho (tipo de documento 52) no se controlan en la aplicación.');
    const folio = readInteger(pickValue(source, ['folio'], null), 'Folio', 1, undefined, errors);
    const date = readDate(pickValue(source, ['date', 'fecha'], ''), 'Fecha', errors);
    const net = readNumber(pickValue(source, ['net', 'neto'], 0), 'Monto Neto', errors, false);
    const exempt = readNumber(pickValue(source, ['exempt', 'exento'], 0), 'Monto Exento', errors, false);
    const vatRec = readNumber(pickValue(source, ['vatRec', 'vat_rec', 'vatrec'], 0), 'IVA recuperable', errors, false);
    const vatNoRec = readNumber(pickValue(source, ['vatNoRec', 'vat_no_rec', 'vatnorec'], 0), 'IVA no recuperable', errors, false);
    let plusOthTax = readNumber(pickValue(source, ['plusOthTax', 'plus_oth_tax', 'plusothtax'], 0), 'Otros impuestos', errors, false);
    const minusOthTax = readNumber(pickValue(source, ['minusOthTax', 'minus_oth_tax', 'minusothtax'], 0), 'Impuestos retenidos', errors, false);
    const total = readNumber(pickValue(source, ['total', 'montoTotal'], null), 'Monto Total', errors, true);
    const otherTaxes = parseTaxRows(pickValue(source, ['otherTaxes', 'other_taxes', 'taxes', 'impuestos'], undefined), errors);
    if (otherTaxes.length > 0) {
      const taxSum = otherTaxes.reduce((sum, tax) => sum + tax.amount, 0);
      if (settings.authoritativeTaxes !== false) plusOthTax = taxSum;
      else if (taxSum > plusOthTax) {
        errors.push(`El detalle de otros impuestos (${taxSum}) supera el total de otros impuestos (${plusOthTax}).`);
      }
    }
    [['Monto Neto', net], ['Monto Exento', exempt], ['IVA recuperable', vatRec], ['IVA no recuperable', vatNoRec], ['Otros impuestos', plusOthTax], ['Impuestos retenidos', minusOthTax]].forEach(([label, value]) => {
      if (value < 0) errors.push(`El campo ${label} no puede ser negativo.`);
    });
    if (total <= 0) errors.push('El campo Monto Total debe ser mayor que cero.');
    const components = net + exempt + vatRec + vatNoRec + plusOthTax - minusOthTax;
    if (components !== total) {
      errors.push(`El total no cuadra con los componentes (diferencia: ${total - components}).`);
    }
    const documentTypeName = String(pickValue(source, ['documentTypeName', 'document_type_name', 'documenttypename'], '')).trim()
      || DOCTYPE_NAMES[documentTypeId]
      || systemRepo.documentTypeName(documentTypeId);
    const rutRef = utils.nullable(pickValue(source, ['rutRef', 'rut_ref', 'rutref'], null));
    if (rutRef !== null && String(rutRef).trim().length > 10) errors.push('El campo RUT de referencia no puede superar 10 caracteres.');
    const folioRefRaw = pickValue(source, ['folioRef', 'folio_ref', 'folioref'], null);
    const folioRef = folioRefRaw === null || folioRefRaw === undefined || folioRefRaw === ''
      ? null
      : readInteger(folioRefRaw, 'Folio de referencia', 1, undefined, errors);
    const tdRefRaw = pickValue(source, ['tdRef', 'td_ref', 'tdref'], null);
    const tdRef = tdRefRaw === null || tdRefRaw === undefined || tdRefRaw === ''
      ? null
      : readInteger(tdRefRaw, 'Tipo de documento de referencia', 0, 99, errors);
    let dateCentralize = null;
    const centralizeRaw = utils.nullable(pickValue(source, ['dateCentralize', 'date_centralize', 'datecentralize'], null));
    if (centralizeRaw) {
      const parsed = utils.parseDate(centralizeRaw);
      if (!parsed) {
        errors.push('La fecha de centralización debe ser una fecha válida.');
      } else {
        dateCentralize = parsed;
        const year = Number(parsed.slice(0, 4));
        if (Number.isInteger(expectedYear) && year !== expectedYear) {
          errors.push(`El año de centralización (${year}) no corresponde al año del libro (${expectedYear}).`);
        }
      }
    }
    return {
      monthRegister,
      yearRegister,
      typeVc,
      rut,
      entityName,
      documentTypeId,
      documentTypeName,
      folio,
      date,
      rutRef,
      folioRef,
      tdRef,
      dateCentralize,
      net,
      exempt,
      vatRec,
      vatNoRec,
      plusOthTax,
      minusOthTax,
      total,
      otherTaxes,
    };
  }

  function normalizeDocumentInput(payload, options) {
    const settings = options || {};
    const errors = [];
    const document = parseDocumentPayload(
      payload,
      settings.centralizeYear === undefined ? workingYear() : settings.centralizeYear,
      errors,
      { authoritativeTaxes: true },
    );
    if (errors.length) throw new Error(errors[0]);
    return document;
  }

  function insertDocumentInternal(payload, options) {
    const settings = options || {};
    const document = settings.normalized
      ? payload
      : normalizeDocumentInput(payload, { centralizeYear: settings.centralizeYear });
    const owner = requireActiveOwner();
    utils.assert(
      document.yearRegister * 12 + document.monthRegister >= owner.startYear * 12 + owner.startMonth,
      `El periodo ${periodLabel(document.monthRegister, document.yearRegister)} es anterior al inicio de actividades (${periodLabel(owner.startMonth, owner.startYear)}).`,
    );
    if (document.dateCentralize) {
      const centralizeYear = Number(document.dateCentralize.slice(0, 4));
      const centralizeMonth = Number(document.dateCentralize.slice(5, 7));
      utils.assert(
        centralizeYear * 12 + centralizeMonth >= owner.startYear * 12 + owner.startMonth,
        `La fecha de centralización ${utils.formatDate(document.dateCentralize)} es anterior al inicio de actividades (${periodLabel(owner.startMonth, owner.startYear)}).`,
      );
    }
    const entity = mastersRepo.entities.findOrCreate(db, { rut: document.rut, name: document.entityName });
    const type = mastersRepo.documentTypes.findOrCreate(db, {
      doctype: document.documentTypeId,
      name: document.documentTypeName || DOCTYPE_NAMES[document.documentTypeId],
    });
    assertPeriodOpen(owner.id, document.yearRegister, document.monthRegister);
    if (documentsRepo.findByEntityTriple(db, entity.id, type.doctype, document.folio, owner.id)) {
      throw new Error('El documento con este RUT, tipo de documento y folio ya se encuentra registrado.');
    }
    const created = documentsRepo.create(db, Object.assign({}, document, {
      ownerId: owner.id,
      entityId: entity.id,
      documentTypeId: type.doctype,
    }));
    (document.otherTaxes || []).forEach((tax) => {
      documentTaxesRepo.create(db, {
        documentId: created.id,
        code: tax.code,
        rateBp: tax.rateBp,
        amount: tax.amount,
      });
    });
    return created;
  }

  function normalizeEntries(entries, fallback, ownerId) {
    utils.assert(Array.isArray(entries) && entries.length <= 1000, 'El asiento supera el límite de líneas por asiento.');
    const normalized = [];
    let totalDebit = 0;
    let totalCredit = 0;
    (Array.isArray(entries) ? entries : []).forEach((entry) => {
      const rawDebit = entry && entry.debit !== null && entry.debit !== undefined && entry.debit !== '' ? entry.debit : 0;
      const rawCredit = entry && entry.credit !== null && entry.credit !== undefined && entry.credit !== '' ? entry.credit : 0;
      const debit = utils.pesosEnteros(rawDebit);
      const credit = utils.pesosEnteros(rawCredit);
      utils.assert(debit !== null && credit !== null, 'Los montos del asiento deben ser enteros en pesos, sin decimales.');
      utils.assert(debit >= 0 && credit >= 0, 'No se permiten montos negativos en Debe ni en Haber.');
      utils.assert(!(debit > 0 && credit > 0), 'Cada fila del asiento debe registrar solo Debe o solo Haber.');
      const accountCode = String(entry && entry.accountCode !== undefined && entry.accountCode !== null ? entry.accountCode : '').trim();
      utils.assert(accountCode || (debit <= 0 && credit <= 0), 'Cada línea con monto debe tener una cuenta contable.');
      if (debit <= 0 && credit <= 0) return;
      const componentName = String(entry.componentName || entry.key || fallback).trim() || fallback;
      normalized.push({ accountCode, componentName, debit, credit });
      totalDebit += debit;
      totalCredit += credit;
    });
    utils.assert(totalDebit === totalCredit,
      `El asiento contable no está cuadrado. Total Debe: ${totalDebit}, Total Haber: ${totalCredit}.`);
    utils.assert(normalized.length >= 2, 'El asiento debe tener al menos dos líneas con monto.');
    utils.assert(totalDebit > 0, 'El asiento no puede registrar montos en cero.');
    if (ownerId !== undefined && ownerId !== null) assertEntryAccountsExist(ownerId, normalized);
    return { entries: normalized, totalDebit, totalCredit };
  }

  function insertJournalInternal(data, entries) {
    const timestamp = new Date().toISOString();
    const journal = journalsRepo.insert(db, data, timestamp);
    entries.forEach((entry) => journalsRepo.entries.create(db, journal.id, entry, timestamp));
    return journal;
  }

  function taxPatternMatches(pattern, code) {
    const text = String(pattern || '').trim();
    if (!text) return false;
    const escaped = text
      .split('*')
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('.*');
    return new RegExp(`^${escaped}$`, 'i').test(String(code));
  }

  function resolveTaxPattern(ownerId, code, typeVc, rateBp) {
    const taxRate = Number.isInteger(Number(rateBp)) ? Number(rateBp) : -1;
    const patterns = taxPatternsRepo.list(db, ownerId)
      .filter((pattern) => pattern.isActive && (pattern.appliesTo === typeVc || pattern.appliesTo === 'both'))
      .filter((pattern) => taxPatternMatches(pattern.pattern, code))
      .map((pattern) => {
        const sameRate = taxRate >= 0 && pattern.rateBp === taxRate;
        const anyRate = pattern.rateBp === -1;
        if (!sameRate && !anyRate) return null;
        return {
          pattern,
          rate: sameRate ? 2 : 1,
          exact: pattern.pattern.includes('*') ? 0 : 1,
          sameSide: pattern.appliesTo === typeVc ? 1 : 0,
          length: pattern.pattern.replace(/\*/g, '').length,
        };
      })
      .filter(Boolean);
    patterns.sort((left, right) => right.rate - left.rate
      || right.exact - left.exact
      || right.sameSide - left.sameSide
      || right.length - left.length
      || left.pattern.id - right.pattern.id);
    return patterns.length > 0 ? patterns[0].pattern : null;
  }

  function postDocumentInternal(id, netAccount, description) {
    const documentId = Number(id);
    const document = documentsRepo.find(db, documentId);
    utils.assert(document, `Documento con ID ${documentId} no encontrado.`);
    utils.assert(!journalsRepo.hasForDocument(db, document.id),
      `El documento con ID ${documentId} ya ha sido contabilizado previamente.`);
    const netCode = String(netAccount === undefined || netAccount === null ? '' : netAccount).trim();
    utils.assert(netCode !== '', 'No se ha especificado la cuenta contable para el Neto.');
    utils.assert(accountsRepo.byCode(db, document.ownerId, netCode),
      `La cuenta contable ${netCode} no existe para la empresa del documento.`);
    const owner = ownersRepo.find(db, document.ownerId);
    utils.assert(owner, 'El documento no tiene una empresa asociada, no se puede generar el asiento.');
    const closingDate = utils.monthEnd(document.yearRegister, document.monthRegister)
      || (document.dateCentralize ? utils.monthEnd(document.dateCentralize) : null)
      || utils.parseDate(document.date)
      || null;
    utils.assert(closingDate, 'El documento no tiene un periodo de cierre válido.');
    const closingYear = Number(closingDate.slice(0, 4));
    const closingMonth = Number(closingDate.slice(5, 7));
    utils.assert(closingYear * 12 + closingMonth >= owner.startYear * 12 + owner.startMonth,
      `El cierre de mes ${closingDate} es anterior al inicio de actividades de la empresa.`);
    assertPeriodOpen(owner.id, closingYear, closingMonth);
    const isCreditNote = isCreditNoteDocument(document);
    const sale = document.typeVc === 'V';
    const opposite = isCreditNote ? (sale ? 'debit' : 'credit') : (sale ? 'credit' : 'debit');
    const totalSide = isCreditNote ? (sale ? 'credit' : 'debit') : (sale ? 'debit' : 'credit');
    const mapping = {
      net: { accountCode: netCode, side: opposite },
      exempt: { accountCode: '4010120', side: opposite },
      vatRec: { accountCode: sale ? '2010920' : '1010802', side: opposite },
      vatNoRec: { accountCode: '4011021', side: opposite },
      minusOthTax: { accountCode: '1010804', side: totalSide },
      total: { accountCode: sale ? '1010401' : '2010201', side: totalSide },
    };
    Object.keys(mapping).forEach((component) => {
      const amount = document[component];
      utils.assert(Number.isInteger(amount) && amount >= 0, `El monto ${component} del documento debe ser un entero en pesos mayor o igual a cero.`);
      if (amount === 0) return;
      utils.assert(
        accountsRepo.byCode(db, document.ownerId, mapping[component].accountCode),
        `La cuenta contable ${mapping[component].accountCode} no existe para la empresa del documento. Créala en el plan de cuentas antes de contabilizar.`,
      );
    });
    utils.assert(document.total > 0, 'El documento no puede contabilizarse con total en cero.');
    const entries = [];
    const warnings = [];
    let totalDebit = 0;
    let totalCredit = 0;
    const addEntry = (accountCode, componentName, amount, side) => {
      if (amount === 0) return;
      const debit = side === 'debit' ? amount : 0;
      const credit = side === 'credit' ? amount : 0;
      totalDebit += debit;
      totalCredit += credit;
      entries.push({ accountCode, componentName, debit, credit });
    };
    Object.keys(mapping).forEach((component) => {
      addEntry(mapping[component].accountCode, component, document[component], mapping[component].side);
    });
    const fallbackAccount = FALLBACK_TAX_ACCOUNTS[document.typeVc] || FALLBACK_TAX_ACCOUNTS.C;
    const taxes = documentTaxesRepo.list(db, document.id);
    let detailedTotal = 0;
    taxes.forEach((tax) => {
      detailedTotal += tax.amount;
      const pattern = resolveTaxPattern(document.ownerId, tax.code, document.typeVc, tax.rateBp);
      let accountCode = pattern ? pattern.accountCode : fallbackAccount;
      if (!pattern) {
        warnings.push(`El impuesto ${tax.code} no tiene un patrón configurado; se usó la cuenta ${fallbackAccount}.`);
      } else {
        if (pattern.rateBp === -1 && tax.rateBp >= 0) {
          warnings.push(`El impuesto ${tax.code} (${(tax.rateBp / 100).toLocaleString('es-CL')}%) usó el patrón sin tasa; configúralo para esa tasa.`);
        }
      }
      if (pattern && !accountsRepo.byCode(db, document.ownerId, accountCode)) {
        warnings.push(`La cuenta ${accountCode} del patrón ${pattern.pattern} no existe; se usó la cuenta ${fallbackAccount}.`);
        accountCode = fallbackAccount;
      }
      utils.assert(
        accountsRepo.byCode(db, document.ownerId, accountCode),
        `La cuenta contable ${accountCode} no existe para la empresa del documento. Créala en el plan de cuentas antes de contabilizar.`,
      );
      addEntry(accountCode, `plusOthTax:${tax.code}`, tax.amount, opposite);
    });
    utils.assert(detailedTotal <= document.plusOthTax,
      `El detalle de otros impuestos (${detailedTotal}) supera el total del documento (${document.plusOthTax}).`);
    const fallbackAmount = document.plusOthTax - detailedTotal;
    if (fallbackAmount > 0) {
      utils.assert(
        accountsRepo.byCode(db, document.ownerId, fallbackAccount),
        `La cuenta contable ${fallbackAccount} no existe para la empresa del documento. Créala en el plan de cuentas antes de contabilizar.`,
      );
      warnings.push(taxes.length > 0
        ? `El detalle de otros impuestos no cubre ${fallbackAmount} pesos; se usó la cuenta ${fallbackAccount}.`
        : `El documento tiene otros impuestos sin detalle; se usó la cuenta ${fallbackAccount}.`);
      addEntry(fallbackAccount, 'plusOthTax', fallbackAmount, opposite);
    }
    utils.assert(totalDebit === totalCredit,
      `El asiento contable no está cuadrado. Total Debe: ${totalDebit}, Total Haber: ${totalCredit}.`);
    const journal = insertJournalInternal({
      ownerId: document.ownerId,
      vcDocumentId: document.id,
      refDocPayed: null,
      year: closingYear,
      entryNumber: journalsRepo.nextEntryNumber(db, document.ownerId, closingYear),
      date: closingDate,
      description: String(description || '').trim() || `Contabilización documento folio ${document.folio}`,
      totalDebit,
      totalCredit,
      isBalanced: true,
    }, entries);
    return { journal, warnings };
  }

  function planItemsFor(accountPlanType) {
    const template = templatesRepo.templates.bySlug(db, accountPlanType);
    if (template) {
      const items = templatesRepo.items.list(db, template.id);
      if (items.length) return items.map((item) => ({ code: item.code, name: item.name, category: item.category }));
    }
    return systemRepo.seedAccountsData.map((item) => ({
      code: String(item.code),
      name: String(item.name),
      category: String(item.category),
    }));
  }

  function maxWorkingYear() {
    return systemRepo.currentYear() + 1;
  }

  function clampWorkingYear(owner) {
    const current = workingYear();
    if (!owner) return;
    if (current < owner.startYear) settingsRepo.set(db, 'working_year', owner.startYear);
    else if (current > maxWorkingYear()) settingsRepo.set(db, 'working_year', maxWorkingYear());
  }

  function getSnapshot() {
    return snapshot();
  }

  function convertContaRj(payload) {
    const source = payload || {};
    utils.assert(source.bytes !== undefined && source.bytes !== null, 'Selecciona un archivo CSV de ContaRJ.');
    const size = typeof source.bytes.byteLength === 'number'
      ? source.bytes.byteLength
      : Array.isArray(source.bytes) ? source.bytes.length : 0;
    utils.assert(size <= 10000000, 'El archivo CSV es demasiado grande para convertir.');
    const result = contaRjCompat.convertContaRj(source.bytes);
    utils.assert(result.count > 0, 'No se encontraron asientos de diario en el archivo de ContaRJ.');
    return result;
  }

  function setWorkingYear(payload) {
    const errors = [];
    const year = readInteger(payload && payload.year, 'Año de trabajo', 2000, maxWorkingYear(), errors);
    if (errors.length) throw new Error(errors[0]);
    const owner = requireActiveOwner();
    if (year < owner.startYear) throw new Error(`El año de trabajo no puede ser anterior al inicio de actividades (${owner.startYear}).`);
    run(() => settingsRepo.set(db, 'working_year', year));
    return snapshot();
  }

  function setEnabledModules(payload) {
    const source = payload || {};
    utils.assert(Array.isArray(source.modules), 'La lista de módulos no es válida.');
    const known = new Set(modulesModule.MODULE_IDS);
    const selected = [];
    source.modules.forEach((value) => {
      const id = String(value === null || value === undefined ? '' : value).trim();
      utils.assert(known.has(id), `El módulo ${id || '(vacío)'} no es válido.`);
      if (!selected.includes(id)) selected.push(id);
    });
    utils.assert(selected.length > 0, 'Debes habilitar al menos un módulo.');
    const modules = modulesModule.expandModules(selected);
    run(() => settingsRepo.set(db, 'enabled_modules', JSON.stringify(modules)));
    return snapshot();
  }

  function setCountry(payload) {
    const country = modulesModule.normalizeCountry(payload && payload.country);
    utils.assert(country !== null, 'El país seleccionado no es válido.');
    const modules = modulesModule.expandModules(modulesModule.COUNTRY_PRESETS[country]);
    run(() => {
      settingsRepo.set(db, 'country', country);
      settingsRepo.set(db, 'enabled_modules', JSON.stringify(modules));
    });
    return snapshot();
  }

  function setCashAccounts(payload) {
    const owner = requireActiveOwner();
    const source = payload || {};
    const incoming = Array.isArray(source.codes) ? source.codes : [];
    const codes = [];
    incoming.forEach((value) => {
      const code = String(value === null || value === undefined ? '' : value).trim();
      if (!code) return;
      utils.assert(accountsRepo.byCode(db, owner.id, code), `La cuenta ${code} no existe para la empresa activa.`);
      if (!codes.includes(code)) codes.push(code);
    });
    run(() => settingsRepo.set(db, `cash_accounts_${owner.id}`, JSON.stringify(codes)));
    return snapshot();
  }

  function readStoredCashBookRuleVersions(ownerId) {
    const raw = settingsRepo.get(db, `cash_book_rules_${ownerId}`);
    if (raw === undefined || raw === null || String(raw).trim() === '') return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((item) => item && typeof item === 'object' && !Array.isArray(item))
        : [];
    } catch {
      return [];
    }
  }

  function validateCashBookRuleInput(raw, key) {
    utils.assert(raw && typeof raw === 'object' && !Array.isArray(raw), `La regla ${key} no es válida.`);
    utils.assert(typeof raw.incluir === 'boolean', `La regla ${key} debe indicar si el documento entra al libro de caja.`);
    utils.assert(raw.sentido === 'ingreso' || raw.sentido === 'egreso', `La regla ${key} tiene un sentido no válido.`);
    utils.assert(raw.tipoOperacion === 1 || raw.tipoOperacion === 2, `La regla ${key} tiene un tipo de operación no válido.`);
    utils.assert(raw.registro === 'RV' || raw.registro === 'RC', `La regla ${key} tiene un registro no válido.`);
    utils.assert(typeof raw.glosa === 'string' && raw.glosa.trim() !== '' && raw.glosa.trim().length <= 120,
      `La regla ${key} debe tener una glosa de 1 a 120 caracteres.`);
    utils.assert(['prorrateada', 'pagado', 'cero'].includes(raw.baseMode), `La regla ${key} tiene un modo de base no válido.`);
    return {
      incluir: raw.incluir,
      sentido: raw.sentido,
      tipoOperacion: raw.tipoOperacion,
      registro: raw.registro,
      glosa: raw.glosa.trim(),
      baseMode: raw.baseMode,
    };
  }

  function setCashBookRules(payload) {
    const owner = requireActiveOwner();
    const source = payload || {};
    utils.assert(typeof source.recalcular === 'boolean', 'Indica si las reglas recalculan el histórico o solo rigen desde ahora.');
    utils.assert(source.byKey && typeof source.byKey === 'object' && !Array.isArray(source.byKey),
      'Las reglas por tipo de documento no son válidas.');
    const byKey = {};
    Object.entries(source.byKey).forEach(([key, raw]) => {
      const match = /^(\d+):([VC])$/.exec(String(key));
      utils.assert(match, `La clave de regla ${key} no es válida.`);
      utils.assert(
        mastersRepo.documentTypes.byDoctype(db, Number(match[1]))
          || Object.prototype.hasOwnProperty.call(DOCTYPE_NAMES, Number(match[1])),
        `El tipo de documento ${match[1]} no existe.`,
      );
      byKey[key] = validateCashBookRuleInput(raw, key);
    });
    utils.assert(source.manual && typeof source.manual === 'object' && !Array.isArray(source.manual),
      'La regla de asientos manuales no es válida.');
    utils.assert(typeof source.manual.incluir === 'boolean', 'La regla de asientos manuales debe indicar si entran al libro de caja.');
    utils.assert(typeof source.manual.exigirBase === 'boolean', 'La regla de asientos manuales debe indicar si la base es obligatoria.');
    utils.assert(
      typeof source.manual.glosaFallback === 'string'
        && source.manual.glosaFallback.trim() !== ''
        && source.manual.glosaFallback.trim().length <= 120,
      'La regla de asientos manuales debe tener una glosa de 1 a 120 caracteres.',
    );
    const manual = {
      incluir: source.manual.incluir,
      exigirBase: source.manual.exigirBase,
      glosaFallback: source.manual.glosaFallback.trim(),
    };
    utils.assert(source.closing && typeof source.closing === 'object' && !Array.isArray(source.closing),
      'La regla de ajustes al cierre no es válida.');
    ['incluirAC', 'incluirB', 'incluirD'].forEach((field) => {
      utils.assert(typeof source.closing[field] === 'boolean', `La regla de ajustes al cierre debe indicar ${field}.`);
    });
    ['tasaBbp', 'tasaDbp'].forEach((field) => {
      utils.assert(Number.isInteger(source.closing[field]) && source.closing[field] >= 0 && source.closing[field] <= 10000,
        'Las tasas de los ajustes al cierre deben ser porcentajes entre 0 y 100.');
    });
    const closing = {
      incluirAC: source.closing.incluirAC,
      incluirB: source.closing.incluirB,
      incluirD: source.closing.incluirD,
      tasaBbp: source.closing.tasaBbp,
      tasaDbp: source.closing.tasaDbp,
    };
    const version = {
      effectiveFrom: source.recalcular ? null : utils.today().slice(0, 7),
      savedAt: new Date().toISOString(),
      byKey,
      manual,
      closing,
    };
    const versions = readStoredCashBookRuleVersions(owner.id);
    versions.push(version);
    run(() => settingsRepo.set(db, `cash_book_rules_${owner.id}`, JSON.stringify(versions)));
    return snapshot();
  }

  function closePeriod(payload) {
    const source = payload || {};
    const owner = requireActiveOwner();
    const errors = [];
    const year = readInteger(source.year, 'Año', 2000, maxWorkingYear(), errors);
    if (errors.length) throw new Error(errors[0]);
    utils.assert(year >= owner.startYear,
      `El año ${year} es anterior al inicio de actividades (${owner.startYear}).`);
    utils.assert(!periodsRepo.isClosed(db, owner.id, year),
      `El año ${year} ya está cerrado.`);
    for (let cursorYear = owner.startYear; cursorYear < year; cursorYear += 1) {
      utils.assert(periodsRepo.isClosed(db, owner.id, cursorYear),
        `Primero debes cerrar el año ${cursorYear}.`);
    }
    run(() => periodsRepo.close(db, owner.id, year, new Date().toISOString()));
    return snapshot();
  }

  function reopenPeriod(payload) {
    const source = payload || {};
    const owner = requireActiveOwner();
    const errors = [];
    const year = readInteger(source.year, 'Año', 2000, undefined, errors);
    if (errors.length) throw new Error(errors[0]);
    const period = periodsRepo.byPeriod(db, owner.id, year);
    utils.assert(period && period.reopenedAt === null,
      `El año ${year} no está cerrado.`);
    run(() => periodsRepo.reopen(db, owner.id, year, new Date().toISOString()));
    return snapshot();
  }

  function findCashBookEntry(entryId, owner) {
    const entry = journalsRepo.entries.find(db, entryId);
    utils.assert(entry, 'Movimiento del libro de caja no encontrado.');
    const journal = journalsRepo.find(db, entry.journalId);
    utils.assert(journal && journal.ownerId === owner.id, 'El movimiento no pertenece a la empresa activa.');
    utils.assert(journal.refDocPayed === null && !journal.vcDocumentId, 'Solo los movimientos de asientos manuales pueden definirse manualmente en el libro de caja.');
    return { entry, journal };
  }

  function readClosingAmount(source) {
    const raw = source.amount !== undefined ? source.amount : source.taxBase;
    utils.assert(raw !== null && raw !== undefined && String(raw).trim() !== '',
      'El monto que afecta la base imponible debe ser un número entero.');
    const parsed = utils.parseAmount(raw);
    utils.assert(Number.isInteger(parsed), 'El monto que afecta la base imponible debe ser un número entero.');
    return parsed;
  }

  function assertClosingKind(kind) {
    utils.assert(closingAdjustmentsRepo.KINDS.includes(kind), 'Selecciona el tipo de ajuste al cierre (art. 21).');
    return kind;
  }

  function setCashBookTaxBase(payload) {
    const source = payload || {};
    const owner = requireActiveOwner();
    const { entry, journal } = findCashBookEntry(source.entryId, owner);
    assertJournalPeriodOpen(journal);
    let value = null;
    if (source.taxBase !== null && source.taxBase !== undefined && String(source.taxBase).trim() !== '') {
      const parsed = utils.pesosEnteros(source.taxBase);
      utils.assert(parsed !== null, 'El monto que afecta la base imponible debe ser un número entero en pesos, sin decimales.');
      value = parsed;
    }
    utils.assert(!closingAdjustmentsRepo.bySourceEntry(db, entry.id),
      'Este movimiento tiene un ajuste al cierre asociado; edítalo o elimínalo desde Ajustes al cierre.');
    run(() => journalsRepo.entries.setTaxBaseOverride(db, entry.id, value));
    return snapshot();
  }

  function setCashBookTaxBaseExpanded(payload) {
    const source = payload || {};
    const owner = requireActiveOwner();
    const { entry, journal } = findCashBookEntry(source.entryId, owner);
    const kind = assertClosingKind(source.kind);
    const amount = readClosingAmount(source);
    utils.assert(!closingAdjustmentsRepo.bySourceEntry(db, entry.id),
      'Este movimiento ya tiene un ajuste al cierre asociado.');
    assertJournalPeriodOpen(journal);
    const year = Number(journal.date.slice(0, 4));
    assertPeriodOpen(owner.id, year, 12);
    const date = utils.monthEnd(year, 12);
    run(() => {
      journalsRepo.entries.setTaxBaseOverride(db, entry.id, amount);
      closingAdjustmentsRepo.create(db, {
        ownerId: owner.id,
        sourceEntryId: entry.id,
        year,
        date,
        kind,
        amount,
      }, new Date().toISOString());
    });
    return snapshot();
  }

  function updateClosingAdjustment(payload) {
    const source = payload || {};
    const owner = requireActiveOwner();
    const adjustment = closingAdjustmentsRepo.byId(db, source.id);
    utils.assert(adjustment, 'Ajuste al cierre no encontrado.');
    utils.assert(adjustment.ownerId === owner.id, 'El ajuste al cierre no pertenece a la empresa activa.');
    const kind = assertClosingKind(source.kind);
    const amount = readClosingAmount(source);
    assertPeriodOpen(owner.id, adjustment.year, 12);
    const entry = journalsRepo.entries.find(db, adjustment.sourceEntryId);
    utils.assert(entry, 'Movimiento de origen del ajuste al cierre no encontrado.');
    assertJournalPeriodOpen(journalsRepo.find(db, entry.journalId));
    run(() => {
      closingAdjustmentsRepo.update(db, adjustment.id, { kind, amount });
      journalsRepo.entries.setTaxBaseOverride(db, entry.id, amount);
    });
    return snapshot();
  }

  function deleteClosingAdjustment(payload) {
    const source = payload || {};
    const owner = requireActiveOwner();
    const adjustment = closingAdjustmentsRepo.byId(db, source.id);
    utils.assert(adjustment, 'Ajuste al cierre no encontrado.');
    utils.assert(adjustment.ownerId === owner.id, 'El ajuste al cierre no pertenece a la empresa activa.');
    assertPeriodOpen(owner.id, adjustment.year, 12);
    const originEntry = journalsRepo.entries.find(db, adjustment.sourceEntryId);
    if (originEntry) assertJournalPeriodOpen(journalsRepo.find(db, originEntry.journalId));
    run(() => {
      closingAdjustmentsRepo.remove(db, adjustment.id);
      journalsRepo.entries.setTaxBaseOverride(db, adjustment.sourceEntryId, null);
    });
    return snapshot();
  }

  function setNiifEsfMapping(payload) {
    const owner = requireActiveOwner();
    const source = payload || {};
    const mapping = source.mapping && typeof source.mapping === 'object' && !Array.isArray(source.mapping)
      ? source.mapping
      : null;
    utils.assert(mapping, 'La configuración de equivalencias NIIF no es válida.');
    const validIds = new Set([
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
      'capital',
      'resultado_acumulado',
      'resultado_ejercicio',
      'distribuciones',
      'reservas',
      'participaciones_no_controladoras',
      'otros_patrimonio',
      'patrimonio',
    ]);
    const ownerAccounts = accountsRepo.list(db, owner.id);
    const accountIds = new Set(ownerAccounts.map((account) => String(account.id)));
    const clean = {};
    Object.keys(mapping).forEach((key) => {
      const accountId = String(key);
      utils.assert(accountIds.has(accountId), 'La cuenta seleccionada no pertenece al plan de cuentas activo.');
      const value = mapping[key];
      if (value === null || value === undefined || value === '') return;
      utils.assert(typeof value === 'string' && validIds.has(value), 'La clasificación NIIF seleccionada no es válida.');
      clean[accountId] = value;
    });
    run(() => {
      settingsRepo.set(db, `niif_esf_map_${owner.id}`, JSON.stringify(clean));
    });
    return snapshot();
  }

  function setNiifErrMapping(payload) {
    const owner = requireActiveOwner();
    const source = payload || {};
    const kind = String(source.kind || '');
    utils.assert(kind === 'funcion' || kind === 'naturaleza', 'El tipo de estado de resultados no es válido.');
    const mapping = source.mapping && typeof source.mapping === 'object' && !Array.isArray(source.mapping)
      ? source.mapping
      : null;
    utils.assert(mapping, 'La configuración de equivalencias NIIF no es válida.');
    const validIds = kind === 'naturaleza'
      ? new Set(['ingresos_ordinarios', 'otros_ingresos_naturaleza', 'materias_primas', 'depreciacion_amortizacion', 'beneficios_empleados', 'otros_gastos_naturaleza', 'otras_perdidas', 'costos_financieros', 'diferencia_cambio', 'impuesto_ganancias'])
      : new Set(['ingresos_ordinarios', 'costo_ventas', 'otros_ingresos_funcion', 'gastos_administracion', 'gastos_ventas', 'ingresos_financieros', 'costos_financieros', 'resultado_reajuste', 'impuesto_ganancias']);
    const ownerAccounts = accountsRepo.list(db, owner.id);
    const accountIds = new Set(ownerAccounts.map((account) => String(account.id)));
    const clean = {};
    Object.keys(mapping).forEach((key) => {
      const accountId = String(key);
      utils.assert(accountIds.has(accountId), 'La cuenta seleccionada no pertenece al plan de cuentas activo.');
      const value = mapping[key];
      if (value === null || value === undefined || value === '') return;
      utils.assert(typeof value === 'string' && validIds.has(value), 'La clasificación NIIF seleccionada no es válida.');
      clean[accountId] = value;
    });
    const settingKey = kind === 'naturaleza' ? `niif_err_naturaleza_map_${owner.id}` : `niif_err_funcion_map_${owner.id}`;
    run(() => {
      settingsRepo.set(db, settingKey, JSON.stringify(clean));
    });
    return snapshot();
  }

  function createOwner(payload) {
    const source = payload || {};
    const errors = [];
    const rut = readText(utils.normalizeRut(source.rut), 'RUT', 12, errors, true);
    const name = readText(source.name, 'Nombre', 100, errors, true);
    const startMonth = readInteger(source.startMonth, 'Mes de inicio', 1, 12, errors);
    const startYear = readInteger(source.startYear, 'Año de inicio', 2000, maxWorkingYear(), errors);
    if (errors.length) throw new Error(errors[0]);
    if (ownersRepo.byRut(db, rut)) throw new Error('Ya existe una empresa con ese RUT.');
    const accountPlanType = String(source.accountPlanType || systemRepo.DEFAULT_ACCOUNT_PLAN).trim()
      || systemRepo.DEFAULT_ACCOUNT_PLAN;
    const plan = planItemsFor(accountPlanType);
    run(() => {
      const owner = ownersRepo.create(db, {
        rut,
        name,
        isActive: false,
        accountPlanType,
        startMonth,
        startYear,
      });
      plan.forEach((item) => accountsRepo.create(db, Object.assign({ ownerId: owner.id }, item)));
      systemRepo.seedTaxPatternsForOwner(db, owner.id);
    });
    return snapshot();
  }

  function updateOwner(payload) {
    const source = payload || {};
    const owner = ownersRepo.find(db, source.id);
    utils.assert(owner, 'Empresa no encontrada.');
    const errors = [];
    const rut = readText(utils.normalizeRut(source.rut), 'RUT', 12, errors, true);
    const name = readText(source.name, 'Nombre', 100, errors, true);
    if (errors.length) throw new Error(errors[0]);
    const duplicate = ownersRepo.byRut(db, rut);
    if (duplicate && duplicate.id !== owner.id) throw new Error('Ya existe una empresa con ese RUT.');
    run(() => ownersRepo.update(db, owner.id, {
      rut,
      name,
      accountPlanType: owner.accountPlanType,
      startMonth: owner.startMonth,
      startYear: owner.startYear,
    }));
    return snapshot();
  }

  function activateOwner(payload) {
    const id = Number(payload && payload.id);
    const owner = ownersRepo.find(db, id);
    utils.assert(owner, 'Empresa no encontrada.');
    run(() => {
      ownersRepo.setActiveOnly(db, owner.id);
      settingsRepo.set(db, 'active_owner_id', owner.id);
      clampWorkingYear(owner);
    });
    return snapshot();
  }

  function deleteOwner(payload) {
    const id = Number(payload && payload.id);
    const owner = ownersRepo.find(db, id);
    utils.assert(owner, 'Empresa no encontrada.');
    if (ownersRepo.hasJournals(db, owner.id)) {
      throw new Error('No se puede eliminar la empresa porque tiene asientos contables registrados.');
    }
    if (documentsRepo.list(db, { ownerId: owner.id }).length > 0) {
      throw new Error('No se puede eliminar la empresa porque tiene documentos registrados.');
    }
    run(() => {
      const wasActive = Number(settingsRepo.get(db, 'active_owner_id')) === owner.id || owner.isActive;
      const next = ownersRepo.list(db).find((item) => item.id !== owner.id) || null;
      ownersRepo.remove(db, owner.id);
      if (wasActive && next) {
        ownersRepo.setActiveOnly(db, next.id);
        settingsRepo.set(db, 'active_owner_id', next.id);
        clampWorkingYear(next);
      } else if (wasActive) {
        settingsRepo.set(db, 'active_owner_id', null);
      }
    });
    return snapshot();
  }

  function requireCategory(value) {
    const category = String(value === undefined || value === null ? '' : value).trim();
    utils.assert(CATEGORIES.has(category), 'La categoría de la cuenta no es válida.');
    return category;
  }

  function createAccount(payload) {
    const source = payload || {};
    const ownerId = Number(source.ownerId);
    utils.assert(ownersRepo.find(db, ownerId), 'Seleccione una empresa válida.');
    assertActiveOwnerOfRecord(ownerId, 'La cuenta');
    const errors = [];
    const code = readText(source.code, 'Código', 30, errors, true);
    const name = readText(source.name, 'Nombre', 100, errors, true);
    if (errors.length) throw new Error(errors[0]);
    const category = requireCategory(source.category);
    if (accountsRepo.byCode(db, ownerId, code)) throw new Error('Ya existe esa cuenta para esta empresa.');
    run(() => accountsRepo.create(db, { ownerId, code, name, category }));
    return snapshot();
  }

  function updateAccount(payload) {
    const source = payload || {};
    const account = accountsRepo.find(db, source.id);
    utils.assert(account, 'Cuenta no encontrada.');
    assertActiveOwnerOfRecord(account.ownerId, 'La cuenta');
    const errors = [];
    const code = readText(source.code, 'Código', 30, errors, true);
    const name = readText(source.name, 'Nombre', 100, errors, true);
    if (errors.length) throw new Error(errors[0]);
    const category = requireCategory(source.category);
    const duplicate = accountsRepo.byCode(db, account.ownerId, code);
    if (duplicate && duplicate.id !== account.id) throw new Error('Ya existe esa cuenta para esta empresa.');
    if (code !== account.code && accountsRepo.hasMovements(db, account.ownerId, account.code)) {
      throw new Error('El código de la cuenta tiene movimientos y no puede modificarse.');
    }
    if (category !== account.category && accountsRepo.hasMovements(db, account.ownerId, account.code)) {
      throw new Error('La categoría de la cuenta tiene movimientos y no puede modificarse.');
    }
    run(() => {
      accountsRepo.update(db, account.id, { code, name, category });
      if (code !== account.code) {
        taxPatternsRepo.renameAccountCode(db, account.ownerId, account.code, code);
      }
    });
    return snapshot();
  }

  function deleteAccount(payload) {
    const account = accountsRepo.find(db, payload && payload.id);
    utils.assert(account, 'Cuenta no encontrada.');
    assertActiveOwnerOfRecord(account.ownerId, 'La cuenta');
    if (accountsRepo.hasMovements(db, account.ownerId, account.code)) {
      throw new Error(`No se puede eliminar la cuenta "${account.code} - ${account.name}" porque tiene movimientos registrados.`);
    }
    if (taxPatternsRepo.countByAccount(db, account.ownerId, account.code) > 0) {
      throw new Error(`No se puede eliminar la cuenta "${account.code} - ${account.name}" porque está asociada a patrones de otros impuestos.`);
    }
    run(() => accountsRepo.remove(db, account.id));
    return snapshot();
  }

  function readTaxPatternPayload(payload, current) {
    const owner = requireActiveOwner();
    const source = payload || {};
    const errors = [];
    const pattern = readText(source.pattern, 'Código del patrón', 50, errors, true);
    const label = readText(source.label, 'Descripción', 120, errors, true);
    const accountCode = readText(source.accountCode, 'Cuenta contable', 30, errors, true);
    const appliesTo = String(source.appliesTo === undefined || source.appliesTo === null ? 'both' : source.appliesTo).trim();
    if (!['C', 'V', 'both'].includes(appliesTo)) errors.push('El tipo de aplicación debe ser C, V o ambos.');
    if (pattern !== '' && !/^[0-9*]+$/.test(pattern)) errors.push('El código del patrón solo puede contener números y el comodín *.');
    let rateBp = current && current.rateBp !== undefined ? current.rateBp : -1;
    if (source.rateBp !== undefined) {
      if (source.rateBp === null || String(source.rateBp).trim() === '') {
        rateBp = -1;
      } else {
        rateBp = Number(source.rateBp);
        if (!Number.isInteger(rateBp) || rateBp < -1 || rateBp > 100000) {
          errors.push('La tasa del patrón debe ser un porcentaje entre 0 y 100, o quedar vacía para cualquier tasa.');
        }
      }
    }
    if (errors.length) throw new Error(errors[0]);
    utils.assert(accountsRepo.byCode(db, owner.id, accountCode), `La cuenta contable ${accountCode} no existe para la empresa activa.`);
    const duplicate = taxPatternsRepo.byKey(db, owner.id, pattern, appliesTo, rateBp);
    if (duplicate && (!current || duplicate.id !== current.id)) {
      throw new Error('Ya existe un patrón para ese código, tipo de documento y tasa.');
    }
    return {
      ownerId: owner.id,
      pattern,
      label,
      accountCode,
      appliesTo,
      rateBp,
      isActive: source.isActive === undefined ? (current ? Boolean(current.isActive) : true) : Boolean(source.isActive),
    };
  }

  function createTaxPattern(payload) {
    const data = readTaxPatternPayload(payload, null);
    run(() => taxPatternsRepo.create(db, data));
    return snapshot();
  }

  function updateTaxPattern(payload) {
    const source = payload || {};
    const current = taxPatternsRepo.find(db, source.id);
    utils.assert(current, 'Patrón de impuestos no encontrado.');
    assertActiveOwnerOfRecord(current.ownerId, 'El patrón de impuestos');
    const data = readTaxPatternPayload(source, current);
    run(() => taxPatternsRepo.update(db, current.id, data));
    return snapshot();
  }

  function deleteTaxPattern(payload) {
    const current = taxPatternsRepo.find(db, payload && payload.id);
    utils.assert(current, 'Patrón de impuestos no encontrado.');
    assertActiveOwnerOfRecord(current.ownerId, 'El patrón de impuestos');
    run(() => taxPatternsRepo.remove(db, current.id));
    return snapshot();
  }

  function restoreTaxPatterns() {
    const owner = requireActiveOwner();
    run(() => systemRepo.seedTaxPatternsForOwner(db, owner.id));
    return snapshot();
  }

  function createDocument(payload) {
    run(() => insertDocumentInternal(payload));
    return snapshot();
  }

  function deleteDocument(payload) {
    const id = Number(payload && payload.id);
    const document = documentsRepo.find(db, id);
    utils.assert(document, 'Documento no encontrado.');
    assertActiveOwnerOfRecord(document.ownerId, 'El documento');
    const documentP = documentPeriod(document);
    if (documentP) assertPeriodOpen(document.ownerId, documentP.year, documentP.month);
    journalsRepo.relatedIds(db, id)
      .map((journalId) => journalsRepo.find(db, journalId))
      .filter(Boolean)
      .forEach(assertJournalPeriodOpen);
    run(() => {
      const ids = journalsRepo.relatedIds(db, id);
      const entryIds = journalsRepo.entries.listAll(db)
        .filter((entry) => ids.includes(entry.journalId)).map((entry) => entry.id);
      closingAdjustmentsRepo.removeBySourceEntryIds(db, entryIds);
      journalsRepo.entries.removeMany(db, ids);
      journalsRepo.removeMany(db, ids);
      documentsRepo.remove(db, id);
    });
    return snapshot();
  }

  function postDocument(payload) {
    const source = payload || {};
    run(() => postDocumentInternal(source.id, source.netAccount, source.description));
    return snapshot();
  }

  function batchPostDocuments(payload) {
    const source = payload || {};
    const ids = Array.isArray(source.ids) ? source.ids : [];
    utils.assert(ids.length <= MAX_IMPORT_ROWS, `La selección supera el límite de ${MAX_IMPORT_ROWS} documentos.`);
    const netAccounts = source.netAccounts && typeof source.netAccounts === 'object' ? source.netAccounts : {};
    const result = { processed: [], errors: [], warnings: [] };
    run(() => {
      ids.forEach((id) => {
        try {
          const account = netAccounts[String(id)] !== undefined ? netAccounts[String(id)] : netAccounts[id];
          if (account === undefined || String(account).trim() === '') {
            throw new Error('Debe indicar el código de la cuenta contable para el Neto en cada documento seleccionado.');
          }
          const posted = db.transaction(() => postDocumentInternal(id, account, source.description))();
          posted.warnings.forEach((message) => result.warnings.push({ id: Number(id), message }));
          result.processed.push(Number(id));
        } catch (error) {
          result.errors.push({ id: Number(id), error: error.message });
        }
      });
    });
    return { snapshot: snapshot(), result };
  }

  function createManualJournal(payload) {
    const source = payload || {};
    const owner = requireActiveOwner();
    const errors = [];
    const date = readDate(source.date, 'Fecha', errors);
    if (errors.length) throw new Error(errors[0]);
    const description = String(source.description || '').trim() || 'Asiento manual';
    const normalized = normalizeEntries(source.entries, 'manual', owner.id);
    const year = Number(date.slice(0, 4));
    const month = Number(date.slice(5, 7));
    run(() => {
      assertPeriodOpen(owner.id, year, month);
      insertJournalInternal({
      ownerId: owner.id,
      vcDocumentId: null,
      refDocPayed: null,
      year,
      entryNumber: journalsRepo.nextEntryNumber(db, owner.id, year),
      date,
      description,
      totalDebit: normalized.totalDebit,
      totalCredit: normalized.totalCredit,
      isBalanced: true,
      }, normalized.entries);
    });
    return snapshot();
  }

  function updateJournal(payload) {
    const source = payload || {};
    const journal = journalsRepo.find(db, source.id);
    utils.assert(journal, 'Asiento no encontrado.');
    utils.assert(journal.vcDocumentId, 'Este asiento es manual y no puede editarse desde documentos.');
    assertActiveOwnerOfRecord(journal.ownerId, 'El asiento');
    const document = documentsRepo.find(db, journal.vcDocumentId);
    utils.assert(document, 'Documento no encontrado.');
    assertJournalPeriodOpen(journal);
    const errors = [];
    const date = readDate(source.date, 'Fecha', errors);
    if (errors.length) throw new Error(errors[0]);
    const description = String(source.description || '').trim() || 'Asiento contable';
    const normalized = normalizeEntries(source.entries, 'custom', journal.ownerId);
    const totalEntries = normalized.entries.filter((entry) => entry.componentName === 'total');
    utils.assert(totalEntries.length === 1, 'El asiento de documento debe tener exactamente una línea de devengo (total).');
    utils.assert(totalEntries[0].debit + totalEntries[0].credit === document.total,
      `La línea del devengo no puede modificar su monto total (${document.total}).`);
    const newYear = Number(date.slice(0, 4));
    const newMonth = Number(date.slice(5, 7));
    const expectedPeriod = documentPeriod(document);
    if (expectedPeriod) {
      utils.assert(
        newYear === expectedPeriod.year && newMonth === expectedPeriod.month,
        `La fecha del asiento debe pertenecer al periodo del documento (${periodLabel(expectedPeriod.month, expectedPeriod.year)}).`,
      );
    }
    assertPeriodOpen(journal.ownerId, newYear, newMonth);
    run(() => {
      journalsRepo.entries.removeByJournal(db, journal.id);
      normalized.entries.forEach((entry) => journalsRepo.entries.create(db, journal.id, entry, new Date().toISOString()));
      journalsRepo.update(db, journal.id, {
        date,
        year: newYear,
        entryNumber: newYear === journal.year
          ? journal.entryNumber
          : journalsRepo.nextEntryNumber(db, journal.ownerId, newYear),
        description,
        totalDebit: normalized.totalDebit,
        totalCredit: normalized.totalCredit,
        isBalanced: true,
      });
    });
    return snapshot();
  }

  function updateManualJournal(payload) {
    const source = payload || {};
    const journal = journalsRepo.find(db, source.id);
    utils.assert(journal, 'Asiento no encontrado.');
    utils.assert(!journal.vcDocumentId, 'Este asiento pertenece a un documento y no puede editarse como manual.');
    utils.assert(journal.refDocPayed === null, 'Un pago no puede editarse como asiento manual; elimínalo y registra un nuevo pago si corresponde.');
    utils.assert(!quickJournalsRepo.byJournal(db, journal.id),
      'Este asiento fue generado por un asiento rápido. Regénéralo desde Asientos Rápidos.');
    assertActiveOwnerOfRecord(journal.ownerId, 'El asiento');
    assertJournalPeriodOpen(journal);
    const errors = [];
    const date = readDate(source.date, 'Fecha', errors);
    if (errors.length) throw new Error(errors[0]);
    const description = String(source.description || '').trim() || 'Asiento manual';
    const normalized = normalizeEntries(source.entries, 'manual', journal.ownerId);
    const previous = journalsRepo.entries.byJournal(db, journal.id)
      .filter((entry) => entry.taxBaseOverride !== null);
    const linkedByOldEntry = new Map(
      closingAdjustmentsRepo.listAll(db)
        .filter((item) => previous.some((old) => old.id === item.sourceEntryId))
        .map((item) => [item.sourceEntryId, item]),
    );
    const transferred = new Set();
    const timestamp = new Date().toISOString();
    const oldEntryIds = journalsRepo.entries.byJournal(db, journal.id).map((entry) => entry.id);
    linkedByOldEntry.forEach((item) => assertPeriodOpen(item.ownerId, item.year, 12));
    const newYear = Number(date.slice(0, 4));
    const newMonth = Number(date.slice(5, 7));
    assertPeriodOpen(journal.ownerId, newYear, newMonth);
    run(() => {
      normalized.entries.forEach((entry) => {
        const created = journalsRepo.entries.create(db, journal.id, entry, timestamp);
        const index = previous.findIndex((old) => old.accountCode === created.accountCode
          && old.debit === created.debit && old.credit === created.credit);
        if (index >= 0) {
          const old = previous[index];
          journalsRepo.entries.setTaxBaseOverride(db, created.id, old.taxBaseOverride);
          previous.splice(index, 1);
          const linked = linkedByOldEntry.get(old.id);
          if (linked) {
            closingAdjustmentsRepo.updateSourceEntry(db, linked.id, created.id);
            transferred.add(linked.id);
          }
        }
      });
      linkedByOldEntry.forEach((item) => {
        if (!transferred.has(item.id)) closingAdjustmentsRepo.remove(db, item.id);
      });
      journalsRepo.entries.removeByIds(db, oldEntryIds);
      journalsRepo.update(db, journal.id, {
        date,
        year: newYear,
        entryNumber: newYear === journal.year
          ? journal.entryNumber
          : journalsRepo.nextEntryNumber(db, journal.ownerId, newYear),
        description,
        totalDebit: normalized.totalDebit,
        totalCredit: normalized.totalCredit,
        isBalanced: true,
      });
    });
    return snapshot();
  }

  function deleteJournal(payload) {
    const source = payload || {};
    const journal = journalsRepo.find(db, source.id);
    utils.assert(journal, 'Asiento no encontrado.');
    assertActiveOwnerOfRecord(journal.ownerId, 'El asiento');
    assertJournalPeriodOpen(journal);
    if (source.withDocument && journal.vcDocumentId) {
      journalsRepo.relatedIds(db, journal.vcDocumentId)
        .map((relatedId) => journalsRepo.find(db, relatedId))
        .filter(Boolean)
        .forEach(assertJournalPeriodOpen);
    }
    run(() => {
      if (source.withDocument && journal.vcDocumentId) {
        const documentId = journal.vcDocumentId;
        const ids = journalsRepo.relatedIds(db, documentId);
        const entryIds = journalsRepo.entries.listAll(db)
          .filter((entry) => ids.includes(entry.journalId)).map((entry) => entry.id);
        closingAdjustmentsRepo.removeBySourceEntryIds(db, entryIds);
        journalsRepo.entries.removeMany(db, ids);
        journalsRepo.removeMany(db, ids);
        documentsRepo.remove(db, documentId);
        return;
      }
      const entryIds = journalsRepo.entries.byJournal(db, journal.id).map((entry) => entry.id);
      closingAdjustmentsRepo.removeBySourceEntryIds(db, entryIds);
      journalsRepo.entries.removeByJournal(db, journal.id);
      journalsRepo.remove(db, journal.id);
    });
    return snapshot();
  }

  function recordPaymentInternal(owner, source, bankCode, date) {
    const document = documentsRepo.find(db, source.documentId);
    utils.assert(document, 'Documento no encontrado.');
    utils.assert(document.ownerId === owner.id, 'El documento no pertenece a la empresa activa.');
    utils.assert(!isCreditNoteDocument(document), 'No se puede registrar un pago o cobro sobre una nota de crédito.');
    utils.assert(journalsRepo.hasForDocument(db, document.id),
      'El documento aún no ha sido contabilizado. Contabilízalo antes de registrar un pago.');
    const amountErrors = [];
    const amount = readNumber(source.amount, 'Monto', amountErrors, true);
    if (amountErrors.length) throw new Error(amountErrors[0]);
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('El monto del pago debe ser mayor que cero.');
    const sale = document.typeVc === 'V';
    const clientAccount = sale ? '1010401' : '2010201';
    utils.assert(accountsRepo.byCode(db, owner.id, clientAccount),
      `La cuenta ${clientAccount} no existe para la empresa activa. Créala en el plan de cuentas antes de pagar.`);
    const paidColumn = sale ? 'credit' : 'debit';
    const year = Number(date.slice(0, 4));
    run(() => {
      const paid = journalsRepo.paidAmount(db, owner.id, document.id, clientAccount, paidColumn);
      const balance = document.total - paid;
      utils.assert(amount <= balance,
        `El monto ingresado (${amount}) excede el saldo pendiente del documento (${balance}).`);
      const entries = sale
        ? [
          { accountCode: bankCode, componentName: 'bank', debit: amount, credit: 0 },
          { accountCode: clientAccount, componentName: 'total', debit: 0, credit: amount },
        ]
        : [
          { accountCode: clientAccount, componentName: 'total', debit: amount, credit: 0 },
          { accountCode: bankCode, componentName: 'bank', debit: 0, credit: amount },
        ];
      insertJournalInternal({
        ownerId: owner.id,
        vcDocumentId: null,
        refDocPayed: document.id,
        year,
        entryNumber: journalsRepo.nextEntryNumber(db, owner.id, year),
        date,
        description: `Pago/Cobro documento folio ${document.folio}`,
        totalDebit: amount,
        totalCredit: amount,
        isBalanced: true,
      }, entries);
    });
  }

  function readPaymentCommon(owner, source) {
    const bankCode = String(source.bankAccountCode || '').trim();
    utils.assert(bankCode !== '', 'Debe indicar una cuenta bancaria.');
    utils.assert(accountsRepo.byCode(db, owner.id, bankCode), `La cuenta bancaria ${bankCode} no existe para la empresa activa.`);
    const errors = [];
    const date = readDate(source.date, 'Fecha', errors);
    if (errors.length) throw new Error(errors[0]);
    assertPeriodOpen(owner.id, Number(date.slice(0, 4)), Number(date.slice(5, 7)));
    return { bankCode, date };
  }

  function recordPayment(payload) {
    const source = payload || {};
    const owner = requireActiveOwner();
    const { bankCode, date } = readPaymentCommon(owner, source);
    recordPaymentInternal(owner, source, bankCode, date);
    return snapshot();
  }

  function batchRecordPayments(payload) {
    const source = payload || {};
    const owner = requireActiveOwner();
    const payments = Array.isArray(source.payments) ? source.payments : [];
    utils.assert(payments.length > 0, 'Debe seleccionar al menos un documento para registrar el lote.');
    utils.assert(payments.length <= MAX_IMPORT_ROWS, `La selección supera el límite de ${MAX_IMPORT_ROWS} documentos.`);
    const { bankCode, date } = readPaymentCommon(owner, source);
    const result = { processed: [], errors: [], warnings: [] };
    run(() => {
      payments.forEach((item) => {
        const payment = item && typeof item === 'object' ? item : {};
        const id = Number(payment.documentId);
        try {
          recordPaymentInternal(owner, payment, bankCode, date);
          result.processed.push(id);
        } catch (error) {
          result.errors.push({ id, error: error.message });
        }
      });
    });
    return { snapshot: snapshot(), result };
  }

  function requireQuickSlug(value) {
    const slug = String(value || 'iva-monthly').trim() || 'iva-monthly';
    utils.assert(QUICK_JOURNAL_SLUGS.has(slug), 'El asiento rápido solicitado no existe.');
    return slug;
  }

  function readQuickPeriod(payload) {
    const source = payload || {};
    const year = Number(source.year);
    const month = Number(source.month);
    utils.assert(Number.isInteger(year) && year >= 2000, 'Debe indicar un año válido para el asiento rápido.');
    utils.assert(Number.isInteger(month) && month >= 1 && month <= 12, 'Debe indicar un mes válido para el asiento rápido.');
    return { year, month };
  }

  function quickPeriodOpen(owner, year, month) {
    if (Number(year) < Number(owner.startYear)) return false;
    if (Number(year) === Number(owner.startYear) && Number(month) < Number(owner.startMonth)) return false;
    return !periodsRepo.isClosed(db, owner.id, year);
  }

  function ivaSourceAmount(value) {
    const parsed = utils.pesosEnteros(value);
    utils.assert(parsed !== null, 'Los movimientos de IVA deben estar expresados en pesos enteros.');
    return parsed;
  }

  function quickSourceItems(ownerId, year, month, excludeJournalIds) {
    const excluded = new Set((excludeJournalIds || []).map(Number));
    const journals = journalsRepo.list(db, { ownerId, year }).filter((journal) => {
      if (excluded.has(journal.id)) return false;
      const iso = utils.parseDate(journal.date);
      return iso && Number(iso.slice(0, 4)) === Number(year) && Number(iso.slice(5, 7)) === Number(month);
    });
    const sources = [];
    journals.forEach((journal) => {
      const sums = new Map();
      journalsRepo.entries.byJournal(db, journal.id).forEach((entry) => {
        if (entry.accountCode !== IVA_ACCOUNTS.debito && entry.accountCode !== IVA_ACCOUNTS.credito) return;
        const current = sums.get(entry.accountCode) || { debit: 0, credit: 0 };
        current.debit += ivaSourceAmount(entry.debit);
        current.credit += ivaSourceAmount(entry.credit);
        sums.set(entry.accountCode, current);
      });
      sums.forEach((amounts, accountCode) => {
        if (amounts.debit === 0 && amounts.credit === 0) return;
        sources.push({
          key: journal.vcDocumentId ? `doc-${journal.vcDocumentId}` : `j-${journal.id}`,
          journalId: journal.id,
          documentId: journal.vcDocumentId,
          accountCode,
          debit: amounts.debit,
          credit: amounts.credit,
          journalUpdatedAt: journal.updatedAt || '',
        });
      });
    });
    return sources.sort((a, b) => a.key.localeCompare(b.key) || a.accountCode.localeCompare(b.accountCode));
  }

  function ivaBalances(sources) {
    let debito = 0;
    let credito = 0;
    sources.forEach((source) => {
      if (source.accountCode === IVA_ACCOUNTS.debito) debito += source.credit - source.debit;
      else credito += source.debit - source.credit;
    });
    return {
      ivaDebito: Math.max(0, Math.round(debito)),
      ivaCredito: Math.max(0, Math.round(credito)),
    };
  }

  function utmKey(year, month) {
    return `utm_${Number(year)}_${String(Number(month)).padStart(2, '0')}`;
  }

  function shiftPeriod(year, month, delta) {
    const total = Number(year) * 12 + (Number(month) - 1) + Number(delta);
    return { year: Math.floor(total / 12), month: (total % 12) + 1 };
  }

  function readUtmRecord(year, month) {
    const key = utmKey(year, month);
    const raw = settingsRepo.get(db, key);
    if (raw === undefined || raw === null || String(raw).trim() === '') {
      return { key, value: null, text: '' };
    }
    const text = utils.normalizeUtmInteger(raw) ?? '';
    const value = text === '' ? null : Number(text);
    return { key, value, text };
  }

  function monthLabel(year, month) {
    return `${utils.monthName(month)} ${year}`;
  }

  function setUtmYear(payload) {
    const source = payload || {};
    const year = Number(source.year);
    utils.assert(Number.isInteger(year) && year >= 2000, 'Debe indicar un año válido para la UTM.');
    const rawValues = source.values && typeof source.values === 'object' && !Array.isArray(source.values)
      ? source.values
      : {};
    const values = {};
    for (let month = 1; month <= 12; month += 1) {
      const raw = rawValues[month] !== undefined ? rawValues[month] : rawValues[String(month)];
      if (raw === undefined || raw === null || String(raw).trim() === '') continue;
      const text = String(raw).trim();
      const value = Number(text);
      utils.assert(/^\d+$/.test(text) && Number.isSafeInteger(value) && value > 0,
        `La UTM de ${utils.monthName(month)} debe ser un número entero positivo.`);
      values[month] = String(value);
    }
    run(() => {
      for (let month = 1; month <= 12; month += 1) {
        const key = utmKey(year, month);
        if (values[month]) settingsRepo.set(db, key, values[month]);
        else settingsRepo.remove(db, key);
      }
    });
    return snapshot();
  }

  function latestQuickRunBefore(ownerId, slug, year, month) {
    const limit = monthPeriodKey(year, month);
    return quickJournalsRepo.list(db, ownerId, slug)
      .filter((run) => monthPeriodKey(run.year, run.month) < limit)
      .sort((left, right) => monthPeriodKey(right.year, right.month) - monthPeriodKey(left.year, left.month))[0] || null;
  }

  function quickPreviousContext(owner, slug, year, month, options) {
    const opts = options || {};
    const seen = opts.seen || new Set();
    const latest = opts.latest === undefined ? latestQuickRunBefore(owner.id, slug, year, month) : opts.latest;
    const previous = shiftPeriod(year, month, -1);
    const context = {
      previousRun: latest,
      previousRunView: null,
      previousRemanente: 0,
      remanenteApplied: 0,
      reajuste: 0,
      utmPreviousKey: '',
      utmPrevious: '',
      utmCurrentKey: '',
      utmCurrent: '',
      blocked: false,
      blockedReason: '',
      missingUtm: false,
      chainStale: false,
    };
    if (!latest) {
      const sources = quickSourceItems(owner.id, previous.year, previous.month, []);
      if (sources.length > 0) {
        context.blocked = true;
        context.blockedReason = `Primero genera el asiento de IVA de ${monthLabel(previous.year, previous.month)}.`;
      }
      return context;
    }
    context.previousRunView = quickRunView(latest, owner, { seen });
    if (context.previousRunView.stale) {
      context.chainStale = true;
      context.blocked = true;
      context.blockedReason = `El asiento de IVA de ${monthLabel(latest.year, latest.month)} está desincronizado. Regenéralo antes de continuar.`;
    }
    for (let cursor = shiftPeriod(latest.year, latest.month, 1);
      monthPeriodKey(cursor.year, cursor.month) <= monthPeriodKey(previous.year, previous.month);
      cursor = shiftPeriod(cursor.year, cursor.month, 1)) {
      const existing = quickJournalsRepo.byPeriod(db, owner.id, slug, cursor.year, cursor.month);
      if (existing) continue;
      const sources = quickSourceItems(owner.id, cursor.year, cursor.month, []);
      if (sources.length > 0) {
        context.blocked = true;
        context.blockedReason = `Falta el asiento de IVA de ${monthLabel(cursor.year, cursor.month)}. Genera los meses pendientes en orden.`;
        break;
      }
    }
    if (latest.resultKind === 'remanente' && latest.resultAmount > 0) {
      context.previousRemanente = latest.resultAmount;
      const sourceDeclaration = shiftPeriod(latest.year, latest.month, 1);
      const currentDeclaration = shiftPeriod(year, month, 1);
      const previousUtm = readUtmRecord(sourceDeclaration.year, sourceDeclaration.month);
      const currentUtm = readUtmRecord(currentDeclaration.year, currentDeclaration.month);
      context.utmPreviousKey = previousUtm.key;
      context.utmCurrentKey = currentUtm.key;
      if (previousUtm.value === null || currentUtm.value === null) {
        context.missingUtm = true;
        context.blocked = true;
        const missing = [];
        if (previousUtm.value === null) missing.push(previousUtm.key);
        if (currentUtm.value === null) missing.push(currentUtm.key);
        context.blockedReason = `Falta configurar la UTM ${missing.join(' y ')} para reajustar el remanente anterior.`;
      } else {
        context.utmPrevious = previousUtm.text;
        context.utmCurrent = currentUtm.text;
        context.remanenteApplied = Math.max(0,
          Math.round(context.previousRemanente * currentUtm.value / previousUtm.value));
        context.reajuste = context.remanenteApplied - context.previousRemanente;
      }
    }
    return context;
  }

  function quickJournalPlan(balance, previousContext) {
    const context = previousContext || {};
    const previousRemanente = Number(context.previousRemanente) || 0;
    const remanenteApplied = Number(context.remanenteApplied) || 0;
    const reajuste = Number(context.reajuste) || 0;
    const { ivaDebito, ivaCredito } = balance;
    const hasCurrentIva = ivaDebito > 0 || ivaCredito > 0;
    const entries = [];
    const pushReajuste = () => {
      if (reajuste > 0) {
        entries.push({ accountCode: IVA_ACCOUNTS.remanente, componentName: 'reajuste_remanente', debit: reajuste, credit: 0 });
        entries.push({ accountCode: IVA_ACCOUNTS.reajuste, componentName: 'reajuste_remanente', debit: 0, credit: reajuste });
      } else if (reajuste < 0) {
        entries.push({ accountCode: IVA_ACCOUNTS.reajuste, componentName: 'reajuste_remanente', debit: Math.abs(reajuste), credit: 0 });
        entries.push({ accountCode: IVA_ACCOUNTS.remanente, componentName: 'reajuste_remanente', debit: 0, credit: Math.abs(reajuste) });
      }
    };
    if (!hasCurrentIva) {
      pushReajuste();
      const total = entries.reduce((sum, entry) => sum + entry.debit, 0);
      return {
        ...balance,
        resultKind: previousRemanente > 0 ? 'remanente' : 'cuadra',
        resultAmount: previousRemanente > 0 ? remanenteApplied : 0,
        entries,
        totalDebit: total,
        totalCredit: total,
        canGenerate: total > 0,
        previousRemanente,
        remanenteApplied,
        reajuste,
      };
    }
    if (ivaDebito > 0) {
      entries.push({ accountCode: IVA_ACCOUNTS.debito, componentName: 'iva_debito', debit: ivaDebito, credit: 0 });
    }
    if (ivaCredito > 0) {
      entries.push({ accountCode: IVA_ACCOUNTS.credito, componentName: 'iva_credito', debit: 0, credit: ivaCredito });
    }
    pushReajuste();
    if (remanenteApplied > 0) {
      entries.push({ accountCode: IVA_ACCOUNTS.remanente, componentName: 'remanente_anterior', debit: 0, credit: remanenteApplied });
    }
    const difference = ivaDebito - ivaCredito - remanenteApplied;
    let resultKind = 'cuadra';
    let resultAmount = 0;
    if (difference > 0) {
      resultKind = 'pago';
      resultAmount = difference;
      entries.push({ accountCode: IVA_ACCOUNTS.pago, componentName: 'iva_pago', debit: 0, credit: difference });
    } else if (difference < 0) {
      resultKind = 'remanente';
      resultAmount = Math.abs(difference);
      entries.push({
        accountCode: IVA_ACCOUNTS.remanente,
        componentName: 'iva_remanente',
        debit: Math.abs(difference),
        credit: 0,
      });
    }
    const total = entries.reduce((sum, entry) => sum + entry.debit, 0);
    return {
      ...balance,
      resultKind,
      resultAmount,
      entries,
      totalDebit: total,
      totalCredit: total,
      canGenerate: total > 0 && entries.length >= 2,
      previousRemanente,
      remanenteApplied,
      reajuste,
    };
  }

  function groupQuickSources(sources) {
    const grouped = new Map();
    (sources || []).forEach((source) => {
      const key = String(source.key || '');
      const current = grouped.get(key) || {
        key,
        journalId: Number(source.journalId),
        documentId: source.documentId === null || source.documentId === undefined ? null : Number(source.documentId),
        debit: 0,
        credit: 0,
        journalUpdatedAt: String(source.journalUpdatedAt || ''),
      };
      current.debit += ivaSourceAmount(source.debit);
      current.credit += ivaSourceAmount(source.credit);
      if (source.journalUpdatedAt && source.journalUpdatedAt > current.journalUpdatedAt) {
        current.journalUpdatedAt = String(source.journalUpdatedAt);
      }
      grouped.set(key, current);
    });
    return grouped;
  }

  function quickStaleness(run, currentSources) {
    const stored = groupQuickSources(run.sources);
    const current = groupQuickSources(currentSources);
    const keys = new Set([...stored.keys(), ...current.keys()]);
    let pendingCount = 0;
    keys.forEach((key) => {
      const previous = stored.get(key);
      const next = current.get(key);
      if (!previous || !next
        || previous.debit !== next.debit
        || previous.credit !== next.credit
        || previous.journalUpdatedAt !== next.journalUpdatedAt) {
        pendingCount += 1;
      }
    });
    return { stale: pendingCount > 0, pendingCount };
  }

  function quickRunView(run, owner, options) {
    const opts = options || {};
    const seen = opts.seen || new Set();
    if (seen.has(run.id)) {
      return {
        ...run,
        stale: false,
        pendingCount: 0,
        ownPendingCount: 0,
        chainStale: false,
        blocked: false,
        blockedReason: '',
        missingUtm: false,
      };
    }
    const nextSeen = new Set(seen);
    nextSeen.add(run.id);
    const own = quickStaleness(run, quickSourceItems(run.ownerId, run.year, run.month, [run.journalId]));
    const context = quickPreviousContext(owner, run.slug, run.year, run.month, { seen: nextSeen });
    const chainChanged = run.previousRunId !== (context.previousRun ? context.previousRun.id : null)
      || run.previousRemanente !== context.previousRemanente
      || run.remanenteApplied !== context.remanenteApplied
      || run.reajuste !== context.reajuste
      || run.utmPreviousKey !== context.utmPreviousKey
      || run.utmPrevious !== context.utmPrevious
      || run.utmCurrentKey !== context.utmCurrentKey
      || run.utmCurrent !== context.utmCurrent;
    const chainStale = context.chainStale || context.blocked || chainChanged;
    return {
      ...run,
      stale: own.stale || chainStale,
      pendingCount: own.pendingCount,
      ownPendingCount: own.pendingCount,
      chainStale,
      blocked: context.blocked,
      blockedReason: context.blockedReason,
      missingUtm: context.missingUtm,
    };
  }

  function quickContextView(context) {
    return {
      previousRemanente: context.previousRemanente,
      remanenteApplied: context.remanenteApplied,
      reajuste: context.reajuste,
      utmPreviousKey: context.utmPreviousKey,
      utmPrevious: context.utmPrevious,
      utmCurrentKey: context.utmCurrentKey,
      utmCurrent: context.utmCurrent,
      blocked: context.blocked,
      blockedReason: context.blockedReason,
      missingUtm: context.missingUtm,
    };
  }

  function previewQuickJournal(payload) {
    const owner = requireActiveOwner();
    const slug = requireQuickSlug(payload && payload.slug);
    const { year, month } = readQuickPeriod(payload);
    const periodOpen = quickPeriodOpen(owner, year, month);
    const run = quickJournalsRepo.byPeriod(db, owner.id, slug, year, month);
    const context = quickPreviousContext(owner, slug, year, month);
    const sources = quickSourceItems(owner.id, year, month, run ? [run.journalId] : []);
    const balance = ivaBalances(sources);
    const plan = quickJournalPlan(balance, context);
    const runView = run ? quickRunView(run, owner) : null;
    return {
      slug,
      year,
      month,
      ownerId: owner.id,
      ivaDebito: plan.ivaDebito,
      ivaCredito: plan.ivaCredito,
      resultKind: plan.resultKind,
      resultAmount: plan.resultAmount,
      entries: plan.entries,
      sources,
      periodOpen,
      ...quickContextView(context),
      canGenerate: periodOpen && !run && plan.canGenerate && !context.blocked,
      canRegenerate: periodOpen && Boolean(run) && plan.canGenerate && !context.blocked,
      run: runView,
      stale: runView ? runView.stale : false,
      pendingCount: runView ? runView.pendingCount : 0,
    };
  }

  function quickJournalOverview(payload) {
    const owner = requireActiveOwner();
    const slug = requireQuickSlug(payload && payload.slug);
    const year = Number(payload && payload.year);
    utils.assert(Number.isInteger(year) && year >= 2000, 'Debe indicar un año válido para el asiento rápido.');
    const runs = quickJournalsRepo.list(db, owner.id, slug, year);
    const byMonth = new Map(runs.map((run) => [run.month, run]));
    const months = [];
    for (let month = 1; month <= 12; month += 1) {
      const run = byMonth.get(month);
      const runView = run ? quickRunView(run, owner) : null;
      const context = quickPreviousContext(owner, slug, year, month);
      const sources = quickSourceItems(owner.id, year, month, run ? [run.journalId] : []);
      const balance = ivaBalances(sources);
      const plan = quickJournalPlan(balance, context);
      const periodOpen = quickPeriodOpen(owner, year, month);
      let status = 'sin_movimiento';
      if (runView) status = runView.stale ? 'desincronizado' : 'generada';
      else if (!periodOpen) status = 'cerrado';
      else if (context.blocked) status = context.missingUtm ? 'falta_utm' : 'bloqueado';
      else if (plan.canGenerate) status = 'pendiente';
      months.push({
        year,
        month,
        periodOpen,
        status,
        ivaDebito: run ? run.ivaDebito : plan.ivaDebito,
        ivaCredito: run ? run.ivaCredito : plan.ivaCredito,
        resultKind: run ? run.resultKind : plan.resultKind,
        resultAmount: run ? run.resultAmount : plan.resultAmount,
        previousRemanente: run ? run.previousRemanente : context.previousRemanente,
        remanenteApplied: run ? run.remanenteApplied : context.remanenteApplied,
        reajuste: run ? run.reajuste : context.reajuste,
        utmPreviousKey: run ? run.utmPreviousKey : context.utmPreviousKey,
        utmPrevious: run ? run.utmPrevious : context.utmPrevious,
        utmCurrentKey: run ? run.utmCurrentKey : context.utmCurrentKey,
        utmCurrent: run ? run.utmCurrent : context.utmCurrent,
        previewIvaDebito: plan.ivaDebito,
        previewIvaCredito: plan.ivaCredito,
        blocked: context.blocked,
        blockedReason: context.blockedReason,
        missingUtm: context.missingUtm,
        run: runView,
        stale: runView ? runView.stale : false,
        pendingCount: runView ? runView.pendingCount : 0,
      });
    }
    return { ownerId: owner.id, slug, year, months };
  }

  function createQuickJournal(payload) {
    const owner = requireActiveOwner();
    const slug = requireQuickSlug(payload && payload.slug);
    const { year, month } = readQuickPeriod(payload);
    assertPeriodOpen(owner.id, year, month);
    const existing = quickJournalsRepo.byPeriod(db, owner.id, slug, year, month);
    utils.assert(!existing, 'Ya existe un asiento rápido para ese mes. Elimínalo o regenéralo.');
    const context = quickPreviousContext(owner, slug, year, month);
    utils.assert(!context.blocked, context.blockedReason || 'No se puede generar el asiento de IVA en este mes.');
    const sources = quickSourceItems(owner.id, year, month, []);
    const plan = quickJournalPlan(ivaBalances(sources), context);
    utils.assert(plan.canGenerate, 'No hay movimientos de IVA ni reajuste de remanente para generar en ese mes.');
    assertEntryAccountsExist(owner.id, plan.entries);
    const date = utils.monthEnd(year, month);
    const timestamp = new Date().toISOString();
    run(() => {
      const journal = insertJournalInternal({
        ownerId: owner.id,
        vcDocumentId: null,
        refDocPayed: null,
        year,
        entryNumber: journalsRepo.nextEntryNumber(db, owner.id, year),
        date,
        description: `Centralización IVA ${utils.monthName(month)} ${year}`,
        totalDebit: plan.totalDebit,
        totalCredit: plan.totalCredit,
        isBalanced: true,
      }, plan.entries);
      quickJournalsRepo.create(db, {
        ownerId: owner.id,
        slug,
        year,
        month,
        journalId: journal.id,
        ivaDebito: plan.ivaDebito,
        ivaCredito: plan.ivaCredito,
        resultKind: plan.resultKind,
        resultAmount: plan.resultAmount,
        previousRunId: context.previousRun ? context.previousRun.id : null,
        previousRemanente: context.previousRemanente,
        remanenteApplied: context.remanenteApplied,
        reajuste: context.reajuste,
        utmPreviousKey: context.utmPreviousKey,
        utmPrevious: context.utmPrevious,
        utmCurrentKey: context.utmCurrentKey,
        utmCurrent: context.utmCurrent,
        sources,
      }, timestamp);
    });
    return snapshot();
  }

  function regenerateQuickJournal(payload) {
    const runRecord = quickJournalsRepo.find(db, Number(payload && payload.id));
    utils.assert(runRecord, 'Asiento rápido no encontrado.');
    const owner = assertActiveOwnerOfRecord(runRecord.ownerId, 'El asiento rápido');
    assertPeriodOpen(owner.id, runRecord.year, runRecord.month);
    const journal = journalsRepo.find(db, runRecord.journalId);
    utils.assert(journal, 'El asiento contable del asiento rápido no existe. Elimínalo de la lista para volver a generarlo.');
    const context = quickPreviousContext(owner, runRecord.slug, runRecord.year, runRecord.month);
    utils.assert(!context.blocked, context.blockedReason || 'No se puede regenerar el asiento de IVA en este mes.');
    const sources = quickSourceItems(owner.id, runRecord.year, runRecord.month, [runRecord.journalId]);
    const plan = quickJournalPlan(ivaBalances(sources), context);
    utils.assert(plan.canGenerate, 'No hay movimientos de IVA ni reajuste de remanente para regenerar el asiento. Elimínalo si corresponde.');
    assertEntryAccountsExist(owner.id, plan.entries);
    const date = utils.monthEnd(runRecord.year, runRecord.month);
    const timestamp = new Date().toISOString();
    run(() => {
      journalsRepo.entries.removeByJournal(db, journal.id);
      plan.entries.forEach((entry) => journalsRepo.entries.create(db, journal.id, entry, timestamp));
      journalsRepo.update(db, journal.id, {
        date,
        year: runRecord.year,
        entryNumber: journal.entryNumber,
        description: `Centralización IVA ${utils.monthName(runRecord.month)} ${runRecord.year}`,
        totalDebit: plan.totalDebit,
        totalCredit: plan.totalCredit,
        isBalanced: true,
        updatedAt: timestamp,
      });
      quickJournalsRepo.update(db, runRecord.id, {
        ivaDebito: plan.ivaDebito,
        ivaCredito: plan.ivaCredito,
        resultKind: plan.resultKind,
        resultAmount: plan.resultAmount,
        previousRunId: context.previousRun ? context.previousRun.id : null,
        previousRemanente: context.previousRemanente,
        remanenteApplied: context.remanenteApplied,
        reajuste: context.reajuste,
        utmPreviousKey: context.utmPreviousKey,
        utmPrevious: context.utmPrevious,
        utmCurrentKey: context.utmCurrentKey,
        utmCurrent: context.utmCurrent,
        sources,
      }, timestamp);
    });
    return snapshot();
  }

  function deleteQuickJournal(payload) {
    const runRecord = quickJournalsRepo.find(db, Number(payload && payload.id));
    utils.assert(runRecord, 'Asiento rápido no encontrado.');
    assertActiveOwnerOfRecord(runRecord.ownerId, 'El asiento rápido');
    assertPeriodOpen(runRecord.ownerId, runRecord.year, runRecord.month);
    const journal = journalsRepo.find(db, runRecord.journalId);
    utils.assert(!journal || !journal.vcDocumentId, 'El asiento asociado no corresponde a un asiento rápido.');
    run(() => {
      quickJournalsRepo.remove(db, runRecord.id);
      if (!journal) return;
      const entryIds = journalsRepo.entries.byJournal(db, journal.id).map((entry) => entry.id);
      closingAdjustmentsRepo.removeBySourceEntryIds(db, entryIds);
      journalsRepo.entries.removeByJournal(db, journal.id);
      journalsRepo.remove(db, journal.id);
    });
    return snapshot();
  }

  function buildOpeningPlan(owner) {
    const openingYear = new Date().getFullYear();
    const originYear = openingYear - 1;
    const cutoffDate = `${originYear}-12-31`;
    const openingDate = `${openingYear}-01-01`;
    const openingDescription = `Asiento de apertura ${openingYear}`;
    const transferDescription = `Traspaso resultado ejercicio ${originYear} a resultados acumulados`;
    const snap = snapshot();
    const accountsByCode = new Map(
      snap.accounts.filter((account) => account.ownerId === owner.id).map((account) => [account.code, account]),
    );
    const journalsById = new Map(snap.journals.map((journal) => [journal.id, journal]));
    const totals = new Map();
    snap.journalEntries.forEach((entry) => {
      const journal = journalsById.get(entry.journalId);
      if (!journal || journal.ownerId !== owner.id || journal.year > originYear) return;
      const date = closingDate(journal, snap);
      if (!date || date > cutoffDate) return;
      const row = totals.get(entry.accountCode) || { debit: 0, credit: 0 };
      row.debit += entry.debit;
      row.credit += entry.credit;
      totals.set(entry.accountCode, row);
    });
    const missingAccounts = new Set();
    const resultDetail = [];
    let resultAccountsAmount = 0;
    const openingEntries = [];
    [...totals.keys()].sort().forEach((code) => {
      const account = accountsByCode.get(code);
      const row = totals.get(code);
      const netDebit = row.debit - row.credit;
      if (!account) {
        missingAccounts.add(code);
        return;
      }
      if (code === OPENING_PNL_ACCOUNT) return;
      if (account.category === 'ganancia' || account.category === 'perdida') {
        resultAccountsAmount += -netDebit;
        resultDetail.push({
          accountCode: code,
          accountName: account.name,
          category: account.category,
          debit: row.debit,
          credit: row.credit,
          netCredit: -netDebit,
        });
        return;
      }
      if (netDebit === 0) return;
      openingEntries.push({
        accountCode: code,
        accountName: account.name,
        category: account.category,
        componentName: 'manual',
        debit: netDebit > 0 ? netDebit : 0,
        credit: netDebit < 0 ? -netDebit : 0,
      });
    });
    const pnlRow = totals.get(OPENING_PNL_ACCOUNT);
    const previousPnlBalance = pnlRow ? pnlRow.credit - pnlRow.debit : 0;
    const resultAmount = resultAccountsAmount + previousPnlBalance;
    const transferEntries = [];
    if (resultAmount !== 0) {
      const pnlAccount = accountsByCode.get(OPENING_PNL_ACCOUNT);
      if (!pnlAccount) {
        missingAccounts.add(OPENING_PNL_ACCOUNT);
      } else {
        openingEntries.push({
          accountCode: OPENING_PNL_ACCOUNT,
          accountName: pnlAccount.name,
          category: pnlAccount.category,
          componentName: 'manual',
          debit: resultAmount < 0 ? -resultAmount : 0,
          credit: resultAmount > 0 ? resultAmount : 0,
        });
      }
      const destinationCode = resultAmount > 0
        ? OPENING_ACCUMULATED_PROFIT_ACCOUNT
        : OPENING_ACCUMULATED_LOSS_ACCOUNT;
      const destinationAccount = accountsByCode.get(destinationCode);
      if (!destinationAccount) {
        missingAccounts.add(destinationCode);
      } else {
        transferEntries.push(
          {
            accountCode: OPENING_PNL_ACCOUNT,
            accountName: pnlAccount ? pnlAccount.name : '',
            category: pnlAccount ? pnlAccount.category : 'patrimonio',
            componentName: 'manual',
            debit: resultAmount > 0 ? resultAmount : 0,
            credit: resultAmount < 0 ? -resultAmount : 0,
          },
          {
            accountCode: destinationCode,
            accountName: destinationAccount.name,
            category: destinationAccount.category,
            componentName: 'manual',
            debit: resultAmount < 0 ? -resultAmount : 0,
            credit: resultAmount > 0 ? resultAmount : 0,
          },
        );
      }
    }
    openingEntries.sort((a, b) => a.accountCode.localeCompare(b.accountCode));
    const existingJournal = snap.journals.find((journal) => journal.ownerId === owner.id
      && journal.date === openingDate
      && journal.description === openingDescription) || null;
    const destinationClosed = periodsRepo.isClosed(db, owner.id, openingYear);
    const beforeStart = openingYear < Number(owner.startYear)
      || (openingYear === Number(owner.startYear) && 1 < Number(owner.startMonth));
    let blockedReason = '';
    if (beforeStart) {
      blockedReason = `El 01/01/${openingYear} es anterior al inicio de actividades (${periodLabel(owner.startMonth, owner.startYear)}).`;
    } else if (originYear < Number(owner.startYear)) {
      blockedReason = `El año ${originYear} es anterior al inicio de actividades (${owner.startYear}).`;
    } else if (!periodsRepo.isClosed(db, owner.id, originYear)) {
      blockedReason = `Debes cerrar primero el año ${originYear}.`;
    } else if (destinationClosed) {
      blockedReason = `El año ${openingYear} está cerrado.`;
    } else if (existingJournal) {
      blockedReason = `Ya existe el asiento de apertura ${openingYear} (N° ${existingJournal.entryNumber}).`;
    } else if (missingAccounts.size) {
      blockedReason = `Faltan cuentas contables para generar la apertura: ${[...missingAccounts].sort().join(', ')}.`;
    } else if (!openingEntries.length) {
      blockedReason = `No hay saldos al cierre del año ${originYear} para generar la apertura.`;
    }
    const sumEntries = (entries) => entries.reduce(
      (acc, entry) => ({ debit: acc.debit + entry.debit, credit: acc.credit + entry.credit }),
      { debit: 0, credit: 0 },
    );
    const openingTotals = sumEntries(openingEntries);
    const transferTotals = sumEntries(transferEntries);
    return {
      ownerId: owner.id,
      originYear,
      openingYear,
      cutoffDate,
      openingDate,
      openingDescription,
      transferDescription,
      resultAccountsAmount,
      previousPnlBalance,
      resultAmount,
      resultKind: resultAmount > 0 ? 'utilidad' : resultAmount < 0 ? 'perdida' : 'cuadra',
      destinationCode: resultAmount > 0
        ? OPENING_ACCUMULATED_PROFIT_ACCOUNT
        : resultAmount < 0
          ? OPENING_ACCUMULATED_LOSS_ACCOUNT
          : null,
      resultDetail,
      openingEntries,
      openingTotalDebit: openingTotals.debit,
      openingTotalCredit: openingTotals.credit,
      transferEntries,
      transferTotalDebit: transferTotals.debit,
      transferTotalCredit: transferTotals.credit,
      missingAccounts: [...missingAccounts].sort(),
      existingJournal: existingJournal
        ? { id: existingJournal.id, entryNumber: existingJournal.entryNumber }
        : null,
      originClosed: periodsRepo.isClosed(db, owner.id, originYear),
      destinationClosed,
      canGenerate: !blockedReason,
      blockedReason,
    };
  }

  function previewOpeningJournal() {
    const owner = requireActiveOwner();
    return buildOpeningPlan(owner);
  }

  function createOpeningJournal() {
    const owner = requireActiveOwner();
    const plan = buildOpeningPlan(owner);
    utils.assert(plan.canGenerate, plan.blockedReason || 'No se puede generar el asiento de apertura.');
    const opening = normalizeEntries(plan.openingEntries, 'manual', owner.id);
    const transfer = plan.transferEntries.length
      ? normalizeEntries(plan.transferEntries, 'manual', owner.id)
      : null;
    run(() => {
      assertPeriodOpen(owner.id, plan.openingYear, 1);
      insertJournalInternal({
        ownerId: owner.id,
        vcDocumentId: null,
        refDocPayed: null,
        year: plan.openingYear,
        entryNumber: journalsRepo.nextEntryNumber(db, owner.id, plan.openingYear),
        date: plan.openingDate,
        description: plan.openingDescription,
        totalDebit: opening.totalDebit,
        totalCredit: opening.totalCredit,
        isBalanced: true,
      }, opening.entries);
      if (transfer) {
        insertJournalInternal({
          ownerId: owner.id,
          vcDocumentId: null,
          refDocPayed: null,
          year: plan.openingYear,
          entryNumber: journalsRepo.nextEntryNumber(db, owner.id, plan.openingYear),
          date: plan.openingDate,
          description: plan.transferDescription,
          totalDebit: transfer.totalDebit,
          totalCredit: transfer.totalCredit,
          isBalanced: true,
        }, transfer.entries);
      }
    });
    return snapshot();
  }

  function slugify(value) {
    return String(value || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  function createTemplate(payload) {
    const source = payload || {};
    const errors = [];
    const name = readText(source.name, 'Nombre', 100, errors, true);
    const slug = readText(source.slug || slugify(name), 'Identificador', 60, errors, true);
    if (errors.length) throw new Error(errors[0]);
    if (templatesRepo.templates.bySlug(db, slug)) throw new Error('Ya existe un plan con ese identificador.');
    run(() => templatesRepo.templates.create(db, {
      slug,
      name,
      description: source.description === undefined || source.description === null ? null : String(source.description),
    }));
    return snapshot();
  }

  function validateTemplateItem(item) {
    const errors = [];
    const code = readText(item && item.code, 'Código', 30, errors, true);
    const name = readText(item && item.name, 'Nombre', 100, errors, true);
    if (errors.length) throw new Error(errors[0]);
    return { code, name, category: requireCategory(item.category) };
  }

  function updateTemplate(payload) {
    const source = payload || {};
    const template = templatesRepo.templates.find(db, source.id);
    utils.assert(template, 'Plan de cuentas no encontrado.');
    const errors = [];
    const name = readText(source.name, 'Nombre', 100, errors, true);
    if (errors.length) throw new Error(errors[0]);
    const incoming = Array.isArray(source.items) ? source.items : [];
    const current = templatesRepo.items.list(db, template.id);
    const updates = [];
    const keep = [];
    incoming.forEach((item) => {
      const data = validateTemplateItem(item);
      if (item.id !== undefined && item.id !== null) {
        const existing = current.find((row) => row.id === Number(item.id));
        utils.assert(existing, 'La cuenta de la plantilla no pertenece a este plan.');
        keep.push(existing.id);
        updates.push({ id: existing.id, data });
      } else {
        updates.push({ id: null, data });
      }
    });
    run(() => {
      templatesRepo.templates.update(db, template.id, {
        name,
        description: source.description === undefined || source.description === null ? null : String(source.description),
      });
      current.forEach((item) => {
        if (!keep.includes(item.id)) templatesRepo.items.remove(db, item.id);
      });
      updates.forEach((item) => {
        if (item.id !== null) templatesRepo.items.update(db, item.id, { code: `__tmp_${item.id}`, name: item.data.name, category: item.data.category });
      });
      updates.forEach((item) => {
        if (item.id === null) templatesRepo.items.create(db, Object.assign({ templateId: template.id }, item.data));
        else templatesRepo.items.update(db, item.id, item.data);
      });
    });
    return snapshot();
  }

  function deleteTemplate(payload) {
    const template = templatesRepo.templates.find(db, payload && payload.id);
    utils.assert(template, 'Plan de cuentas no encontrado.');
    run(() => templatesRepo.templates.remove(db, template.id));
    return snapshot();
  }

  const MAX_SHORTCUT_LINES = 50;

  function normalizeAccountName(value) {
    return String(value === null || value === undefined ? '' : value)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  function readShortcutItems(items, owner, errors) {
    const source = Array.isArray(items) ? items : [];
    if (source.length < 2 || source.length > MAX_SHORTCUT_LINES) {
      errors.push(`La plantilla debe tener entre 2 y ${MAX_SHORTCUT_LINES} líneas.`);
      return [];
    }
    const normalized = source.map((item, index) => {
      const side = String(item && item.side !== undefined && item.side !== null ? item.side : '').trim();
      if (side !== 'debit' && side !== 'credit') {
        errors.push(`La línea ${index + 1} debe indicar si el monto va al Debe o al Haber.`);
      }
      const accountCode = String(item && item.accountCode !== undefined && item.accountCode !== null
        ? item.accountCode
        : '').trim();
      const account = accountCode ? accountsRepo.byCode(db, owner.id, accountCode) : null;
      if (!accountCode) errors.push(`La línea ${index + 1} debe tener una cuenta contable.`);
      else if (!account) errors.push(`La cuenta ${accountCode} no existe para la empresa activa.`);
      return {
        lineOrder: index + 1,
        accountCode,
        accountName: account ? account.name : '',
        side,
      };
    });
    const debits = normalized.filter((item) => item.side === 'debit').length;
    const credits = normalized.filter((item) => item.side === 'credit').length;
    if (debits === 0 || credits === 0) {
      errors.push('La plantilla debe tener al menos una línea al Debe y una al Haber.');
    } else if (debits !== credits) {
      errors.push('Con montos variables, la plantilla debe tener la misma cantidad de líneas al Debe y al Haber para cuadrar con cualquier monto.');
    }
    return normalized;
  }

  function readShortcutPayload(payload, owner, errors) {
    const source = payload || {};
    const name = readText(source.name, 'Nombre', 100, errors, true);
    const glosa = readText(source.glosa, 'Glosa', 200, errors, true);
    const description = readText(source.description, 'Descripción', 200, errors, false);
    const rawScope = source.scope === undefined || source.scope === null ? 'company' : String(source.scope);
    let scope = '';
    if (rawScope === 'company' || rawScope === 'all') scope = rawScope;
    else errors.push('La visibilidad debe ser «esta empresa» o «todas las empresas».');
    const items = readShortcutItems(source.items, owner, errors);
    return { name, glosa, description: description || null, scope, items };
  }

  function createJournalShortcut(payload) {
    const owner = requireActiveOwner();
    const errors = [];
    const data = readShortcutPayload(payload, owner, errors);
    if (errors.length) throw new Error(errors[0]);
    const timestamp = new Date().toISOString();
    run(() => {
      const shortcut = journalShortcutsRepo.shortcuts.create(db, {
        ownerId: owner.id,
        scope: data.scope,
        name: data.name,
        description: data.description,
        glosa: data.glosa,
      }, timestamp);
      data.items.forEach((item) => journalShortcutsRepo.items.create(db, { shortcutId: shortcut.id, ...item }));
    });
    return snapshot();
  }

  function updateJournalShortcut(payload) {
    const source = payload || {};
    const shortcut = journalShortcutsRepo.shortcuts.find(db, source.id);
    utils.assert(shortcut, 'Plantilla de asiento rápido no encontrada.');
    const owner = requireActiveOwner();
    utils.assert(shortcut.ownerId === owner.id, 'Solo la empresa que creó la plantilla puede editarla.');
    const errors = [];
    const data = readShortcutPayload(source, owner, errors);
    if (errors.length) throw new Error(errors[0]);
    const timestamp = new Date().toISOString();
    run(() => {
      journalShortcutsRepo.items.removeByShortcut(db, shortcut.id);
      journalShortcutsRepo.shortcuts.update(db, shortcut.id, {
        scope: data.scope,
        name: data.name,
        description: data.description,
        glosa: data.glosa,
      }, timestamp);
      data.items.forEach((item) => journalShortcutsRepo.items.create(db, { shortcutId: shortcut.id, ...item }));
    });
    return snapshot();
  }

  function deleteJournalShortcut(payload) {
    const shortcut = journalShortcutsRepo.shortcuts.find(db, payload && payload.id);
    utils.assert(shortcut, 'Plantilla de asiento rápido no encontrada.');
    const owner = requireActiveOwner();
    utils.assert(shortcut.ownerId === owner.id, 'Solo la empresa que creó la plantilla puede eliminarla.');
    run(() => journalShortcutsRepo.shortcuts.remove(db, shortcut.id));
    return snapshot();
  }

  function shortcutVisibleTo(shortcut, owner) {
    return shortcut.scope === 'all' || shortcut.ownerId === owner.id;
  }

  function shortcutIssues(items, owner) {
    const issues = [];
    const seen = new Set();
    items.forEach((item) => {
      const account = accountsRepo.byCode(db, owner.id, item.accountCode);
      let issue = null;
      if (!account) {
        issue = {
          kind: 'missing',
          accountCode: item.accountCode,
          expectedName: item.accountName,
          actualName: null,
        };
      } else if (normalizeAccountName(account.name) !== normalizeAccountName(item.accountName)) {
        issue = {
          kind: 'renamed',
          accountCode: item.accountCode,
          expectedName: item.accountName,
          actualName: account.name,
        };
      }
      if (!issue) return;
      const key = `${issue.kind}:${issue.accountCode}`;
      if (seen.has(key)) return;
      seen.add(key);
      issues.push(issue);
    });
    return issues;
  }

  function validateJournalShortcuts() {
    const owner = requireActiveOwner();
    return journalShortcutsRepo.shortcuts.listAll(db)
      .filter((shortcut) => shortcutVisibleTo(shortcut, owner))
      .map((shortcut) => {
        const issues = shortcutIssues(journalShortcutsRepo.items.listByShortcut(db, shortcut.id), owner);
        return { shortcutId: shortcut.id, usable: issues.length === 0, issues };
      });
  }

  function applyJournalShortcut(payload) {
    const source = payload || {};
    const owner = requireActiveOwner();
    const shortcut = journalShortcutsRepo.shortcuts.find(db, source.id);
    utils.assert(shortcut, 'Plantilla de asiento rápido no encontrada.');
    utils.assert(shortcutVisibleTo(shortcut, owner), 'La plantilla no está disponible para la empresa activa.');
    const items = journalShortcutsRepo.items.listByShortcut(db, shortcut.id);
    utils.assert(items.length >= 2, 'La plantilla no tiene líneas configuradas.');
    const issues = shortcutIssues(items, owner);
    if (issues.length > 0) {
      const details = issues.map((issue) => (issue.kind === 'missing'
        ? `te falta la cuenta ${issue.accountCode} (${issue.expectedName})`
        : `la cuenta ${issue.accountCode} se llama «${issue.actualName}» y la plantilla espera «${issue.expectedName}»`));
      throw new Error(`No se puede usar la plantilla «${shortcut.name}» en esta empresa: ${details.join('; ')}.`);
    }
    let amount = 0;
    if (source.amount !== undefined && source.amount !== null && String(source.amount).trim() !== '') {
      const parsed = utils.pesosEnteros(source.amount);
      utils.assert(parsed !== null && parsed >= 0, 'El monto de la plantilla debe ser un entero en pesos, sin decimales.');
      amount = parsed;
    }
    return {
      id: shortcut.id,
      name: shortcut.name,
      description: shortcut.glosa,
      amount,
      entries: items.map((item) => ({
        key: `shortcut-${item.id}`,
        accountCode: item.accountCode,
        componentName: 'custom',
        debit: item.side === 'debit' ? amount : 0,
        credit: item.side === 'credit' ? amount : 0,
      })),
    };
  }

  function headerIndex(headers) {
    const index = {};
    headers.forEach((header, position) => {
      const key = utils.canonicalHeader(header);
      if (key && index[key] === undefined) index[key] = position;
    });
    return index;
  }

  function cellsToRow(headers, cells, kind) {
    const row = {};
    headers.forEach((header, position) => {
      row[utils.canonicalHeader(header)] = cells[position] === undefined ? '' : String(cells[position]).trim();
    });
    Object.keys(FIELD_ALIASES).forEach((field) => {
      const candidates = [utils.canonicalHeader(field)].concat(FIELD_ALIASES[field]);
      for (const alias of candidates) {
        if (row[alias] !== undefined && String(row[alias]).trim() !== '') {
          row[field] = row[alias];
          break;
        }
      }
    });
    const doctype = Number(row.documentTypeId);
    if (Number.isInteger(doctype) && doctype > 0) {
      row.documentTypeName = DOCTYPE_NAMES[doctype] || `Documento ${doctype}`;
    }
    if (kind === 'sales-boleta') {
      if (String(row.entityName || '').trim() === '') row.entityName = GENERIC_CUSTOMER_NAME;
      if (String(row.rut || '').trim() === '') row.rut = GENERIC_CUSTOMER_RUT;
    }
    return row;
  }

  function periodLabel(month, year) {
    return `${String(month).padStart(2, '0')}/${year}`;
  }

  function issueKey(message) {
    const patterns = [
      ['centralización', 'dateCentralize'],
      ['inicio de actividades', 'period'],
      ['está cerrado', 'period'],
      ['año', 'period'],
      ['mes de registro', 'monthRegister'],
      ['año de registro', 'yearRegister'],
      ['rut de referencia', 'rutRef'],
      ['folio de referencia', 'folioRef'],
      ['tipo de documento de referencia', 'tdRef'],
      ['debe ser v', 'typeVc'],
      ['iva no recuperable', 'vatNoRec'],
      ['otros impuestos', 'plusOthTax'],
      ['impuestos retenidos', 'minusOthTax'],
      ['tipo de documento', 'documentTypeId'],
      ['documento duplicado', 'folio'],
      ['ya se encuentra registrado', 'folio'],
      ['RUT', 'rut'], ['Proveedor', 'rut'], ['cliente', 'rut'], ['Receptor', 'rut'],
      ['Folio', 'folio'], ['Fecha', 'date'], ['Total', 'total'], ['Neto', 'net'],
      ['Exento', 'exempt'], ['IVA', 'vatRec'], ['Razón social', 'entityName'],
      ['Mes', 'monthRegister'], ['Año', 'yearRegister'],
    ];
    for (const [pattern, key] of patterns) {
      if (message.toLowerCase().includes(pattern.toLowerCase())) return key;
    }
    return 'general';
  }

  function errorsByField(errors) {
    const fields = {};
    errors.forEach((message) => {
      const key = issueKey(message);
      if (!fields[key]) fields[key] = [];
      if (!fields[key].includes(message)) fields[key].push(message);
    });
    return fields;
  }

  function addIssue(issues, message) {
    const key = issueKey(message);
    if (!issues[key]) issues[key] = [];
    if (!issues[key].includes(message)) issues[key].push(message);
  }

  function readRowText(row, field) {
    return row && row[field] !== undefined && row[field] !== null ? String(row[field]).trim() : '';
  }

  function safeRowAmount(row, field) {
    const value = utils.pesosEnteros(readRowText(row, field));
    return value === null ? 0 : value;
  }

  function rowGroupKey(row) {
    const rut = utils.normalizeText(utils.normalizeRut(readRowText(row, 'rut')));
    const documentTypeId = Number(readRowText(row, 'documentTypeId'));
    const folio = Number(readRowText(row, 'folio'));
    if (!rut || !Number.isInteger(documentTypeId) || documentTypeId <= 0) return null;
    if (!Number.isInteger(folio) || folio <= 0) return null;
    return [rut, documentTypeId, folio].join('|');
  }

  function rowHasTaxData(row) {
    if (readRowText(row, 'taxCode') !== '') return true;
    return safeRowAmount(row, 'plusOthTax') !== 0;
  }

  function rowHasDocumentAmounts(row) {
    return ['net', 'exempt', 'vatRec', 'vatNoRec', 'minusOthTax'].some((field) => {
      if (readRowText(row, field) === '') return false;
      return safeRowAmount(row, field) !== 0;
    });
  }

  function rowTaxableBase(row) {
    const fields = ['net', 'exempt', 'vatRec', 'vatNoRec', 'plusOthTax'];
    return fields.reduce((sum, field) => sum + safeRowAmount(row, field), 0) - safeRowAmount(row, 'minusOthTax');
  }

  function parseRowTaxes(row, errors) {
    if (!rowHasTaxData(row)) return [];
    return parseTaxRows([{
      code: readRowText(row, 'taxCode'),
      rate: readRowText(row, 'taxRate'),
      amount: readRowText(row, 'plusOthTax'),
    }], errors);
  }

  function validateCentralizeDate(entry, input, startKey, startLabel) {
    if (startKey === null || !input.dateCentralize) return;
    const centralizeYear = Number(input.dateCentralize.slice(0, 4));
    const centralizeMonth = Number(input.dateCentralize.slice(5, 7));
    if (centralizeYear * 12 + centralizeMonth < startKey) {
      entry.errors.push(`La fecha de centralización ${utils.formatDate(input.dateCentralize)} es anterior al inicio de actividades (${startLabel}).`);
    }
  }

  function validateImportRows(kind, rows, month, year, missingHeaders) {
    const issues = {};
    const notices = [];
    (missingHeaders || []).forEach((header) => addIssue(issues, `Falta la columna obligatoria: ${header}.`));
    const owner = ownersRepo.active(db);
    const startKey = owner ? owner.startYear * 12 + owner.startMonth : null;
    const startLabel = owner ? periodLabel(owner.startMonth, owner.startYear) : '';
    const selectedKey = year * 12 + month;
    let periodInvalid = false;
    if (!owner) {
      addIssue(issues, 'No hay una empresa activa para validar el periodo de los documentos.');
      periodInvalid = true;
    } else if (selectedKey < startKey) {
      addIssue(issues, `El periodo ${periodLabel(month, year)} es anterior al inicio de actividades (${startLabel}).`);
      periodInvalid = true;
    } else if (periodsRepo.isClosed(db, owner.id, year)) {
      addIssue(issues, `El año ${year} está cerrado. Reabre el período antes de importar.`);
      periodInvalid = true;
    }
    const entries = rows.map((row, index) => {
      const source = Object.assign({}, row);
      if (source.monthRegister === undefined || source.monthRegister === null || source.monthRegister === '') source.monthRegister = month;
      if (source.yearRegister === undefined || source.yearRegister === null || source.yearRegister === '') source.yearRegister = year;
      source.typeVc = kind === 'purchases' ? 'C' : 'V';
      if (kind === 'sales-boleta') {
        if (String(source.entityName || '').trim() === '') source.entityName = GENERIC_CUSTOMER_NAME;
        if (String(source.rut || '').trim() === '') source.rut = GENERIC_CUSTOMER_RUT;
      }
      const errors = [];
      const rowMonth = Number(source.monthRegister);
      const rowYear = Number(source.yearRegister);
      if (startKey !== null
        && Number.isInteger(rowMonth) && rowMonth >= 1 && rowMonth <= 12
        && Number.isInteger(rowYear) && rowYear >= 2000
        && rowYear * 12 + rowMonth < startKey) {
        const message = rowYear * 12 + rowMonth === selectedKey
          ? `El periodo ${periodLabel(rowMonth, rowYear)} es anterior al inicio de actividades (${startLabel}).`
          : `El periodo ${periodLabel(rowMonth, rowYear)} de la fila es anterior al inicio de actividades (${startLabel}).`;
        errors.push(message);
      }
      if (owner
        && Number.isInteger(rowYear) && rowYear >= 2000
        && periodsRepo.isClosed(db, owner.id, rowYear)) {
        errors.push(`El año ${rowYear} está cerrado. Reabre el período antes de importar.`);
      }
      return {
        index,
        source,
        errors,
        input: null,
        taxInputs: [],
        primary: readRowText(source, 'total') !== '',
        continuation: readRowText(source, 'total') === '' && rowHasTaxData(source),
        key: rowGroupKey(source),
      };
    });
    const groups = new Map();
    entries.forEach((entry) => {
      if (!entry.key) return;
      if (!groups.has(entry.key)) groups.set(entry.key, []);
      groups.get(entry.key).push(entry);
    });
    groups.forEach((members) => {
      const primaries = members.filter((entry) => entry.primary);
      const continuations = members.filter((entry) => !entry.primary && entry.continuation);
      continuations.forEach((entry) => {
        entry.taxInputs = parseRowTaxes(entry.source, entry.errors);
      });
      if (primaries.length > 1) {
        primaries.forEach((entry, position) => {
          const other = primaries[(position + 1) % primaries.length];
          entry.errors.push(`Documento duplicado en el CSV (fila ${other.index + 2}).`);
        });
        continuations.forEach((entry) => {
          entry.errors.push('El impuesto adicional pertenece a un documento duplicado en el CSV.');
        });
        return;
      }
      if (primaries.length === 0) {
        continuations.forEach((entry) => {
          entry.errors.push('El impuesto adicional no tiene una fila principal con Monto Total.');
        });
        return;
      }
      const primary = primaries[0];
      continuations.forEach((entry) => {
        if (rowHasDocumentAmounts(entry.source)) {
          entry.errors.push('La fila de impuesto adicional no debe incluir montos del documento.');
        }
      });
      primary.taxInputs = parseRowTaxes(primary.source, primary.errors);
      const allTaxes = primary.taxInputs.concat(...continuations.map((entry) => entry.taxInputs));
      const primaryPlus = safeRowAmount(primary.source, 'plusOthTax');
      const extras = continuations.reduce((sum, entry) => sum + entry.taxInputs.reduce((taxSum, tax) => taxSum + tax.amount, 0), 0);
      const base = rowTaxableBase(primary.source);
      const totalRaw = safeRowAmount(primary.source, 'total');
      let finalPlus = primaryPlus;
      let finalTotal = totalRaw;
      const groupErrors = primary.errors.length > 0 || continuations.some((entry) => entry.errors.length > 0);
      if (extras > 0 && !groupErrors) {
        if (totalRaw === base + extras) {
          finalPlus = primaryPlus + extras;
        } else if (totalRaw === base) {
          finalPlus = primaryPlus + extras;
          finalTotal = base + extras;
          notices.push(`Fila ${primary.index + 2}: el total se ajustó de ${totalRaw} a ${finalTotal} para incluir los impuestos adicionales agrupados.`);
        } else {
          finalPlus = primaryPlus + extras;
        }
      }
      const inputSource = Object.assign({}, primary.source, {
        plusOthTax: finalPlus,
        total: finalTotal,
        otherTaxes: allTaxes,
      });
      primary.input = parseDocumentPayload(inputSource, year, primary.errors, { authoritativeTaxes: false });
      validateCentralizeDate(primary, primary.input, startKey, startLabel);
      if (owner && primary.input.rut && primary.input.documentTypeId > 0 && primary.input.folio > 0
        && documentsRepo.findByTriple(db, primary.input.rut, primary.input.documentTypeId, primary.input.folio, owner.id)) {
        primary.errors.push('El documento ya se encuentra registrado en la base de datos.');
      }
    });
    entries.forEach((entry) => {
      if (entry.key && groups.has(entry.key)) return;
      if (entry.primary) {
        entry.taxInputs = parseRowTaxes(entry.source, entry.errors);
        const inputSource = Object.assign({}, entry.source, { otherTaxes: entry.taxInputs });
        entry.input = parseDocumentPayload(inputSource, year, entry.errors, { authoritativeTaxes: false });
        validateCentralizeDate(entry, entry.input, startKey, startLabel);
      } else if (entry.continuation) {
        entry.errors.push('No se puede asociar el impuesto adicional porque falta RUT, tipo de documento o folio.');
        entry.taxInputs = parseRowTaxes(entry.source, entry.errors);
      } else {
        entry.errors.push('La fila no tiene Monto Total ni impuesto adicional.');
        entry.input = parseDocumentPayload(entry.source, year, entry.errors, { authoritativeTaxes: false });
      }
    });
    entries.forEach((entry) => {
      const unique = entry.errors.filter((message, position) => entry.errors.indexOf(message) === position);
      entry.errors = unique;
      const row = entry.source;
      row.__errors = unique.slice();
      row.__errorFields = errorsByField(unique);
      row.__continuation = Boolean(entry.continuation);
      row.__groupId = entry.key || `fila-${entry.index + 1}`;
      const accounts = [];
      entry.taxInputs.forEach((tax) => {
        if (!owner) return;
        const pattern = resolveTaxPattern(owner.id, tax.code, row.typeVc, tax.rateBp);
        if (pattern && !accounts.includes(pattern.accountCode)) accounts.push(pattern.accountCode);
        if (pattern && pattern.rateBp === -1 && tax.rateBp >= 0) {
          const message = `Fila ${entry.index + 2}: el impuesto ${tax.code} usa un patrón sin tasa; configúralo para ${(tax.rateBp / 100).toLocaleString('es-CL')}%.`;
          if (!notices.includes(message)) notices.push(message);
        }
      });
      row.__suggestedAccount = accounts.join(', ');
      const firstTax = entry.taxInputs[0];
      row.__taxCode = firstTax ? firstTax.code : readRowText(row, 'taxCode');
      row.__taxRate = firstTax && firstTax.rateBp >= 0 ? firstTax.rateBp / 100 : null;
      row.__taxAmount = firstTax ? firstTax.amount : safeRowAmount(row, 'plusOthTax');
      unique.forEach((message) => addIssue(issues, message));
    });
    const valid = !periodInvalid
      && !(missingHeaders && missingHeaders.length)
      && entries.every((entry) => entry.errors.length === 0);
    return {
      rows: entries.map((entry) => entry.source),
      prepared: entries,
      groups: entries.filter((entry) => entry.primary && entry.input).map((entry) => ({ primaryIndex: entry.index, input: entry.input })),
      issues,
      valid,
      groupCount: entries.filter((entry) => entry.primary).length,
      notices,
    };
  }

  function parseImportKind(kind) {
    utils.assert(REQUIRED_HEADERS[kind], 'Formato de importación no soportado.');
    return kind;
  }

  function previewImport(payload) {
    const source = payload || {};
    const kind = parseImportKind(source.kind);
    const periodErrors = [];
    const month = readInteger(source.month, 'Mes', 1, 12, periodErrors);
    const year = readInteger(source.year, 'Año', 2000, undefined, periodErrors);
    if (periodErrors.length) throw new Error(periodErrors[0]);
    utils.assert(String(source.text || '').length <= 10000000, 'El archivo CSV es demasiado grande para importar.');
    const parsed = utils.csvParse(source.text);
    utils.assert(parsed.length > 0, 'El archivo CSV está vacío.');
    const headers = parsed[0].map((header) => String(header).trim());
    const dataRows = parsed.slice(1);
    utils.assert(dataRows.length <= MAX_IMPORT_ROWS, `El CSV supera el límite de ${MAX_IMPORT_ROWS} filas por importación.`);
    const index = headerIndex(headers);
    const missingHeaders = REQUIRED_HEADERS[kind].filter((header) => index[utils.canonicalHeader(header)] === undefined);
    const rows = dataRows.map((cells) => cellsToRow(headers, cells, kind));
    const validation = validateImportRows(kind, rows, month, year, missingHeaders);
    const normalizedRows = validation.rows.map((row, index) => {
      const entry = validation.prepared[index];
      return Object.assign({}, row, {
        monthRegister: month,
        yearRegister: year,
        documentTypeName: DOCTYPE_NAMES[Number(row.documentTypeId)] || row.documentTypeName,
        __line: index + 2,
        __errors: entry.errors,
        __errorFields: errorsByField(entry.errors),
        __continuation: row.__continuation,
        __groupId: row.__groupId,
        __suggestedAccount: row.__suggestedAccount,
        __taxCode: row.__taxCode,
        __taxRate: row.__taxRate,
        __taxAmount: row.__taxAmount,
      });
    });
    return {
      headers,
      rows: normalizedRows,
      issues: validation.issues,
      valid: validation.valid,
      groupCount: validation.groupCount,
      notices: validation.notices,
    };
  }

  function normalizeIncomingRows(incoming, kind) {
    return incoming.map((row) => {
      const entries = Object.entries(row || {}).filter(([key]) => !key.startsWith('__'));
      const headers = entries.map(([key]) => key);
      const cells = entries.map(([, value]) => value);
      return cellsToRow(headers, cells, kind);
    });
  }

  function journalFieldForHeader(header) {
    const key = utils.canonicalHeader(header);
    if (!key) return null;
    const fields = Object.keys(JOURNAL_FIELD_ALIASES);
    for (const field of fields) {
      const candidates = [utils.canonicalHeader(field)].concat(JOURNAL_FIELD_ALIASES[field]);
      if (candidates.includes(key)) return field;
    }
    return null;
  }

  function journalHeaderInfo(headers) {
    const index = {};
    const fields = {};
    headers.forEach((header, position) => {
      const field = journalFieldForHeader(header);
      if (!field || index[field] !== undefined) return;
      index[field] = position;
      fields[field] = utils.canonicalHeader(header);
    });
    return { index, fields };
  }

  function journalHeaderScore(index) {
    let score = 0;
    if (index.date !== undefined) score += 2;
    if (index.debit !== undefined) score += 2;
    if (index.credit !== undefined) score += 2;
    if (index.accountCode !== undefined || index.accountName !== undefined) score += 2;
    if (index.description !== undefined) score += 1;
    if (index.entryGroup !== undefined) score += 1;
    return score;
  }

  function journalHeaderCandidate(cells) {
    const headers = cells.map((cell) => String(cell === undefined || cell === null ? '' : cell).trim());
    const info = journalHeaderInfo(headers);
    return { headers, info, score: journalHeaderScore(info.index) };
  }

  function journalMissingHeaders(index) {
    const missing = [];
    if (index.date === undefined) missing.push('Fecha');
    if (index.debit === undefined) missing.push('Debe');
    if (index.credit === undefined) missing.push('Haber');
    if (index.accountCode === undefined && index.accountName === undefined) {
      missing.push('Código Cuenta o Nombre Cuenta');
    }
    if (index.entryGroup === undefined && index.description === undefined) {
      missing.push('N° Asiento o Glosa / Descripción');
    }
    return missing;
  }

  function findJournalHeader(parsed) {
    const limit = Math.min(parsed.length, 20);
    for (let index = 0; index < limit; index += 1) {
      const candidate = journalHeaderCandidate(parsed[index]);
      if (candidate.score >= 6) return Object.assign({ headerIndex: index }, candidate);
    }
    return null;
  }

  function parseJournalCsv(text) {
    const attempts = [undefined, ';', ',', '\t', '|'];
    for (const delimiter of attempts) {
      let parsed;
      try {
        parsed = utils.csvParse(text, delimiter);
      } catch (error) {
        if (delimiter === undefined) throw error;
        continue;
      }
      if (!parsed.length) continue;
      const found = findJournalHeader(parsed);
      if (!found) continue;
      let skippedHeaders = 0;
      const dataRows = parsed.slice(found.headerIndex + 1).filter((cells) => {
        const candidate = journalHeaderCandidate(cells);
        if (candidate.score >= 6) {
          skippedHeaders += 1;
          return false;
        }
        return true;
      });
      return {
        headers: found.headers,
        headerIndex: found.headerIndex,
        info: found.info,
        dataRows,
        skippedHeaders,
      };
    }
    return null;
  }

  function journalCellsToRow(headers, cells) {
    const source = {};
    headers.forEach((header, position) => {
      const key = utils.canonicalHeader(header);
      if (!key) return;
      source[key] = cells[position] === undefined || cells[position] === null
        ? ''
        : String(cells[position]).trim();
    });
    const info = journalHeaderInfo(headers);
    const values = {};
    Object.keys(info.index).forEach((field) => {
      values[field] = source[info.fields[field]] === undefined ? '' : source[info.fields[field]];
    });
    return { source, values, index: info.index, fields: info.fields };
  }

  function normalizeJournalIncomingRows(incoming) {
    return incoming.map((row, index) => {
      const entries = Object.entries(row || {}).filter(([key]) => !key.startsWith('__'));
      const headers = entries.map(([key]) => key);
      const cells = entries.map(([, value]) => value);
      const normalized = journalCellsToRow(headers, cells);
      return Object.assign(normalized, { line: index + 2 });
    });
  }

  function journalDate(value) {
    const raw = String(value === undefined || value === null ? '' : value).trim();
    if (!raw) return null;
    const normalized = raw
      .replace(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})(.*)$/, '$1-$2-$3$4')
      .replace(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})(.*)$/, '$1/$2/$3$4');
    return utils.parseDate(normalized);
  }

  function journalAmount(value) {
    const text = String(value === undefined || value === null ? '' : value).trim().replace(/[$\s\u00a0]/g, '');
    if (!text) return 0;
    const normalized = /^-?\d{1,3}(,\d{3})+$/.test(text) ? text.replace(/,/g, '') : text;
    return utils.pesosEnteros(normalized);
  }

  function journalAccountLookup(ownerId) {
    const byCode = new Map();
    const byCanonical = new Map();
    const byName = new Map();
    const add = (map, key, account) => {
      if (!key) return;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(account);
    };
    accountsRepo.list(db, ownerId).forEach((account) => {
      add(byCode, account.code.trim(), account);
      add(byCanonical, utils.canonicalHeader(account.code), account);
      add(byName, utils.normalizeText(account.name), account);
    });
    return { byCode, byCanonical, byName };
  }

  function inferJournalAccountCategory(code) {
    const first = String(code || '').trim().charAt(0);
    if (first === '1') return 'activo';
    if (first === '2') return 'pasivo';
    if (first === '3') return 'patrimonio';
    if (first === '4') return 'ganancia';
    if (first === '5') return 'perdida';
    if (first === '6') return 'perdida';
    if (first === '7') return 'perdida';
    if (first === '8') return 'ganancia';
    if (first === '9') return 'ganancia';
    return null;
  }

  function resolveJournalAccount(lookup, codeValue, nameValue) {
    const codeText = String(codeValue === undefined || codeValue === null ? '' : codeValue).trim();
    const nameText = String(nameValue === undefined || nameValue === null ? '' : nameValue).trim();
    const notices = [];
    if (codeText) {
      const exact = lookup.byCode.get(codeText) || [];
      if (exact.length === 1) return { account: exact[0], notices };
      if (exact.length > 1) {
        return { error: `El código de cuenta ${codeText} coincide con más de una cuenta. Usa el código exacto.` };
      }
      const canonical = lookup.byCanonical.get(utils.canonicalHeader(codeText)) || [];
      if (canonical.length === 1) {
        if (canonical[0].code !== codeText) {
          notices.push(`Se normalizó el código de cuenta ${codeText} a ${canonical[0].code}.`);
        }
        return { account: canonical[0], notices };
      }
      if (canonical.length > 1) {
        return { error: `El código de cuenta ${codeText} coincide con más de una cuenta. Usa el código exacto.` };
      }
      const byCodeName = lookup.byName.get(utils.normalizeText(codeText)) || [];
      if (byCodeName.length === 1) {
        notices.push(`Se resolvió la cuenta ${codeText} como ${byCodeName[0].code} ${byCodeName[0].name}.`);
        return { account: byCodeName[0], notices };
      }
      if (byCodeName.length > 1) {
        return { error: `Hay más de una cuenta con el nombre ${codeText}. Usa el código contable.` };
      }
    }
    if (nameText) {
      const byName = lookup.byName.get(utils.normalizeText(nameText)) || [];
      if (byName.length === 1) {
        notices.push(`Se resolvió la cuenta ${codeText || nameText} como ${byName[0].code} ${byName[0].name}.`);
        return { account: byName[0], notices };
      }
      if (byName.length > 1) {
        return { error: `Hay más de una cuenta con el nombre ${nameText}. Usa el código contable.` };
      }
    }
    if (codeText) {
      const category = inferJournalAccountCategory(codeText);
      if (!category) {
        return { error: `No se puede crear la cuenta ${codeText} porque su prefijo no permite inferir una categoría (1 activo, 2 pasivo, 3 patrimonio, 4 ganancia, 5 pérdida).` };
      }
      return { missing: { code: codeText, name: nameText, category } };
    }
    return {
      error: 'La línea no tiene una cuenta contable válida.',
    };
  }

  function journalFieldHeader(field, fieldHeaders) {
    if (fieldHeaders && fieldHeaders[field]) return fieldHeaders[field];
    return utils.canonicalHeader(JOURNAL_FIELD_HEADERS[field] || field);
  }

  function journalEntryError(entry, field, message, fieldHeaders) {
    entry.errors.push(message);
    const key = journalFieldHeader(field, fieldHeaders);
    if (!entry.errorFields[key]) entry.errorFields[key] = [];
    if (!entry.errorFields[key].includes(message)) entry.errorFields[key].push(message);
  }

  function addJournalIssue(issues, message) {
    if (!issues.general) issues.general = [];
    if (!issues.general.includes(message)) issues.general.push(message);
  }

  function validateJournalImportRows(rows, missingHeaders, fieldHeaders, options) {
    const settings = options || {};
    const createMissingAccounts = settings.createMissingAccounts === true;
    const assignNumbers = settings.assignNumbers === true;
    const allowDuplicates = settings.allowDuplicates === true;
    const issues = {};
    const notices = [];
    const owner = ownersRepo.active(db);
    const year = workingYear();
    let globalInvalid = false;
    (missingHeaders || []).forEach((header) => {
      addJournalIssue(issues, `Falta la columna obligatoria: ${header}.`);
      globalInvalid = true;
    });
    if (!owner) {
      addJournalIssue(issues, 'No hay una empresa activa para validar los asientos.');
      globalInvalid = true;
    }
    const startKey = owner ? owner.startYear * 12 + owner.startMonth : null;
    const startLabel = owner ? periodLabel(owner.startMonth, owner.startYear) : '';
    const lookup = owner ? journalAccountLookup(owner.id) : null;
    const missingAccountsByCode = new Map();

    const entries = rows.map((item, index) => {
      const values = Object.assign({}, item.values);
      const source = Object.assign({}, item.source);
      const dateRaw = String(values.date === undefined || values.date === null ? '' : values.date).trim();
      return {
        index,
        line: item.line || index + 2,
        source,
        values,
        dateRaw,
        date: journalDate(dateRaw),
        groupValue: String(values.entryGroup === undefined || values.entryGroup === null ? '' : values.entryGroup).trim(),
        groupKey: '',
        groupLabel: '',
        entryNumber: null,
        ignored: false,
        account: null,
        debit: 0,
        credit: 0,
        amountValid: true,
        errors: [],
        errorFields: {},
      };
    });

    entries.forEach((entry) => {
      const debit = journalAmount(entry.values.debit);
      const credit = journalAmount(entry.values.credit);
      entry.ignored = debit === 0 && credit === 0;
      if (!entry.ignored) return;
      entry.debit = 0;
      entry.credit = 0;
      entry.groupKey = 'ignored';
      entry.values.entryGroup = '';
      if (fieldHeaders && fieldHeaders.entryGroup) entry.source[fieldHeaders.entryGroup] = '';
    });

    let fallbackId = 0;
    let previousSignature = '';
    const lastSuffixByGroupValue = new Map();
    entries.filter((entry) => !entry.ignored).forEach((entry) => {
      if (entry.groupValue) {
        const suffixFor = (dated) => (allowDuplicates ? dated : dated.slice(0, 4));
        const suffix = entry.date
          ? suffixFor(entry.date)
          : (lastSuffixByGroupValue.get(entry.groupValue) || '');
        if (entry.date) lastSuffixByGroupValue.set(entry.groupValue, suffixFor(entry.date));
        entry.groupKey = `g:${entry.groupValue}#${suffix}`;
        previousSignature = '';
        return;
      }
      const signature = `${utils.normalizeText(entry.values.date)}|${utils.normalizeText(entry.values.description)}`;
      if (signature !== previousSignature) {
        fallbackId += 1;
        previousSignature = signature;
      }
      entry.groupKey = `f:${fallbackId}`;
    });

    const groups = new Map();
    entries.forEach((entry) => {
      if (entry.ignored) return;
      if (!groups.has(entry.groupKey)) groups.set(entry.groupKey, []);
      groups.get(entry.groupKey).push(entry);
    });
    if (entries.length === 0 || entries.every((entry) => entry.ignored)) {
      addJournalIssue(issues, 'El archivo no contiene líneas de asientos para importar.');
    }

    const numberState = new Map();
    const assignments = new Map();
    function numberStateFor(groupYear) {
      if (!numberState.has(groupYear)) {
        numberState.set(groupYear, {
          db: new Set(owner ? journalsRepo.entryNumbers(db, owner.id, groupYear) : []),
          file: new Set(),
        });
      }
      return numberState.get(groupYear);
    }
    function lowestFree(groupYear) {
      const state = numberStateFor(groupYear);
      let candidate = 1;
      while (state.db.has(candidate) || state.file.has(candidate)) candidate += 1;
      state.file.add(candidate);
      return candidate;
    }
    function recordAssignment(groupYear, assigned, original) {
      if (!assignments.has(groupYear)) assignments.set(groupYear, []);
      assignments.get(groupYear).push({ assigned, original });
    }

    let groupNumber = 0;
    let totalDebit = 0;
    let totalCredit = 0;
    const groupSignatures = new Map();
    const occurrences = new Map();
    const preparedGroups = [];
    groups.forEach((members, key) => {
      groupNumber += 1;
      const explicit = key.startsWith('g:');
      const rawLabel = explicit ? key.slice(2).split('#')[0] : '';
      const label = explicit ? `N° ${rawLabel}` : String(groupNumber);
      const displayLabel = explicit ? `Asiento N° ${rawLabel}` : `Asiento ${groupNumber}`;
      const group = {
        key,
        label,
        displayLabel,
        explicit,
        entryNumber: null,
        members,
        date: null,
        year: null,
        month: null,
        description: '',
        errors: [],
        totalDebit: 0,
        totalCredit: 0,
      };

      const validDates = members.map((member) => member.date).filter(Boolean);
      const uniqueDates = Array.from(new Set(validDates));
      if (uniqueDates.length > 0) group.date = uniqueDates[0];
      if (uniqueDates.length > 1) {
        group.errors.push(`Las fechas del asiento ${label} no coinciden.`);
      }
      members.forEach((member) => {
        if (!member.dateRaw && explicit && group.date) {
          member.date = group.date;
          member.values.date = group.date;
          if (fieldHeaders.date) member.source[fieldHeaders.date] = utils.formatDate(group.date);
          const notice = `Se completó la fecha vacía del asiento ${label}.`;
          if (!notices.includes(notice)) notices.push(notice);
        }
      });

      const groupYear = group.date ? Number(group.date.slice(0, 4)) : null;
      if (groupYear !== null) {
        const state = numberStateFor(groupYear);
        const numericLabel = explicit && /^[0-9]+$/.test(rawLabel) ? Number(rawLabel) : null;
        if (!assignNumbers && numericLabel !== null && numericLabel > 0) {
          if (state.db.has(numericLabel)) {
            group.errors.push(`El asiento N° ${numericLabel} del año ${groupYear} ya existe para la empresa activa. Usa otro número en la grilla.`);
          } else if (state.file.has(numericLabel)) {
            group.errors.push(`El asiento N° ${numericLabel} del año ${groupYear} está repetido en el archivo.`);
          }
          state.file.add(numericLabel);
          group.entryNumber = numericLabel;
        } else {
          group.entryNumber = lowestFree(groupYear);
        }
        if (assignNumbers) recordAssignment(groupYear, group.entryNumber, explicit ? rawLabel : '');
        group.label = String(group.entryNumber);
        group.displayLabel = `Asiento N° ${group.entryNumber}`;
        members.forEach((member) => {
          member.entryNumber = group.entryNumber;
          member.values.entryGroup = String(group.entryNumber);
          if (fieldHeaders && fieldHeaders.entryGroup) {
            member.source[fieldHeaders.entryGroup] = String(group.entryNumber);
          }
        });
        if (explicit) {
          const occurrenceKey = `${groupYear}#${rawLabel}`;
          if (!occurrences.has(occurrenceKey)) {
            occurrences.set(occurrenceKey, { year: groupYear, rawLabel, numbers: [] });
          }
          occurrences.get(occurrenceKey).numbers.push(group.entryNumber);
        }
      } else {
        members.forEach((member) => {
          member.values.entryGroup = '';
          if (fieldHeaders && fieldHeaders.entryGroup) member.source[fieldHeaders.entryGroup] = '';
        });
      }

      const descriptions = members
        .map((member) => String(member.values.description === undefined || member.values.description === null ? '' : member.values.description).trim())
        .filter(Boolean);
      group.description = descriptions[0] || `Asiento importado ${label}`;
      if (!explicit && descriptions.length === 0) {
        group.errors.push(`El asiento ${label} no tiene N° Asiento ni Glosa para identificarlo.`);
      }

      members.forEach((member) => {
        member.groupLabel = displayLabel;
        if (!String(member.values.description || '').trim()) {
          member.values.description = group.description;
          if (fieldHeaders.description) member.source[fieldHeaders.description] = group.description;
        }
        if (member.ignored) return;
        if (!member.date) {
          const message = member.dateRaw
            ? `La fecha ${member.dateRaw} no es válida.`
            : `La fecha de la línea ${member.line} está vacía.`;
          journalEntryError(member, 'date', message, fieldHeaders);
        } else {
          const dateYear = Number(member.date.slice(0, 4));
          const dateMonth = Number(member.date.slice(5, 7));
          if (dateYear !== year) {
            journalEntryError(member, 'date', `La fecha ${utils.formatDate(member.date)} no pertenece al año de trabajo ${year}.`, fieldHeaders);
          } else if (startKey !== null && dateYear * 12 + dateMonth < startKey) {
            journalEntryError(member, 'date', `La fecha ${utils.formatDate(member.date)} es anterior al inicio de actividades (${startLabel}).`, fieldHeaders);
          } else if (owner && periodsRepo.isClosed(db, owner.id, dateYear)) {
            journalEntryError(member, 'date', `El año ${dateYear} está cerrado. Reabre el período antes de importar.`, fieldHeaders);
          }
          group.year = dateYear;
          group.month = dateMonth;
        }
        if (lookup) {
          const resolved = resolveJournalAccount(lookup, member.values.accountCode, member.values.accountName);
          if (resolved.error) {
            const field = String(member.values.accountCode || '').trim() ? 'accountCode' : 'accountName';
            journalEntryError(member, field, resolved.error, fieldHeaders);
          } else if (resolved.missing) {
            const missing = resolved.missing;
            const existing = missingAccountsByCode.get(missing.code);
            if (existing) {
              if (!existing.name && missing.name) existing.name = missing.name;
              if (missing.name && existing.name && utils.normalizeText(existing.name) !== utils.normalizeText(missing.name)) {
                existing.conflictNames.add(missing.name);
              }
              existing.rowCount += 1;
            } else {
              missingAccountsByCode.set(missing.code, {
                code: missing.code,
                name: missing.name || `Cuenta ${missing.code}`,
                category: missing.category,
                rowCount: 1,
                conflictNames: new Set(missing.name ? [missing.name] : []),
              });
            }
            member.account = { code: missing.code, name: missing.name || `Cuenta ${missing.code}`, category: missing.category };
            member.values.accountCode = missing.code;
            if (missing.name) member.values.accountName = missing.name;
            if (fieldHeaders.accountCode) member.source[fieldHeaders.accountCode] = missing.code;
            if (fieldHeaders.accountName && missing.name) member.source[fieldHeaders.accountName] = missing.name;
            if (!createMissingAccounts) {
              journalEntryError(member, 'accountCode', `La cuenta contable ${missing.code} no existe para la empresa activa.`, fieldHeaders);
            }
          } else {
            member.account = resolved.account;
            member.values.accountCode = resolved.account.code;
            member.values.accountName = resolved.account.name;
            if (fieldHeaders.accountCode) member.source[fieldHeaders.accountCode] = resolved.account.code;
            if (fieldHeaders.accountName) member.source[fieldHeaders.accountName] = resolved.account.name;
            (resolved.notices || []).forEach((notice) => {
              if (!notices.includes(notice)) notices.push(notice);
            });
          }
        }

        const debit = journalAmount(member.values.debit);
        const credit = journalAmount(member.values.credit);
        if (debit === null) {
          member.amountValid = false;
          journalEntryError(member, 'debit', `El Debe de la línea ${member.line} no es un monto entero válido.`, fieldHeaders);
        } else if (debit < 0) {
          member.amountValid = false;
          journalEntryError(member, 'debit', `El Debe de la línea ${member.line} no puede ser negativo.`, fieldHeaders);
        } else {
          member.debit = debit;
        }
        if (credit === null) {
          member.amountValid = false;
          journalEntryError(member, 'credit', `El Haber de la línea ${member.line} no es un monto entero válido.`, fieldHeaders);
        } else if (credit < 0) {
          member.amountValid = false;
          journalEntryError(member, 'credit', `El Haber de la línea ${member.line} no puede ser negativo.`, fieldHeaders);
        } else {
          member.credit = credit;
        }
        if (member.amountValid && fieldHeaders.debit !== undefined && fieldHeaders.credit !== undefined) {
          if (member.debit > 0 && member.credit > 0) {
            const message = `La línea ${member.line} debe registrar solo Debe o solo Haber.`;
            journalEntryError(member, 'debit', message, fieldHeaders);
            journalEntryError(member, 'credit', message, fieldHeaders);
          } else if (member.debit <= 0 && member.credit <= 0) {
            const message = `La línea ${member.line} debe tener un monto en Debe o Haber.`;
            journalEntryError(member, 'debit', message, fieldHeaders);
            journalEntryError(member, 'credit', message, fieldHeaders);
          }
        }
      });

      group.totalDebit = members.reduce((sum, member) => sum + (member.ignored ? 0 : Number.isInteger(member.debit) ? member.debit : 0), 0);
      group.totalCredit = members.reduce((sum, member) => sum + (member.ignored ? 0 : Number.isInteger(member.credit) ? member.credit : 0), 0);
      totalDebit += group.totalDebit;
      totalCredit += group.totalCredit;
      if (members.length > MAX_JOURNAL_LINES) {
        group.errors.push(`El asiento ${label} supera el límite de ${MAX_JOURNAL_LINES} líneas.`);
      }
      if (members.length < 2) {
        group.errors.push(`El asiento ${label} debe tener al menos dos líneas.`);
      }
      if (group.totalDebit <= 0 && group.totalCredit <= 0) {
        group.errors.push(`El asiento ${label} no tiene montos.`);
      } else if (group.totalDebit !== group.totalCredit) {
        group.errors.push(`El asiento ${label} no está cuadrado. Debe: ${group.totalDebit}, Haber: ${group.totalCredit}.`);
      }
      group.errors.forEach((message) => {
        members.forEach((member) => {
          if (!member.errors.includes(message)) member.errors.push(message);
        });
      });

      if (group.errors.length > 0 || members.some((member) => member.errors.length > 0) || !group.date) return;
      const signature = [
        group.date,
        utils.normalizeText(group.description),
        ...members.map((member) => `${member.account.code}|${member.debit}|${member.credit}`).sort(),
      ].join('~');
      if (allowDuplicates) {
        const previous = groupSignatures.get(signature);
        if (previous === undefined) {
          groupSignatures.set(signature, group.label);
        } else {
          const notice = `El asiento N° ${group.label} coincide con el asiento N° ${previous} (misma fecha, glosa, cuentas y montos). No es un error: se importará igualmente.`;
          if (!notices.includes(notice)) notices.push(notice);
        }
      } else {
        if (groupSignatures.has(signature)) {
          const message = `El asiento ${label} está duplicado en el archivo (coincide con ${groupSignatures.get(signature)}).`;
          members.forEach((member) => {
            if (!member.errors.includes(message)) member.errors.push(message);
          });
          return;
        }
        groupSignatures.set(signature, label);
      }
      preparedGroups.push({
        label,
        entryNumber: group.entryNumber,
        date: group.date,
        year: group.year,
        month: group.month,
        description: group.description,
        entries: members.map((member) => ({
          accountCode: member.account.code,
          componentName: 'manual',
          debit: member.debit,
          credit: member.credit,
        })),
        totalDebit: group.totalDebit,
        totalCredit: group.totalCredit,
      });
    });

    const missingAccounts = Array.from(missingAccountsByCode.values()).map((item) => {
      const conflictNames = Array.from(item.conflictNames).filter(Boolean);
      return {
        code: item.code,
        name: item.name || `Cuenta ${item.code}`,
        category: item.category,
        rowCount: item.rowCount,
        conflict: conflictNames.length > 1,
      };
    }).sort((left, right) => left.code.localeCompare(right.code));

    missingAccounts.forEach((item) => {
      if (item.conflict) {
        addJournalIssue(issues, `El código de cuenta ${item.code} aparece con nombres distintos en el archivo. Usa un solo nombre para poder crearla.`);
        globalInvalid = true;
      } else if (createMissingAccounts) {
        const notice = `Se creará la cuenta ${item.code} - ${item.name} (${item.category}) al confirmar la importación.`;
        if (!notices.includes(notice)) notices.push(notice);
      }
    });

    assignments.forEach((items, assignedYear) => {
      const changed = items.filter((item) => item.original !== '' && item.original !== String(item.assigned));
      if (changed.length === 0) return;
      const numbers = items.map((item) => item.assigned);
      const min = Math.min(...numbers);
      const max = Math.max(...numbers);
      const range = min === max ? `N° ${min}` : `N° ${min} a ${max}`;
      notices.push(`Año ${assignedYear}: se propusieron los asientos ${range} porque algunos números del archivo ya existen o no son correlativos.`);
    });

    if (allowDuplicates) {
      occurrences.forEach(({ year: occurrenceYear, rawLabel: occurrenceLabel, numbers }) => {
        if (numbers.length < 2) return;
        const displayOriginal = /^[0-9]+$/.test(occurrenceLabel) ? String(Number(occurrenceLabel)) : occurrenceLabel;
        const list = numbers.map((number) => `N° ${number}`).join(' e ');
        const notice = `El asiento N° ${displayOriginal} aparece ${numbers.length} veces en ${occurrenceYear}; se importará como asientos separados ${list}. No es un error.`;
        if (!notices.includes(notice)) notices.push(notice);
      });
    }

    entries.forEach((entry) => {
      const unique = Array.from(new Set(entry.errors));
      entry.errors = unique;
      entry.source.__line = entry.line;
      entry.source.__errors = unique;
      entry.source.__errorFields = entry.errorFields;
      entry.source.__groupLabel = entry.groupLabel;
      entry.source.__ignored = entry.ignored;
      unique.forEach((message) => addJournalIssue(issues, message));
    });

    const valid = !globalInvalid
      && entries.length > 0
      && groups.size > 0
      && entries.every((entry) => entry.errors.length === 0)
      && preparedGroups.length === groups.size;
    return {
      rows: entries.map((entry) => entry.source),
      groups: preparedGroups,
      issues,
      valid,
      groupCount: groups.size,
      notices,
      totalDebit,
      totalCredit,
      missingAccounts: missingAccounts.map(({ conflict, ...item }) => item),
    };
  }

  function previewJournalImport(payload) {
    const source = payload || {};
    utils.assert(String(source.text || '').length <= 10000000, 'El archivo CSV es demasiado grande para importar.');
    const parsedFile = parseJournalCsv(source.text);
    utils.assert(parsedFile, 'El archivo no parece un Libro Diario. Debe incluir columnas como Fecha, Debe, Haber y Cuenta.');
    utils.assert(parsedFile.dataRows.length <= MAX_JOURNAL_IMPORT_ROWS, `El CSV supera el límite de ${MAX_JOURNAL_IMPORT_ROWS} filas por importación.`);
    const missingHeaders = journalMissingHeaders(parsedFile.info.index);
    const rows = parsedFile.dataRows.map((cells, index) => {
      const normalized = journalCellsToRow(parsedFile.headers, cells);
      return Object.assign(normalized, { line: parsedFile.headerIndex + index + 2 });
    });
    const validation = validateJournalImportRows(rows, missingHeaders, parsedFile.info.fields, {
      assignNumbers: true,
      allowDuplicates: source.imported === true,
    });
    if (parsedFile.skippedHeaders > 0) {
      validation.notices.unshift(`Se omitieron ${parsedFile.skippedHeaders} fila(s) de cabecera repetida.`);
    }
    return {
      headers: parsedFile.headers,
      rows: validation.rows,
      issues: validation.issues,
      valid: validation.valid,
      groupCount: validation.groupCount,
      notices: validation.notices,
      totalDebit: validation.totalDebit,
      totalCredit: validation.totalCredit,
      missingAccounts: validation.missingAccounts,
    };
  }

  function validateJournalImport(payload) {
    const source = payload || {};
    const incoming = Array.isArray(source.rows) ? source.rows : [];
    utils.assert(incoming.length <= MAX_JOURNAL_IMPORT_ROWS, `La importación supera el límite de ${MAX_JOURNAL_IMPORT_ROWS} filas.`);
    utils.assert(incoming.length > 0, 'No hay asientos para validar.');
    const rows = normalizeJournalIncomingRows(incoming);
    const first = rows[0];
    const validation = validateJournalImportRows(
      rows,
      journalMissingHeaders(first ? first.index : {}),
      first ? first.fields : {},
      {
        createMissingAccounts: source.createMissingAccounts === true,
        allowDuplicates: source.imported === true,
      },
    );
    return {
      rows: validation.rows,
      issues: validation.issues,
      valid: validation.valid,
      groupCount: validation.groupCount,
      notices: validation.notices,
      totalDebit: validation.totalDebit,
      totalCredit: validation.totalCredit,
      missingAccounts: validation.missingAccounts,
    };
  }

  function confirmJournalImport(payload) {
    const source = payload || {};
    const incoming = Array.isArray(source.rows) ? source.rows : [];
    utils.assert(incoming.length <= MAX_JOURNAL_IMPORT_ROWS, `La importación supera el límite de ${MAX_JOURNAL_IMPORT_ROWS} filas.`);
    utils.assert(incoming.length > 0, 'No hay asientos para importar.');
    const rows = normalizeJournalIncomingRows(incoming);
    const first = rows[0];
    const validation = validateJournalImportRows(
      rows,
      journalMissingHeaders(first ? first.index : {}),
      first ? first.fields : {},
      {
        createMissingAccounts: source.createMissingAccounts === true,
        allowDuplicates: source.imported === true,
      },
    );
    if (!validation.valid) {
      const failing = validation.rows
        .map((row, index) => ({ index, errors: Array.isArray(row.__errors) ? row.__errors : [] }))
        .filter((item) => item.errors.length > 0);
      if (failing.length > 0) {
        const detail = failing
          .slice(0, 5)
          .map((item) => `fila ${item.index + 1}: ${item.errors.join('; ')}`)
          .join(' | ');
        const rest = failing.length > 5 ? ` | ... y ${failing.length - 5} fila(s) más` : '';
        throw new Error(`No se importó ningún asiento. ${detail}${rest}.`);
      }
      const issues = Object.values(validation.issues).flat();
      throw new Error(`No se importó ningún asiento. ${issues.join(' ') || 'Revisa los datos antes de importar.'}`);
    }
    const owner = requireActiveOwner();
    run(() => {
      if (source.createMissingAccounts === true) {
        (validation.missingAccounts || []).forEach((item) => {
          if (accountsRepo.byCode(db, owner.id, item.code)) return;
          accountsRepo.create(db, {
            ownerId: owner.id,
            code: item.code,
            name: item.name || `Cuenta ${item.code}`,
            category: item.category,
          });
        });
      }
      validation.groups.forEach((group) => {
        const normalized = normalizeEntries(group.entries, 'manual', owner.id);
        assertPeriodOpen(owner.id, group.year, group.month);
        utils.assert(
          !journalsRepo.entryNumbers(db, owner.id, group.year).includes(group.entryNumber),
          `El asiento N° ${group.entryNumber} del año ${group.year} ya existe para la empresa activa. Cambia el número en la grilla.`,
        );
        insertJournalInternal({
          ownerId: owner.id,
          vcDocumentId: null,
          refDocPayed: null,
          year: group.year,
          entryNumber: group.entryNumber,
          date: group.date,
          description: group.description,
          totalDebit: normalized.totalDebit,
          totalCredit: normalized.totalCredit,
          isBalanced: true,
          imported: source.imported === true,
        }, normalized.entries);
      });
    });
    return snapshot();
  }

  function validateImport(payload) {
    const source = payload || {};
    const kind = parseImportKind(source.kind);
    const periodErrors = [];
    const month = readInteger(source.month, 'Mes', 1, 12, periodErrors);
    const year = readInteger(source.year, 'Año', 2000, undefined, periodErrors);
    if (periodErrors.length) throw new Error(periodErrors[0]);
    const incoming = Array.isArray(source.rows) ? source.rows : [];
    utils.assert(incoming.length <= MAX_IMPORT_ROWS, `La importación supera el límite de ${MAX_IMPORT_ROWS} filas.`);
    utils.assert(incoming.length > 0, 'No hay documentos para validar.');
    const rows = normalizeIncomingRows(incoming, kind);
    const validation = validateImportRows(kind, rows, month, year, []);
    return {
      rows: validation.rows,
      issues: validation.issues,
      valid: validation.valid,
      groupCount: validation.groupCount,
      notices: validation.notices,
    };
  }

  function confirmImport(payload) {
    const source = payload || {};
    const kind = parseImportKind(source.kind);
    const periodErrors = [];
    const month = readInteger(source.month, 'Mes', 1, 12, periodErrors);
    const year = readInteger(source.year, 'Año', 2000, undefined, periodErrors);
    if (periodErrors.length) throw new Error(periodErrors[0]);
    const incoming = Array.isArray(source.rows) ? source.rows : [];
    utils.assert(incoming.length <= MAX_IMPORT_ROWS, `La importación supera el límite de ${MAX_IMPORT_ROWS} filas.`);
    utils.assert(incoming.length > 0, 'No hay documentos para importar.');
    const rows = normalizeIncomingRows(incoming, kind);
    const validation = validateImportRows(kind, rows, month, year, []);
    if (!validation.valid) {
      const failing = validation.prepared
        .map((item, index) => ({ index, errors: item.errors }))
        .filter((item) => item.errors.length > 0);
      if (failing.length > 0) {
        const detail = failing
          .slice(0, 5)
          .map((item) => `fila ${item.index + 1}: ${item.errors.join('; ')}`)
          .join(' | ');
        const rest = failing.length > 5 ? ` | ... y ${failing.length - 5} fila(s) más` : '';
        throw new Error(`No se importó ningún documento. ${detail}${rest}.`);
      }
      const issues = Object.values(validation.issues).flat();
      throw new Error(`No se importó ningún documento. ${issues.join(' ') || 'Revisa los datos antes de importar.'}`);
    }
    run(() => {
      validation.groups.forEach((item) => insertDocumentInternal(item.input, { normalized: true }));
    });
    return snapshot();
  }

  function importGenericCsv(payload) {
    utils.assert(String((payload && payload.text) || '').length <= 10000000, 'El archivo CSV es demasiado grande para importar.');
    const parsed = utils.csvParse(payload && payload.text);
    utils.assert(parsed.length > 0, 'El archivo CSV está vacío.');
    const headers = parsed[0].map((header) => String(header).trim());
    const dataRows = parsed.slice(1);
    utils.assert(dataRows.length <= MAX_IMPORT_ROWS, `El CSV supera el límite de ${MAX_IMPORT_ROWS} filas por importación.`);
    const errors = [];
    const documents = [];
    dataRows.forEach((cells, index) => {
      const row = cellsToRow(headers, cells, null);
      const rowErrors = [];
      const document = parseDocumentPayload(row, workingYear(), rowErrors);
      rowErrors.forEach((message) => errors.push(`Línea ${index + 2}: ${message}`));
      documents.push(document);
    });
    if (errors.length) throw new Error(`Errores en el CSV: ${errors.join(' | ')}.`);
    utils.assert(documents.length > 0, 'El archivo CSV no contiene filas de datos para procesar.');
    run(() => {
      documents.forEach((document) => insertDocumentInternal(document, { normalized: true }));
    });
    return snapshot();
  }

  function param(params, names, fallback) {
    const source = params && typeof params === 'object' ? params : {};
    for (const name of names) {
      if (source[name] !== undefined && source[name] !== null && source[name] !== '') return source[name];
    }
    return fallback;
  }

  function toCsv(rows) {
    return `\uFEFF${rows.map((row) => row.map(utils.csvEscape).join(';')).join('\r\n')}`;
  }

  function activeOwnerFrom(snap) {
    const selected = snap.owners.find((owner) => owner.id === snap.settings.activeOwnerId);
    return selected || snap.owners.find((owner) => owner.isActive) || snap.owners[0] || null;
  }

  function closingDate(journal, snap) {
    if (!journal.vcDocumentId) return journal.date;
    const document = snap.documents.find((item) => item.id === journal.vcDocumentId);
    if (!document) return journal.date;
    return utils.monthEnd(document.yearRegister, document.monthRegister)
      || (document.dateCentralize ? utils.monthEnd(document.dateCentralize) : null)
      || utils.parseDate(document.date)
      || journal.date;
  }

  function filteredJournals(snap, params, year) {
    const owner = activeOwnerFrom(snap);
    if (!owner) return [];
    const entryFrom = Number(param(params, ['entryFrom', 'entry_from'], -Infinity));
    const entryTo = Number(param(params, ['entryTo', 'entry_to'], Infinity));
    const dateFrom = String(param(params, ['dateFrom', 'date_from'], ''));
    const dateTo = String(param(params, ['dateTo', 'date_to'], ''));
    const folioFromRaw = param(params, ['folioFrom', 'folio_from'], null);
    const folioToRaw = param(params, ['folioTo', 'folio_to'], null);
    const hasFolioFrom = folioFromRaw !== null && folioFromRaw !== '';
    const hasFolioTo = folioToRaw !== null && folioToRaw !== '';
    const folioFrom = hasFolioFrom ? Number(folioFromRaw) : -Infinity;
    const folioTo = hasFolioTo ? Number(folioToRaw) : Infinity;
    const hasFolioRange = hasFolioFrom || hasFolioTo;
    const documentTypeRaw = param(params, ['documentTypeId', 'document_type_id', 'doctype'], null);
    const documentTypeId = documentTypeRaw === null || documentTypeRaw === '' ? null : Number(documentTypeRaw);
    const rut = String(param(params, ['rut'], '')).toLowerCase();
    const folioRef = String(param(params, ['folioRef', 'folio_ref'], '')).trim().toLowerCase();
    const hasDateRange = Boolean(dateFrom || dateTo);
    const explicitYear = param(params, ['year'], null);
    const effectiveYear = explicitYear !== null ? year : (hasDateRange ? null : year);
    return snap.journals
      .filter((journal) => journal.ownerId === owner.id)
      .filter((journal) => Number.isInteger(effectiveYear) ? journal.year === effectiveYear : true)
      .filter((journal) => journal.entryNumber >= entryFrom && journal.entryNumber <= entryTo)
      .filter((journal) => {
        const date = closingDate(journal, snap);
        return (!dateFrom || date >= dateFrom) && (!dateTo || date <= dateTo);
      })
      .filter((journal) => {
        const document = snap.documents.find((item) => item.id === journal.vcDocumentId);
        const paidDocument = journal.refDocPayed === null
          ? null
          : snap.documents.find((item) => item.id === journal.refDocPayed);
        if (documentTypeId !== null && (!document || document.documentTypeId !== documentTypeId)) return false;
        if (folioRef) {
          const reference = journal.refDocPayed !== null
            ? String(paidDocument ? paidDocument.folio : '')
            : String(document ? document.folioRef : '');
          if (!reference.toLowerCase().includes(folioRef)) return false;
        }
        if (hasFolioRange && !document) return false;
        if (document && (document.folio < folioFrom || document.folio > folioTo)) return false;
        if (!rut) return true;
        if (!document) return false;
        const entity = snap.entities.find((item) => item.id === document.entityId);
        return String(entity ? entity.rut : '').toLowerCase().includes(rut);
      })
      .sort((a, b) => closingDate(a, snap).localeCompare(closingDate(b, snap)) || a.entryNumber - b.entryNumber || a.id - b.id);
  }

  function accountName(snap, ownerId, code) {
    const account = snap.accounts.find((item) => item.ownerId === ownerId && item.code === code);
    return account ? account.name : 'Sin nombre';
  }

  function systemJournalRows(snap, params, usarEntryNumber = false) {
    const year = Number(param(params, ['year'], snap.settings.workingYear));
    const journals = filteredJournals(snap, params, year);
    const rows = [['Asiento ID', 'Fecha', 'Glosa', 'Doc V/C ID', 'Estado', 'Codigo Cuenta', 'Componente', 'Debe', 'Haber']];
    journals.forEach((journal, index) => {
      const entries = snap.journalEntries.filter((entry) => entry.journalId === journal.id);
      entries.forEach((entry) => {
        rows.push([
          usarEntryNumber ? journal.entryNumber : journal.id,
          closingDate(journal, snap),
          journal.description || 'Sin descripción',
          journal.vcDocumentId || '',
          journal.isBalanced ? 'Cuadrado' : 'Descuadrado',
          entry.accountCode,
          accountName(snap, journal.ownerId, entry.accountCode),
          entry.debit,
          entry.credit,
        ]);
      });
      if (index < journals.length - 1) rows.push(['---', '---', '---', '---', '---', '---', '---', '---', '---']);
    });
    return rows;
  }

  function journalRows(snap, params) {
    const year = Number(param(params, ['year'], snap.settings.workingYear));
    const rows = [['Asiento ID', 'Fecha', 'Tipo', 'Número', 'Glosa', 'Total Debe', 'Total Haber', 'Estado', 'Documento V/C']];
    filteredJournals(snap, params, year).forEach((journal) => {
      rows.push([
        journal.id,
        closingDate(journal, snap),
        journal.vcDocumentId ? 'Documento' : (journal.refDocPayed ? 'Pago' : 'Manual'),
        journal.entryNumber,
        journal.description || 'Sin descripción',
        journal.totalDebit,
        journal.totalCredit,
        journal.isBalanced ? 'Cuadrado' : 'Descuadrado',
        journal.vcDocumentId || journal.refDocPayed || '',
      ]);
    });
    return rows;
  }

  function documentRows(snap, params) {
    const owner = activeOwnerFrom(snap);
    const month = param(params, ['month', 'mes'], null);
    const year = param(params, ['year'], null);
    const typeVc = param(params, ['typeVc', 'type_vc'], null);
    const documents = owner
      ? snap.documents
        .filter((document) => document.ownerId === owner.id)
        .filter((document) => month === null || document.monthRegister === Number(month))
        .filter((document) => year === null || document.yearRegister === Number(year))
        .filter((document) => typeVc === null || document.typeVc === String(typeVc).toUpperCase())
      : [];
    const documentIds = new Set(documents.map((document) => document.id));
    const taxCodes = Array.from(new Set((snap.documentTaxes || [])
      .filter((tax) => documentIds.has(tax.documentId))
      .map((tax) => tax.code)))
      .sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));
    const taxByDocument = new Map();
    (snap.documentTaxes || []).forEach((tax) => {
      if (!documentIds.has(tax.documentId)) return;
      if (!taxByDocument.has(tax.documentId)) taxByDocument.set(tax.documentId, new Map());
      const docTaxes = taxByDocument.get(tax.documentId);
      docTaxes.set(tax.code, (docTaxes.get(tax.code) || 0) + tax.amount);
    });
    const showTaxDetail = modulesModule.normalizeModules(snap.settings && snap.settings.enabledModules)
      .includes('document-book-detail');
    const detailedTotalFor = (document) => {
      let total = 0;
      (taxByDocument.get(document.id) || new Map()).forEach((amount) => {
        total += amount;
      });
      return total;
    };
    const residualFor = (document) => document.plusOthTax - detailedTotalFor(document);
    const hasResidual = documents.some((document) => residualFor(document) !== 0);
    const taxHeaders = showTaxDetail
      ? [
        ...taxCodes.map((code) => `Impuesto ${code}`),
        ...(hasResidual ? ['Otros Impuestos (sin detalle)'] : []),
      ]
      : ['Otros Impuestos (+)'];
    const amountKeys = ['net', 'exempt', 'vatRec', 'vatNoRec', 'plusOthTax', 'minusOthTax', 'total'];
    const rows = [[
      'Tipo Documento', 'Folio', 'Fecha', 'RUT', 'Razón Social',
      'Neto', 'Exento', 'IVA Recuperable', 'IVA No Recuperable',
      ...taxHeaders,
      'Impuestos Retenidos (-)', 'Total',
    ]];
    if (!owner) return rows;
    const groups = new Map();
    documents.forEach((document) => {
      const type = snap.documentTypes.find((item) => item.doctype === document.documentTypeId);
      const group = groups.get(document.documentTypeId) || {
        doctype: document.documentTypeId,
        name: type ? type.name : systemRepo.documentTypeName(document.documentTypeId),
        documents: [],
        totals: { net: 0, exempt: 0, vatRec: 0, vatNoRec: 0, plusOthTax: 0, minusOthTax: 0, total: 0 },
        taxTotals: new Map(),
        residual: 0,
      };
      group.documents.push(document);
      groups.set(document.documentTypeId, group);
    });

    const totals = { net: 0, exempt: 0, vatRec: 0, vatNoRec: 0, plusOthTax: 0, minusOthTax: 0, total: 0 };
    const totalTaxes = new Map();
    let totalResidual = 0;
    [...groups.values()]
      .sort((a, b) => a.doctype - b.doctype)
      .forEach((group) => {
        group.documents.sort((a, b) => a.date.localeCompare(b.date) || a.folio - b.folio);
        const groupHeader = Array(rows[0].length).fill('');
        groupHeader[0] = `${group.doctype} - ${group.name}`;
        rows.push(groupHeader);
        group.documents.forEach((document) => {
          const entity = snap.entities.find((item) => item.id === document.entityId);
          const signedAmounts = amountKeys.map((key) => signedDocumentAmount(document, document[key]));
          amountKeys.forEach((key, index) => {
            group.totals[key] += signedAmounts[index];
            totals[key] += signedAmounts[index];
          });
          const docTaxes = taxByDocument.get(document.id) || new Map();
          const taxCells = [];
          if (showTaxDetail) {
            taxCodes.forEach((code) => {
              const amount = signedDocumentAmount(document, docTaxes.get(code) || 0);
              group.taxTotals.set(code, (group.taxTotals.get(code) || 0) + amount);
              totalTaxes.set(code, (totalTaxes.get(code) || 0) + amount);
              taxCells.push(amount);
            });
            if (hasResidual) {
              const residual = signedDocumentAmount(document, residualFor(document));
              group.residual += residual;
              totalResidual += residual;
              taxCells.push(residual);
            }
          } else {
            taxCells.push(signedDocumentAmount(document, document.plusOthTax));
          }
          rows.push([
            '',
            document.folio,
            utils.formatDate(document.date),
            entity ? entity.rut : '',
            entity ? entity.name : '',
            signedAmounts[0],
            signedAmounts[1],
            signedAmounts[2],
            signedAmounts[3],
            signedAmounts[4],
            ...taxCells,
            signedAmounts[5],
            signedAmounts[6],
          ]);
        });
        rows.push([
          'Subtotal', '', '', '', '',
          utils.round2(group.totals.net),
          utils.round2(group.totals.exempt),
          utils.round2(group.totals.vatRec),
          utils.round2(group.totals.vatNoRec),
          ...(showTaxDetail
            ? [
              ...taxCodes.map((code) => utils.round2(group.taxTotals.get(code) || 0)),
              ...(hasResidual ? [utils.round2(group.residual)] : []),
            ]
            : [utils.round2(group.totals.plusOthTax)]),
          utils.round2(group.totals.minusOthTax),
          utils.round2(group.totals.total),
        ]);
      });

    if (groups.size > 0) {
      rows.push([
        'Total general', '', '', '', '',
        utils.round2(totals.net),
        utils.round2(totals.exempt),
        utils.round2(totals.vatRec),
        utils.round2(totals.vatNoRec),
        ...(showTaxDetail
          ? [
            ...taxCodes.map((code) => utils.round2(totalTaxes.get(code) || 0)),
            ...(hasResidual ? [utils.round2(totalResidual)] : []),
          ]
          : [utils.round2(totals.plusOthTax)]),
        utils.round2(totals.minusOthTax),
        utils.round2(totals.total),
      ]);
    }
    return rows;
  }

  function ledgerRows(snap, params) {
    const owner = activeOwnerFrom(snap);
    const accountCode = String(param(params, ['accountCode', 'account_code', 'cuenta'], ''));
    const dateFrom = String(param(params, ['dateFrom', 'date_from'], ''));
    const dateTo = String(param(params, ['dateTo', 'date_to'], ''));
    const legacyYear = param(params, ['year'], null);
    const legacyMonth = param(params, ['month'], null);
    const rows = [['N° Asiento', 'Fecha', 'Glosa', 'Cuenta', 'Debe', 'Haber', 'Saldo']];
    if (!owner) return rows;
    const entries = [];
    snap.journalEntries.forEach((entry) => {
      const journal = snap.journals.find((item) => item.id === entry.journalId);
      if (!journal || journal.ownerId !== owner.id) return;
      if (accountCode && entry.accountCode !== accountCode) return;
      if (dateFrom && journal.date < dateFrom) return;
      if (dateTo && journal.date > dateTo) return;
      if (!dateFrom && !dateTo) {
        if (legacyYear !== null && Number(journal.date.slice(0, 4)) !== Number(legacyYear)) return;
        if (legacyMonth !== null && Number(journal.date.slice(5, 7)) !== Number(legacyMonth)) return;
      }
      entries.push({ entry, journal });
    });
    entries.sort((a, b) => (
      a.journal.date.localeCompare(b.journal.date)
      || a.journal.entryNumber - b.journal.entryNumber
      || a.journal.id - b.journal.id
      || a.entry.id - b.entry.id
    ));
    let saldo = 0;
    let totalDebit = 0;
    let totalCredit = 0;
    entries.forEach(({ entry, journal }) => {
      saldo += entry.debit - entry.credit;
      totalDebit += entry.debit;
      totalCredit += entry.credit;
      rows.push([
        journal.entryNumber,
        journal.date,
        journal.description || 'Sin descripción',
        entry.accountCode,
        entry.debit,
        entry.credit,
        saldo,
      ]);
    });
    if (entries.length > 0) {
      rows.push(Array(7).fill('---'));
      rows.push(['', '', 'TOTALES', '', totalDebit, totalCredit, saldo]);
    }
    return rows;
  }

  function taxBalanceRows(snap, params) {
    const owner = activeOwnerFrom(snap);
    const month = Number(param(params, ['month'], new Date().getMonth() + 1));
    const year = Number(param(params, ['year'], snap.settings.workingYear));
    const rawWithArt100 = param(params, ['withArt100', 'includeArt100'], true);
    const withArt100 = !(rawWithArt100 === false || rawWithArt100 === 0 || rawWithArt100 === 'false' || rawWithArt100 === '0');
    const dateFrom = `${year}-01-01`;
    const dateTo = utils.monthEnd(year, month) || `${year}-12-31`;
    const totals = {};
    if (owner) {
      snap.journalEntries.forEach((entry) => {
        const journal = snap.journals.find((item) => item.id === entry.journalId);
        if (!journal || journal.ownerId !== owner.id || journal.year !== year) return;
        const date = closingDate(journal, snap);
        if (date < dateFrom || date > dateTo) return;
        const row = totals[entry.accountCode] || {
          code: entry.accountCode,
          name: accountName(snap, owner.id, entry.accountCode),
          sumDebit: 0,
          sumCredit: 0,
        };
        row.sumDebit += entry.debit;
        row.sumCredit += entry.credit;
        totals[entry.accountCode] = row;
      });
    }
    const figures = {
      sumSd: 0, sumSc: 0, sumBd: 0, sumBc: 0,
      activo: 0, pasivo: 0, perdida: 0, ganancia: 0,
    };
    const dataRows = Object.keys(totals).sort().map((code) => {
      const row = totals[code];
      const account = snap.accounts.find((item) => item.ownerId === owner.id && item.code === code);
      const category = account ? account.category : (code.startsWith('1') ? 'activo' : (code.startsWith('2') ? 'pasivo' : (code.startsWith('3') ? 'patrimonio' : null)));
      const difference = row.sumDebit - row.sumCredit;
      const balanceDebit = difference > 0 ? difference : 0;
      const balanceCredit = difference < 0 ? Math.abs(difference) : 0;
      const values = { activo: 0, pasivo: 0, perdida: 0, ganancia: 0 };
      if (category === 'activo') values.activo = balanceDebit - balanceCredit;
      else if (category === 'pasivo' || category === 'patrimonio') values.pasivo = balanceCredit - balanceDebit;
      else if (category === 'ganancia') values.ganancia = balanceCredit - balanceDebit;
      else if (category === 'perdida') values.perdida = balanceDebit - balanceCredit;
      Object.keys(values).forEach((key) => {
        if (values[key] < 0) {
          const other = key === 'activo' ? 'pasivo' : (key === 'pasivo' ? 'activo' : (key === 'ganancia' ? 'perdida' : 'ganancia'));
          figures[other] += Math.abs(values[key]);
          values[key] = 0;
        }
        figures[key] += values[key];
      });
      figures.sumSd += row.sumDebit;
      figures.sumSc += row.sumCredit;
      figures.sumBd += balanceDebit;
      figures.sumBc += balanceCredit;
      return [
        code,
        row.name,
        utils.round2(row.sumDebit),
        utils.round2(row.sumCredit),
        utils.round2(balanceDebit),
        utils.round2(balanceCredit),
        utils.round2(values.activo),
        utils.round2(values.pasivo),
        utils.round2(values.perdida),
        utils.round2(values.ganancia),
      ];
    });
    const rows = [
      ['Empresa', owner ? owner.name : 'Sin Empresa'],
      ['RUT', owner ? owner.rut : 'N/A'],
      ['Periodo Comercial', `01/01/${year} al ${dateTo.slice(8, 10)}/${String(month).padStart(2, '0')}/${year}`],
      ['Código', 'Cuenta Contable', 'Sumas Débito', 'Sumas Crédito', 'Saldos Deudor', 'Saldos Acreedor', 'Inventario Activo', 'Inventario Pasivo', 'Resultados Pérdida', 'Resultados Ganancia'],
    ];
    dataRows.forEach((row) => rows.push(row));
    if (dataRows.length) {
      const diferenciaResultado = Math.abs(figures.ganancia - figures.perdida);
      const resultado = { activo: 0, pasivo: 0, perdida: 0, ganancia: 0 };
      if (figures.ganancia > figures.perdida) {
        resultado.perdida = diferenciaResultado;
        resultado.pasivo = diferenciaResultado;
      } else if (figures.perdida > figures.ganancia) {
        resultado.ganancia = diferenciaResultado;
        resultado.activo = diferenciaResultado;
      }
      rows.push(['Sumas', '', utils.round2(figures.sumSd), utils.round2(figures.sumSc), utils.round2(figures.sumBd), utils.round2(figures.sumBc), utils.round2(figures.activo), utils.round2(figures.pasivo), utils.round2(figures.perdida), utils.round2(figures.ganancia)]);
      rows.push([`Resultado del Ejercicio (${figures.ganancia > figures.perdida ? 'Utilidad' : 'Pérdida'})`, '', '', '', '', '', utils.round2(resultado.activo), utils.round2(resultado.pasivo), utils.round2(resultado.perdida), utils.round2(resultado.ganancia)]);
      rows.push(['Sumas Iguales', '', utils.round2(figures.sumSd), utils.round2(figures.sumSc), utils.round2(figures.sumBd), utils.round2(figures.sumBc), utils.round2(figures.activo + resultado.activo), utils.round2(figures.pasivo + resultado.pasivo), utils.round2(figures.perdida + resultado.perdida), utils.round2(figures.ganancia + resultado.ganancia)]);
    }
    if (withArt100) {
      rows.push(['Art. 100 del Código Tributario, los antecedentes fueron presentados ante mí como fidedignos.']);
    }
    return rows;
  }

  function niifClassificationLabel(id) {
    const labels = {
      efectivo_equivalentes: 'Efectivo y equivalentes',
      deudores_comerciales: 'Deudores comerciales y otras cuentas por cobrar',
      activos_financieros: 'Activos financieros',
      inventarios: 'Inventarios',
      impuestos_por_recuperar: 'Impuestos por recuperar',
      ppe: 'Propiedades, planta y equipo',
      propiedades_inversion: 'Propiedades de Inversión',
      activos_intangibles: 'Activos Intangibles',
      activos_biologicos: 'Activos biológicos',
      inversiones_asociadas: 'Inversiones en asociadas',
      acreedores_comerciales: 'Acreedores comerciales y otras cuentas por pagar',
      pasivos_financieros: 'Pasivos financieros',
      impuestos_corrientes: 'Pasivos y activos por impuestos corrientes',
      provisiones: 'Provisiones',
      capital: 'Capital',
      resultado_acumulado: 'Resultado Acumulado',
      resultado_ejercicio: 'Resultado del ejercicio',
      distribuciones: 'Distribuciones',
      reservas: 'Reservas',
      participaciones_no_controladoras: 'Participaciones no controladoras',
      otros_patrimonio: 'Otros patrimonio',
      patrimonio: 'Patrimonio',
    };
    return labels[id] || id;
  }

  const NON_CURRENT_ASSET_CLASSIFICATIONS = new Set([
    'ppe',
    'propiedades_inversion',
    'activos_intangibles',
    'activos_biologicos',
    'inversiones_asociadas',
  ]);
  const NON_CURRENT_LIABILITY_CLASSIFICATIONS = new Set(['provisiones']);

  function niifGroupFor(code, category, balanceNature, classificationId) {
    const nature = balanceNature || (category === 'activo' || category === 'pasivo' || category === 'patrimonio'
      ? category
      : (code.startsWith('1') ? 'activo' : (code.startsWith('2') ? 'pasivo' : 'patrimonio')));
    if (nature === 'patrimonio') return 'patrimonio';
    const prefix3 = String(code).slice(0, 3);
    if (nature === 'activo') {
      const nonCurrent = prefix3 === '102' || NON_CURRENT_ASSET_CLASSIFICATIONS.has(classificationId);
      return nonCurrent ? 'activo_no_corriente' : 'activo_corriente';
    }
    const nonCurrent = prefix3 === '202' || NON_CURRENT_LIABILITY_CLASSIFICATIONS.has(classificationId);
    return nonCurrent ? 'pasivo_no_corriente' : 'pasivo_corriente';
  }

  function niifIncomeStatementRows(snap, params) {
    const owner = activeOwnerFrom(snap);
    const month = Number(param(params, ['month'], new Date().getMonth() + 1));
    const year = Number(param(params, ['year'], snap.settings.workingYear));
    const kind = String(param(params, ['kind'], 'funcion')) === 'naturaleza' ? 'naturaleza' : 'funcion';
    const rawCompare = Number(param(params, ['compare'], 0));
    const minYear = owner ? (owner.startMonth <= month ? owner.startYear : owner.startYear + 1) : year;
    const maxCompare = Math.max(0, year - minYear);
    const compare = Number.isInteger(rawCompare) ? Math.min(Math.max(rawCompare, 0), maxCompare) : 0;
    const years = Array.from({ length: compare + 1 }, (_, index) => year - index);

    const compute = (reportYear) => {
      const dateFrom = `${reportYear}-01-01`;
      const dateTo = utils.monthEnd(reportYear, month) || `${reportYear}-12-31`;
      const totals = {};
      if (owner) {
        snap.journalEntries.forEach((entry) => {
          const journal = snap.journals.find((item) => item.id === entry.journalId);
          if (!journal || journal.ownerId !== owner.id || journal.year !== reportYear) return;
          const date = closingDate(journal, snap);
          if (date < dateFrom || date > dateTo) return;
          const row = totals[entry.accountCode] || {
            code: entry.accountCode,
            name: accountName(snap, owner.id, entry.accountCode),
            sumDebit: 0,
            sumCredit: 0,
          };
          row.sumDebit += entry.debit;
          row.sumCredit += entry.credit;
          totals[entry.accountCode] = row;
        });
      }

      const mapping = (kind === 'naturaleza'
        ? ((snap.settings && snap.settings.niifErrNaturalezaMapping) || {})
        : ((snap.settings && snap.settings.niifErrFuncionMapping) || {}));
      const buckets = {};
      const unclassified = [];

      Object.keys(totals).sort().forEach((code) => {
        const row = totals[code];
        const account = snap.accounts.find((item) => item.ownerId === owner.id && item.code === code);
        const category = account ? account.category : (code.startsWith('4') ? 'ganancia' : (code.startsWith('5') ? 'perdida' : null));
        if (category !== 'ganancia' && category !== 'perdida') return;
        const difference = row.sumDebit - row.sumCredit;
        const balanceDebit = difference > 0 ? difference : 0;
        const balanceCredit = difference < 0 ? Math.abs(difference) : 0;
        const values = { ganancia: 0, perdida: 0 };
        values.ganancia = balanceCredit - balanceDebit;
        values.perdida = balanceDebit - balanceCredit;
        if (values.ganancia < 0) { values.perdida += Math.abs(values.ganancia); values.ganancia = 0; }
        if (values.perdida < 0) { values.ganancia += Math.abs(values.perdida); values.perdida = 0; }
        const amount = values.ganancia > 0 ? values.ganancia : (values.perdida > 0 ? -values.perdida : 0);
        if (!amount) return;
        const classificationId = account ? mapping[String(account.id)] : null;
        if (!classificationId) {
          unclassified.push([code, row.name, utils.round2(amount)]);
          return;
        }
        buckets[classificationId] = utils.round2((buckets[classificationId] || 0) + amount);
      });

      const v = (id) => Number(buckets[id] || 0);
      const lines = [];
      if (kind === 'funcion') {
        const ingresos = v('ingresos_ordinarios');
        const costo = Math.abs(v('costo_ventas'));
        const gananciaBruta = utils.round2(ingresos - costo);
        const otrosIngresos = v('otros_ingresos_funcion');
        const admin = Math.abs(v('gastos_administracion'));
        const ventas = Math.abs(v('gastos_ventas'));
        const ingFin = v('ingresos_financieros');
        const costFin = Math.abs(v('costos_financieros'));
        const reajuste = v('resultado_reajuste');
        const antesImp = utils.round2(gananciaBruta + otrosIngresos - admin - ventas + ingFin - costFin + reajuste);
        const impuesto = Math.abs(v('impuesto_ganancias'));
        const delAno = utils.round2(antesImp - impuesto);
        lines.push(['Ingresos de actividades ordinarias', ingresos]);
        lines.push(['Costo de ventas', -costo]);
        lines.push(['Ganancia Bruta', gananciaBruta]);
        lines.push(['Otros ingresos, por función', otrosIngresos]);
        lines.push(['Gastos de Administración', -admin]);
        lines.push(['Gastos de Ventas', -ventas]);
        lines.push(['Ingresos financieros', ingFin]);
        lines.push(['Costos financieros', -costFin]);
        lines.push(['Resultado por unidades de reajuste', reajuste]);
        lines.push(['Ganancias antes de impuesto (pérdida)', antesImp]);
        lines.push(['Impuesto a las ganancias', -impuesto]);
        lines.push(['Ganancias (pérdidas) del año', delAno]);
      } else {
        const ingresos = v('ingresos_ordinarios');
        const otrosIngresos = v('otros_ingresos_naturaleza');
        const materias = Math.abs(v('materias_primas'));
        const depreciacion = Math.abs(v('depreciacion_amortizacion'));
        const beneficios = Math.abs(v('beneficios_empleados'));
        const otrosGastos = Math.abs(v('otros_gastos_naturaleza'));
        const otrasPerdidas = Math.abs(v('otras_perdidas'));
        const operacionales = utils.round2(ingresos + otrosIngresos - materias - depreciacion - beneficios - otrosGastos - otrasPerdidas);
        const costFin = Math.abs(v('costos_financieros'));
        const difCambio = v('diferencia_cambio');
        const antesImp = utils.round2(operacionales - costFin + difCambio);
        const impuesto = Math.abs(v('impuesto_ganancias'));
        const periodo = utils.round2(antesImp - impuesto);
        lines.push(['Ingresos de actividades ordinarias', ingresos]);
        lines.push(['Otros ingresos por naturaleza', otrosIngresos]);
        lines.push(['Materias primas y consumibles utilizados', -materias]);
        lines.push(['Gastos por depreciación y amortización', -depreciacion]);
        lines.push(['Gastos por beneficios a los empleados', -beneficios]);
        lines.push(['Otros gastos por naturaleza', -otrosGastos]);
        lines.push(['Otras pérdidas', -otrasPerdidas]);
        lines.push(['Ganancias (pérdidas) de actividades operacionales', operacionales]);
        lines.push(['Costos financieros', -costFin]);
        lines.push(['Ganancias de cambio en moneda extranjera', difCambio]);
        lines.push(['Ganancias (pérdidas) antes de impuesto', antesImp]);
        lines.push(['Gasto por impuesto a las ganancias', -impuesto]);
        lines.push(['Ganancia (pérdida) del periodo', periodo]);
        lines.push(['Ganancias (pérdidas) atribuible a los propietarios de la controladora', periodo]);
        lines.push(['Ganancia atribuible a participaciones no controladoras', 0]);
      }
      return { lines, unclassified, dateTo };
    };

    const reports = years.map((reportYear) => ({ year: reportYear, data: compute(reportYear) }));
    const rows = [
      [kind === 'naturaleza' ? 'Estado de resultados por naturaleza (NIIF Pyme)' : 'Estado de resultados por función (NIIF Pyme)'],
      ['Empresa', owner ? owner.name : 'Sin Empresa'],
      ['RUT', owner ? owner.rut : 'N/A'],
      [],
      ['Concepto', ...reports.map((report) => `01/${String(month).padStart(2, '0')}/${report.year} al ${report.data.dateTo.slice(8, 10)}/${String(month).padStart(2, '0')}/${report.year}`)],
    ];
    const lineLabels = reports[0].data.lines.map((item) => item[0]);
    lineLabels.forEach((label, index) => {
      rows.push([label, ...reports.map((report) => utils.round2((report.data.lines[index] || [label, 0])[1]))]);
    });
    const unclassified = reports.flatMap((report) => report.data.unclassified.map((item) => [`${report.year}`, `${item[0]} - ${item[1]}`, item[2]]));
    if (unclassified.length > 0) {
      rows.push([]);
      rows.push(['Año', 'Cuentas de resultado sin clasificar', 'Monto']);
      unclassified.forEach((item) => rows.push(item));
    }
    return rows;
  }

  function niifFinancialPositionRows(snap, params) {
    const owner = activeOwnerFrom(snap);
    const month = Number(param(params, ['month'], new Date().getMonth() + 1));
    const year = Number(param(params, ['year'], snap.settings.workingYear));
    const rawCompare = Number(param(params, ['compare'], 0));
    const minYear = owner ? (owner.startMonth <= month ? owner.startYear : owner.startYear + 1) : year;
    const maxCompare = Math.max(0, year - minYear);
    const compare = Number.isInteger(rawCompare) ? Math.min(Math.max(rawCompare, 0), maxCompare) : 0;
    const years = Array.from({ length: compare + 1 }, (_, index) => year - index);

    const compute = (reportYear) => {
      const dateFrom = `${reportYear}-01-01`;
      const dateTo = utils.monthEnd(reportYear, month) || `${reportYear}-12-31`;
      const totals = {};
      if (owner) {
        snap.journalEntries.forEach((entry) => {
          const journal = snap.journals.find((item) => item.id === entry.journalId);
          if (!journal || journal.ownerId !== owner.id || journal.year !== reportYear) return;
          const date = closingDate(journal, snap);
          if (date < dateFrom || date > dateTo) return;
          const row = totals[entry.accountCode] || {
            code: entry.accountCode,
            name: accountName(snap, owner.id, entry.accountCode),
            sumDebit: 0,
            sumCredit: 0,
          };
          row.sumDebit += entry.debit;
          row.sumCredit += entry.credit;
          totals[entry.accountCode] = row;
        });
      }

      const mapping = (snap.settings && snap.settings.niifEsfMapping) || {};
      const groups = {
        activo_corriente: new Map(),
        activo_no_corriente: new Map(),
        pasivo_corriente: new Map(),
        pasivo_no_corriente: new Map(),
        patrimonio: new Map(),
      };
      let totalGanancia = 0;
      let totalPerdida = 0;
      const unclassified = [];

      Object.keys(totals).sort().forEach((code) => {
        const row = totals[code];
        const account = snap.accounts.find((item) => item.ownerId === owner.id && item.code === code);
        const category = account ? account.category : (code.startsWith('2') ? 'pasivo' : (code.startsWith('3') ? 'patrimonio' : (code.startsWith('4') ? 'ganancia' : 'activo')));
        const difference = row.sumDebit - row.sumCredit;
        const balanceDebit = difference > 0 ? difference : 0;
        const balanceCredit = difference < 0 ? Math.abs(difference) : 0;
        const values = { activo: 0, pasivo: 0, perdida: 0, ganancia: 0 };
        if (category === 'activo') values.activo = balanceDebit - balanceCredit;
        else if (category === 'pasivo' || category === 'patrimonio') values.pasivo = balanceCredit - balanceDebit;
        else if (category === 'ganancia') values.ganancia = balanceCredit - balanceDebit;
        else values.perdida = balanceDebit - balanceCredit;
        Object.keys(values).forEach((key) => {
          if (values[key] < 0) {
            const other = key === 'activo' ? 'pasivo' : (key === 'pasivo' ? 'activo' : (key === 'ganancia' ? 'perdida' : 'ganancia'));
            values[other] = (values[other] || 0) + Math.abs(values[key]);
            values[key] = 0;
          }
        });
        totalGanancia += values.ganancia;
        totalPerdida += values.perdida;

        let bucket = null;
        let amount = 0;
        if (category === 'activo') {
          bucket = 'activo';
          amount = balanceDebit - balanceCredit;
        } else if (category === 'pasivo' || category === 'patrimonio') {
          bucket = category;
          amount = balanceCredit - balanceDebit;
        } else {
          return;
        }
        const roundedAmount = utils.round2(amount);
        if (!roundedAmount) return;

        const classificationId = account ? mapping[String(account.id)] : null;
        if (!classificationId) {
          unclassified.push([code, row.name, roundedAmount, bucket]);
          return;
        }
        const group = niifGroupFor(code, category, bucket, classificationId);
        const target = groups[group];
        const current = target.get(classificationId) || { label: niifClassificationLabel(classificationId), amount: 0 };
        current.amount += roundedAmount;
        target.set(classificationId, current);
      });

      return { groups, totalGanancia, totalPerdida, unclassified, dateTo };
    };

    const reports = years.map((reportYear) => ({ year: reportYear, data: compute(reportYear) }));
    const headers = ['Clasificación', ...reports.map((report) => `Al ${report.data.dateTo.slice(8, 10)}/${String(month).padStart(2, '0')}/${report.year}`)];
    const rows = [
      ['Estado de situación financiera (NIIF Pyme)'],
      ['Empresa', owner ? owner.name : 'Sin Empresa'],
      ['RUT', owner ? owner.rut : 'N/A'],
      [],
      headers,
    ];

    const sectionRows = (title, groupKey) => {
      const labels = new Map();
      reports.forEach((report) => {
        report.data.groups[groupKey].forEach((item, id) => labels.set(id, item.label));
      });
      rows.push([title, ...reports.map(() => '')]);
      const ids = Array.from(labels.keys()).sort((a, b) => String(labels.get(a)).localeCompare(String(labels.get(b))));
      if (ids.length === 0) rows.push(['', ...reports.map(() => '')]);
      ids.forEach((id) => {
        rows.push([`  ${labels.get(id)}`, ...reports.map((report) => utils.round2((report.data.groups[groupKey].get(id) || { amount: 0 }).amount))]);
      });
      const totals = reports.map((report) => {
        let subtotal = 0;
        report.data.groups[groupKey].forEach((item) => { subtotal += item.amount; });
        return utils.round2(subtotal);
      });
      rows.push([`Total ${title.toLowerCase()}`, ...totals]);
      rows.push([]);
      return totals;
    };

    const totalActivoCorriente = sectionRows('Activos corrientes', 'activo_corriente');
    const totalActivoNoCorriente = sectionRows('Activos no corrientes', 'activo_no_corriente');
    rows.push(['TOTAL ACTIVOS', ...reports.map((_, index) => utils.round2(totalActivoCorriente[index] + totalActivoNoCorriente[index]))]);
    rows.push([]);

    const totalPasivoCorriente = sectionRows('Pasivos corrientes', 'pasivo_corriente');
    const totalPasivoNoCorriente = sectionRows('Pasivos no corrientes', 'pasivo_no_corriente');
    const totalPasivos = reports.map((_, index) => utils.round2(totalPasivoCorriente[index] + totalPasivoNoCorriente[index]));
    rows.push(['TOTAL PASIVOS', ...totalPasivos]);
    rows.push([]);

    const patrimonyLabels = new Map();
    reports.forEach((report) => {
      report.data.groups.patrimonio.forEach((item, id) => patrimonyLabels.set(id, item.label));
    });
    rows.push(['Patrimonio', ...reports.map(() => '')]);
    const patrimonyIds = Array.from(patrimonyLabels.keys()).sort((a, b) => String(patrimonyLabels.get(a)).localeCompare(String(patrimonyLabels.get(b))));
    if (patrimonyIds.length === 0) rows.push(['', ...reports.map(() => '')]);
    patrimonyIds.forEach((id) => {
      rows.push([`  ${patrimonyLabels.get(id)}`, ...reports.map((report) => utils.round2((report.data.groups.patrimonio.get(id) || { amount: 0 }).amount))]);
    });
    const basePatrimonios = reports.map((report) => {
      let subtotal = 0;
      report.data.groups.patrimonio.forEach((item) => { subtotal += item.amount; });
      return utils.round2(subtotal);
    });
    const resultados = reports.map((report) => utils.round2(report.data.totalGanancia - report.data.totalPerdida));
    rows.push(['  Resultado del ejercicio', ...resultados]);
    const totalPatrimonios = reports.map((_, index) => utils.round2(basePatrimonios[index] + resultados[index]));
    rows.push(['Total patrimonio', ...totalPatrimonios]);
    rows.push([]);
    rows.push(['TOTAL PASIVOS Y PATRIMONIO', ...reports.map((_, index) => utils.round2(totalPasivos[index] + totalPatrimonios[index]))]);

    const unclassified = reports.flatMap((report) => report.data.unclassified.map((item) => [`${report.year}`, `${item[0]} - ${item[1]} (${item[3]})`, item[2]]));
    if (unclassified.length > 0) {
      rows.push([]);
      rows.push(['Año', 'Cuentas sin clasificar', 'Monto']);
      unclassified.forEach((item) => rows.push(item));
    }
    return rows;
  }

  function financialRatiosRows(snap, params) {
    const owner = activeOwnerFrom(snap);
    const month = Number(param(params, ['month'], new Date().getMonth() + 1));
    const year = Number(param(params, ['year'], snap.settings.workingYear));
    const rawCompare = Number(param(params, ['compare'], 0));
    const minYear = owner ? (owner.startMonth <= month ? owner.startYear : owner.startYear + 1) : year;
    const maxCompare = Math.min(1, Math.max(0, year - minYear));
    const compare = Number.isInteger(rawCompare) ? Math.min(Math.max(rawCompare, 0), maxCompare) : 0;
    const years = Array.from({ length: compare + 1 }, (_, index) => year - index);

    const defs = [
      ['Liquidez', 'Razón corriente', 'veces', 'Activos corrientes ÷ Pasivos corrientes', ['activo_corriente', 'pasivo_corriente']],
      ['Liquidez', 'Prueba ácida', 'veces', '(Activos corrientes − Inventarios) ÷ Pasivos corrientes', ['activo_corriente', 'inventarios', 'pasivo_corriente']],
      ['Liquidez', 'Razón de efectivo', 'veces', 'Efectivo y equivalentes ÷ Pasivos corrientes', ['efectivo_equivalentes', 'pasivo_corriente']],
      ['Liquidez', 'Capital de trabajo neto', 'dinero', 'Activos corrientes − Pasivos corrientes', ['activo_corriente', 'pasivo_corriente']],
      ['Endeudamiento y solvencia', 'Endeudamiento total', 'porcentaje', 'Pasivo total ÷ Activo total', ['pasivo_total', 'activo_total']],
      ['Endeudamiento y solvencia', 'Deuda a patrimonio', 'veces', 'Pasivo total ÷ Patrimonio total', ['pasivo_total', 'patrimonio_total']],
      ['Endeudamiento y solvencia', 'Concentración en el pasivo corriente', 'porcentaje', 'Pasivos corrientes ÷ Pasivo total', ['pasivo_corriente', 'pasivo_total']],
      ['Actividad y gestión', 'Rotación de cuentas por cobrar', 'veces', 'Ingresos de actividades ordinarias ÷ Deudores comerciales', ['ingresos_ordinarios', 'deudores_comerciales']],
      ['Actividad y gestión', 'Días de cobro', 'dias', 'Días del periodo × Deudores comerciales ÷ Ingresos de actividades ordinarias', ['dias_periodo', 'deudores_comerciales', 'ingresos_ordinarios']],
      ['Actividad y gestión', 'Rotación de inventarios', 'veces', 'Costo de ventas ÷ Inventarios', ['costo_ventas', 'inventarios']],
      ['Actividad y gestión', 'Días de inventario', 'dias', 'Días del periodo × Inventarios ÷ Costo de ventas', ['dias_periodo', 'inventarios', 'costo_ventas']],
      ['Actividad y gestión', 'Rotación de cuentas por pagar', 'veces', 'Costo de ventas ÷ Acreedores comerciales', ['costo_ventas', 'acreedores_comerciales']],
      ['Actividad y gestión', 'Días de pago', 'dias', 'Días del periodo × Acreedores comerciales ÷ Costo de ventas', ['dias_periodo', 'acreedores_comerciales', 'costo_ventas']],
      ['Actividad y gestión', 'Rotación de activos totales', 'veces', 'Ingresos de actividades ordinarias ÷ Activo total', ['ingresos_ordinarios', 'activo_total']],
      ['Rentabilidad', 'Margen bruto', 'porcentaje', 'Ganancia bruta ÷ Ingresos de actividades ordinarias', ['ganancia_bruta', 'ingresos_ordinarios']],
      ['Rentabilidad', 'Margen antes de impuestos', 'porcentaje', 'Ganancias antes de impuesto ÷ Ingresos de actividades ordinarias', ['ganancias_antes_impuesto', 'ingresos_ordinarios']],
      ['Rentabilidad', 'Margen neto', 'porcentaje', 'Resultado del ejercicio ÷ Ingresos de actividades ordinarias', ['resultado_ejercicio', 'ingresos_ordinarios']],
      ['Rentabilidad', 'ROA (rentabilidad del activo)', 'porcentaje', 'Resultado del ejercicio ÷ Activo total', ['resultado_ejercicio', 'activo_total']],
      ['Rentabilidad', 'ROE (rentabilidad del patrimonio)', 'porcentaje', 'Resultado del ejercicio ÷ Patrimonio total', ['resultado_ejercicio', 'patrimonio_total']],
      ['Cobertura', 'Cobertura de intereses', 'veces', '(Ganancias antes de impuesto + Costos financieros − Ingresos financieros) ÷ Costos financieros', ['ganancias_antes_impuesto', 'costos_financieros', 'ingresos_financieros']],
    ];

    const reemplazoPlantillas = {
      'Razón corriente': '{activo_corriente} ÷ {pasivo_corriente}',
      'Prueba ácida': '({activo_corriente} − {inventarios}) ÷ {pasivo_corriente}',
      'Razón de efectivo': '{efectivo_equivalentes} ÷ {pasivo_corriente}',
      'Capital de trabajo neto': '{activo_corriente} − {pasivo_corriente}',
      'Endeudamiento total': '{pasivo_total} ÷ {activo_total}',
      'Deuda a patrimonio': '{pasivo_total} ÷ {patrimonio_total}',
      'Concentración en el pasivo corriente': '{pasivo_corriente} ÷ {pasivo_total}',
      'Rotación de cuentas por cobrar': '{ingresos_ordinarios} ÷ {deudores_comerciales}',
      'Días de cobro': '{dias_periodo} × {deudores_comerciales} ÷ {ingresos_ordinarios}',
      'Rotación de inventarios': '{costo_ventas} ÷ {inventarios}',
      'Días de inventario': '{dias_periodo} × {inventarios} ÷ {costo_ventas}',
      'Rotación de cuentas por pagar': '{costo_ventas} ÷ {acreedores_comerciales}',
      'Días de pago': '{dias_periodo} × {acreedores_comerciales} ÷ {costo_ventas}',
      'Rotación de activos totales': '{ingresos_ordinarios} ÷ {activo_total}',
      'Margen bruto': '{ganancia_bruta} ÷ {ingresos_ordinarios}',
      'Margen antes de impuestos': '{ganancias_antes_impuesto} ÷ {ingresos_ordinarios}',
      'Margen neto': '{resultado_ejercicio} ÷ {ingresos_ordinarios}',
      'ROA (rentabilidad del activo)': '{resultado_ejercicio} ÷ {activo_total}',
      'ROE (rentabilidad del patrimonio)': '{resultado_ejercicio} ÷ {patrimonio_total}',
      'Cobertura de intereses': '({ganancias_antes_impuesto} + {costos_financieros} − {ingresos_financieros}) ÷ {costos_financieros}',
    };

    const formatearMonto = (amount) => {
      const value = Number(amount) || 0;
      const texto = Math.abs(value).toLocaleString('es-CL', { maximumFractionDigits: 0 });
      return value < 0 ? `-$${texto}` : `$${texto}`;
    };
    const formatearReemplazo = (plantilla, report) =>
      plantilla.replace(/\{(\w+)\}/g, (_match, inputId) => {
        const amount = report.inputs[inputId] ? report.inputs[inputId].amount : 0;
        return inputId === 'dias_periodo'
          ? Number(amount).toLocaleString('es-CL', { maximumFractionDigits: 0 })
          : formatearMonto(amount);
      });

    const compute = (reportYear) => {
      const dateFrom = `${reportYear}-01-01`;
      const dateTo = utils.monthEnd(reportYear, month) || `${reportYear}-12-31`;
      const fechaCierre = `${dateTo.slice(8, 10)}/${dateTo.slice(5, 7)}/${reportYear}`;
      const diasPeriodo = Math.round((Date.UTC(reportYear, month - 1, Number(dateTo.slice(8, 10))) - Date.UTC(reportYear, 0, 1)) / 86400000) + 1;
      const totals = {};
      if (owner) {
        snap.journalEntries.forEach((entry) => {
          const journal = snap.journals.find((item) => item.id === entry.journalId);
          if (!journal || journal.ownerId !== owner.id || journal.year !== reportYear) return;
          const date = closingDate(journal, snap);
          if (date < dateFrom || date > dateTo) return;
          const row = totals[entry.accountCode] || {
            code: entry.accountCode,
            name: accountName(snap, owner.id, entry.accountCode),
            sumDebit: 0,
            sumCredit: 0,
          };
          row.sumDebit += entry.debit;
          row.sumCredit += entry.credit;
          totals[entry.accountCode] = row;
        });
      }

      const groups = {
        activo_corriente: new Map(),
        activo_no_corriente: new Map(),
        pasivo_corriente: new Map(),
        pasivo_no_corriente: new Map(),
        patrimonio: new Map(),
      };
      const esfMapping = (snap.settings && snap.settings.niifEsfMapping) || {};
      const errMapping = (snap.settings && snap.settings.niifErrFuncionMapping) || {};
      const buckets = {};
      const unclassifiedEsf = [];
      const unclassifiedErr = [];
      let totalGanancia = 0;
      let totalPerdida = 0;

      Object.keys(totals).sort().forEach((code) => {
        const row = totals[code];
        const account = owner ? snap.accounts.find((item) => item.ownerId === owner.id && item.code === code) : undefined;
        const difference = row.sumDebit - row.sumCredit;
        const balanceDebit = difference > 0 ? difference : 0;
        const balanceCredit = difference < 0 ? Math.abs(difference) : 0;

        const esfCategory = account ? account.category : (code.startsWith('2') ? 'pasivo' : (code.startsWith('3') ? 'patrimonio' : (code.startsWith('4') ? 'ganancia' : 'activo')));
        const esfValues = { activo: 0, pasivo: 0, perdida: 0, ganancia: 0 };
        if (esfCategory === 'activo') esfValues.activo = balanceDebit - balanceCredit;
        else if (esfCategory === 'pasivo' || esfCategory === 'patrimonio') esfValues.pasivo = balanceCredit - balanceDebit;
        else if (esfCategory === 'ganancia') esfValues.ganancia = balanceCredit - balanceDebit;
        else esfValues.perdida = balanceDebit - balanceCredit;
        Object.keys(esfValues).forEach((key) => {
          if (esfValues[key] < 0) {
            const other = key === 'activo' ? 'pasivo' : (key === 'pasivo' ? 'activo' : (key === 'ganancia' ? 'perdida' : 'ganancia'));
            esfValues[other] = (esfValues[other] || 0) + Math.abs(esfValues[key]);
            esfValues[key] = 0;
          }
        });
        totalGanancia += esfValues.ganancia;
        totalPerdida += esfValues.perdida;
        let esfBucket = null;
        let esfAmount = 0;
        if (esfCategory === 'activo') {
          esfBucket = 'activo';
          esfAmount = balanceDebit - balanceCredit;
        } else if (esfCategory === 'pasivo' || esfCategory === 'patrimonio') {
          esfBucket = esfCategory;
          esfAmount = balanceCredit - balanceDebit;
        }
        if (esfBucket && esfAmount) {
          const classificationId = account ? esfMapping[String(account.id)] : null;
          if (!classificationId) {
            unclassifiedEsf.push([code, row.name, utils.round2(esfAmount), esfBucket]);
          } else {
            const group = niifGroupFor(code, esfCategory, esfBucket, classificationId);
            const target = groups[group];
            const current = target.get(classificationId) || { label: niifClassificationLabel(classificationId), amount: 0 };
            current.amount += esfAmount;
            target.set(classificationId, current);
          }
        }

        const errCategory = account ? account.category : (code.startsWith('4') ? 'ganancia' : (code.startsWith('5') ? 'perdida' : null));
        if (errCategory !== 'ganancia' && errCategory !== 'perdida') return;
        const errValues = { ganancia: 0, perdida: 0 };
        errValues.ganancia = balanceCredit - balanceDebit;
        errValues.perdida = balanceDebit - balanceCredit;
        if (errValues.ganancia < 0) { errValues.perdida += Math.abs(errValues.ganancia); errValues.ganancia = 0; }
        if (errValues.perdida < 0) { errValues.ganancia += Math.abs(errValues.perdida); errValues.perdida = 0; }
        const errAmount = errValues.ganancia > 0 ? errValues.ganancia : (errValues.perdida > 0 ? -errValues.perdida : 0);
        if (!errAmount) return;
        const lineId = account ? errMapping[String(account.id)] : null;
        if (!lineId) {
          unclassifiedErr.push([code, row.name, utils.round2(errAmount)]);
          return;
        }
        buckets[lineId] = utils.round2((buckets[lineId] || 0) + errAmount);
      });

      const groupTotal = (keyName) => {
        let sum = 0;
        groups[keyName].forEach((item) => { sum += item.amount; });
        return utils.round2(sum);
      };
      const classificationAmount = (classificationId) => {
        let sum = 0;
        Object.values(groups).forEach((group) => {
          const item = group.get(classificationId);
          if (item) sum += item.amount;
        });
        return utils.round2(sum);
      };

      const activoCorriente = groupTotal('activo_corriente');
      const activoNoCorriente = groupTotal('activo_no_corriente');
      const pasivoCorriente = groupTotal('pasivo_corriente');
      const pasivoNoCorriente = groupTotal('pasivo_no_corriente');
      const activoTotal = utils.round2(activoCorriente + activoNoCorriente);
      const pasivoTotal = utils.round2(pasivoCorriente + pasivoNoCorriente);
      const resultadoEjercicio = utils.round2(totalGanancia - totalPerdida);
      const patrimonioTotal = utils.round2(groupTotal('patrimonio') + resultadoEjercicio);

      const v = (id) => Number(buckets[id] || 0);
      const ingresos = v('ingresos_ordinarios');
      const costoVentas = Math.abs(v('costo_ventas'));
      const gananciaBruta = utils.round2(ingresos - costoVentas);
      const antesImp = utils.round2(
        gananciaBruta + v('otros_ingresos_funcion') - Math.abs(v('gastos_administracion'))
        - Math.abs(v('gastos_ventas')) + v('ingresos_financieros') - Math.abs(v('costos_financieros'))
        + v('resultado_reajuste'),
      );
      const costosFinancieros = Math.abs(v('costos_financieros'));

      const esfSource = (concepto) => `Estado de situación financiera NIIF Pyme, ${concepto}, al ${fechaCierre}`;
      const errSource = (concepto) => `Estado de resultados por función NIIF Pyme, ${concepto}, del 01/01/${reportYear} al ${fechaCierre}`;
      const makeInput = (id, label, amount, source) => ({ id, label, amount: utils.round2(amount), source });
      const inputs = {
        activo_corriente: makeInput('activo_corriente', 'Activos corrientes', activoCorriente, esfSource('sección Activos corrientes')),
        pasivo_corriente: makeInput('pasivo_corriente', 'Pasivos corrientes', pasivoCorriente, esfSource('sección Pasivos corrientes')),
        activo_total: makeInput('activo_total', 'Activo total', activoTotal, esfSource('total de activos')),
        pasivo_total: makeInput('pasivo_total', 'Pasivo total', pasivoTotal, esfSource('total de pasivos')),
        patrimonio_total: makeInput('patrimonio_total', 'Patrimonio total', patrimonioTotal, esfSource('total patrimonio')),
        resultado_ejercicio: makeInput('resultado_ejercicio', 'Resultado del ejercicio', resultadoEjercicio, esfSource('resultado del ejercicio')),
        efectivo_equivalentes: makeInput('efectivo_equivalentes', 'Efectivo y equivalentes', classificationAmount('efectivo_equivalentes'), esfSource('clasificación Efectivo y equivalentes')),
        inventarios: makeInput('inventarios', 'Inventarios', classificationAmount('inventarios'), esfSource('clasificación Inventarios')),
        deudores_comerciales: makeInput('deudores_comerciales', 'Deudores comerciales y otras cuentas por cobrar', classificationAmount('deudores_comerciales'), esfSource('clasificación Deudores comerciales y otras cuentas por cobrar')),
        acreedores_comerciales: makeInput('acreedores_comerciales', 'Acreedores comerciales y otras cuentas por pagar', classificationAmount('acreedores_comerciales'), esfSource('clasificación Acreedores comerciales y otras cuentas por pagar')),
        ingresos_ordinarios: makeInput('ingresos_ordinarios', 'Ingresos de actividades ordinarias', ingresos, errSource('Ingresos de actividades ordinarias')),
        costo_ventas: makeInput('costo_ventas', 'Costo de ventas', costoVentas, errSource('Costo de ventas')),
        ganancia_bruta: makeInput('ganancia_bruta', 'Ganancia Bruta', gananciaBruta, errSource('Ganancia Bruta')),
        ganancias_antes_impuesto: makeInput('ganancias_antes_impuesto', 'Ganancias antes de impuesto (pérdida)', antesImp, errSource('Ganancias antes de impuesto (pérdida)')),
        costos_financieros: makeInput('costos_financieros', 'Costos financieros', costosFinancieros, errSource('Costos financieros')),
        ingresos_financieros: makeInput('ingresos_financieros', 'Ingresos financieros', v('ingresos_financieros'), errSource('Ingresos financieros')),
        dias_periodo: makeInput('dias_periodo', 'Días del periodo', diasPeriodo, `Periodo acumulado del 01/01/${reportYear} al ${fechaCierre}`),
      };

      const divide = (numerator, denominator) => (denominator === 0 ? null : Number((numerator / denominator).toFixed(4)));
      const values = {
        'Razón corriente': divide(inputs.activo_corriente.amount, inputs.pasivo_corriente.amount),
        'Prueba ácida': divide(inputs.activo_corriente.amount - inputs.inventarios.amount, inputs.pasivo_corriente.amount),
        'Razón de efectivo': divide(inputs.efectivo_equivalentes.amount, inputs.pasivo_corriente.amount),
        'Capital de trabajo neto': utils.round2(inputs.activo_corriente.amount - inputs.pasivo_corriente.amount),
        'Endeudamiento total': divide(inputs.pasivo_total.amount, inputs.activo_total.amount),
        'Deuda a patrimonio': divide(inputs.pasivo_total.amount, inputs.patrimonio_total.amount),
        'Concentración en el pasivo corriente': divide(inputs.pasivo_corriente.amount, inputs.pasivo_total.amount),
        'Rotación de cuentas por cobrar': divide(inputs.ingresos_ordinarios.amount, inputs.deudores_comerciales.amount),
        'Días de cobro': divide(diasPeriodo * inputs.deudores_comerciales.amount, inputs.ingresos_ordinarios.amount),
        'Rotación de inventarios': divide(inputs.costo_ventas.amount, inputs.inventarios.amount),
        'Días de inventario': divide(diasPeriodo * inputs.inventarios.amount, inputs.costo_ventas.amount),
        'Rotación de cuentas por pagar': divide(inputs.costo_ventas.amount, inputs.acreedores_comerciales.amount),
        'Días de pago': divide(diasPeriodo * inputs.acreedores_comerciales.amount, inputs.costo_ventas.amount),
        'Rotación de activos totales': divide(inputs.ingresos_ordinarios.amount, inputs.activo_total.amount),
        'Margen bruto': divide(inputs.ganancia_bruta.amount, inputs.ingresos_ordinarios.amount),
        'Margen antes de impuestos': divide(inputs.ganancias_antes_impuesto.amount, inputs.ingresos_ordinarios.amount),
        'Margen neto': divide(inputs.resultado_ejercicio.amount, inputs.ingresos_ordinarios.amount),
        'ROA (rentabilidad del activo)': divide(inputs.resultado_ejercicio.amount, inputs.activo_total.amount),
        'ROE (rentabilidad del patrimonio)': divide(inputs.resultado_ejercicio.amount, inputs.patrimonio_total.amount),
        'Cobertura de intereses': divide(
          inputs.ganancias_antes_impuesto.amount + inputs.costos_financieros.amount - inputs.ingresos_financieros.amount,
          inputs.costos_financieros.amount,
        ),
      };

      return { year: reportYear, fechaCierre, inputs, values, unclassifiedEsf, unclassifiedErr };
    };

    const reports = years.map((reportYear) => compute(reportYear));
    const yearHeaders = reports.map((report) => `${report.year} · ESF al ${report.fechaCierre} · ERR 01/01/${report.year} al ${report.fechaCierre}`);
    const sourceFor = (inputIds) => reports
      .map((report) => `${report.year}: ${inputIds.map((id) => report.inputs[id].source).join(' | ')}`)
      .join(' || ');
    const rows = [
      ['Ratios financieros (Especiales financieros)'],
      ['Empresa', owner ? owner.name : 'Sin Empresa'],
      ['RUT', owner ? owner.rut : 'N/A'],
      [],
      ['Grupo', 'Ratio', 'Formato', 'Fórmula', `Reemplazo ${year}`, ...yearHeaders, 'Fuente'],
    ];
    defs.forEach((def) => {
      const [group, label, format, formula, inputIds] = def;
      rows.push([
        group,
        label,
        format,
        formula,
        formatearReemplazo(reemplazoPlantillas[label], reports[0]),
        ...reports.map((report) => {
          const value = report.values[label];
          return value === null || value === undefined ? '' : utils.round2(value);
        }),
        sourceFor(inputIds),
      ]);
    });
    rows.push([]);
    rows.push(['Detalle de cálculo']);
    rows.push(['Ratio', 'Concepto', 'Fuente', ...yearHeaders]);
    defs.forEach((def) => {
      const [group, label, format, formula, inputIds] = def;
      void group;
      void format;
      void formula;
      inputIds.forEach((inputId) => {
        rows.push([
          label,
          reports[0].inputs[inputId].label,
          reports.map((report) => `${report.year}: ${report.inputs[inputId].source}`).join(' || '),
          ...reports.map((report) => utils.round2(report.inputs[inputId].amount)),
        ]);
      });
    });
    rows.push([]);
    rows.push(['Notas metodológicas']);
    rows.push(['Saldos de balance al cierre del mes seleccionado de cada año; sin promedios.']);
    rows.push(['Flujos del estado de resultados acumulados del 01/01 al cierre del mes seleccionado de cada año.']);
    rows.push(['Días de cobro, inventario y pago calculados con los días transcurridos del periodo acumulado.']);
    rows.push(['Rotación de cuentas por pagar usa el costo de ventas como aproximación.']);
    rows.push(['Cobertura de intereses aproxima el EBIT como ganancias antes de impuesto más costos financieros menos ingresos financieros.']);
    const unclassifiedEsf = reports.flatMap((report) => report.unclassifiedEsf.map((item) => [`${report.year}`, `${item[0]} - ${item[1]} (${item[3]})`, item[2]]));
    if (unclassifiedEsf.length > 0) {
      rows.push([]);
      rows.push(['Año', 'Cuentas sin clasificar (ESF)', 'Monto']);
      unclassifiedEsf.forEach((item) => rows.push(item));
    }
    const unclassifiedErr = reports.flatMap((report) => report.unclassifiedErr.map((item) => [`${report.year}`, `${item[0]} - ${item[1]}`, item[2]]));
    if (unclassifiedErr.length > 0) {
      rows.push([]);
      rows.push(['Año', 'Cuentas de resultado sin clasificar (ERR)', 'Monto']);
      unclassifiedErr.forEach((item) => rows.push(item));
    }
    return rows;
  }

  function cashBookRows(snap, params) {
    const owner = activeOwnerFrom(snap);
    const year = Number(param(params, ['year'], snap.settings.workingYear));
    const month = Number(param(params, ['month'], new Date().getMonth() + 1));
    const rows = [[
      'N° Correlativo', 'Tipo Operación', 'N° Documento', 'Tipo Documento',
      'RUT Emisor', 'Fecha Operación', 'Glosa Operación', 'Monto Total Flujo',
      'Monto Base Imponible',
    ]];
    const totals = { inflow: 0, outflow: 0, taxableInflow: 0, taxableOutflow: 0 };
    const control = [];
    let closingRepositionAC = 0;
    let hasClosingAC = false;
    let closingItems = [];
    let closingBase40 = 0;
    let closingTax40 = 0;
    let closingRule = cashBookDefaultClosingRule();
    if (owner) {
      const cashCodes = new Set(Array.isArray(snap.settings.cashAccountCodes) ? snap.settings.cashAccountCodes : []);
      const documents = new Map();
      snap.documents.forEach((document) => {
        if (document.ownerId === owner.id) documents.set(document.id, document);
      });
      const ruleVersions = Array.isArray(snap.settings.cashBookRules) ? snap.settings.cashBookRules : [];
      closingRule = resolveCashBookClosingRule(ruleVersions, `${year}-12`);
      const controlIds = [];
      const paidSoFar = new Map();
      snap.journals
        .filter((item) => item.ownerId === owner.id && item.refDocPayed !== null && item.date < `${year}-${String(month).padStart(2, '0')}-01`)
        .sort((left, right) => left.date.localeCompare(right.date) || left.id - right.id)
        .forEach((item) => {
          const doc = documents.get(item.refDocPayed);
          const paidAmountJournal = item.totalDebit !== 0 ? item.totalDebit : item.totalCredit;
          const current = paidSoFar.get(item.refDocPayed) || 0;
          paidSoFar.set(item.refDocPayed, doc ? Math.min(doc.total, current + paidAmountJournal) : current + paidAmountJournal);
        });
      let correlative = 0;
      let undetermined = 0;
      snap.journals
        .filter((journal) => journal.ownerId === owner.id)
        .filter((journal) => Number(journal.date.slice(0, 4)) === year && Number(journal.date.slice(5, 7)) === month)
        .filter((journal) => {
          if (cashCodes.size === 0) return false;
          return snap.journalEntries.some(
            (entry) => entry.journalId === journal.id && cashCodes.has(entry.accountCode),
          );
        })
        .sort((left, right) => left.date.localeCompare(right.date) || left.id - right.id)
        .forEach((journal) => {
          const document = journal.refDocPayed === null ? undefined : documents.get(journal.refDocPayed);
          if (!document && journal.vcDocumentId) return;
          if (document) {
            const entity = snap.entities.find((item) => item.id === document.entityId);
            const type = snap.documentTypes.find((item) => item.doctype === document.documentTypeId);
            const rule = resolveCashBookRule(
              ruleVersions,
              journal.date.slice(0, 7),
              document.documentTypeId,
              document.typeVc,
            );
            const amount = journal.totalDebit !== 0 ? journal.totalDebit : journal.totalCredit;
            const baseTotal = document.net + document.exempt
              + (rule.baseMode === 'prorrateada' ? expenseOtherTaxesAmount(snap, document) : 0);
            const prorated = (prior, next) => (
              document.total > 0
                ? Math.round((baseTotal * next) / document.total) - Math.round((baseTotal * prior) / document.total)
                : 0
            );
            const priorPaid = (paidSoFar.get(document.id) || 0);
            const newPaid = priorPaid + amount;
            const taxableUnsigned = rule.baseMode === 'prorrateada'
              ? prorated(priorPaid, newPaid)
              : (rule.baseMode === 'pagado' ? amount : 0);
            if (newPaid >= document.total) {
              paidSoFar.set(document.id, document.total);
            } else {
              paidSoFar.set(document.id, newPaid);
            }
            if (!rule.incluir) return;
            const sign = rule.sentido === 'ingreso' ? 1 : -1;
            const flow = sign * amount;
            const taxable = sign * taxableUnsigned;
            if (rule.sentido === 'ingreso') {
              totals.inflow += flow;
              totals.taxableInflow += taxable;
            } else {
              totals.outflow += flow;
              totals.taxableOutflow += taxable;
            }
            if (!controlIds.includes(document.id)) controlIds.push(document.id);
            correlative += 1;
            rows.push([
              correlative,
              rule.tipoOperacion,
              document.folio,
              type ? type.name : systemRepo.documentTypeName(document.documentTypeId),
              entity ? entity.rut : '',
              utils.formatDate(journal.date),
              rule.glosa,
              utils.round2(flow),
              utils.round2(taxable),
            ]);
            return;
          }
          const manualRule = resolveCashBookManualRule(ruleVersions, journal.date.slice(0, 7));
          if (!manualRule.incluir) return;
          const glosa = String(journal.description || '').trim() || manualRule.glosaFallback;
          snap.journalEntries
            .filter((entry) => entry.journalId === journal.id && cashCodes.has(entry.accountCode))
            .sort((left, right) => left.id - right.id)
            .forEach((entry) => {
              const taxable = entry.taxBaseOverride === null ? 0 : utils.round2(entry.taxBaseOverride);
              if (manualRule.exigirBase && entry.taxBaseOverride === null && (entry.debit !== 0 || entry.credit !== 0)) undetermined += 1;
              if (entry.debit !== 0) {
                const flow = utils.round2(entry.debit);
                totals.inflow += flow;
                totals.taxableInflow += taxable;
                correlative += 1;
                rows.push([
                  correlative,
                  1,
                  '.',
                  'Asiento manual',
                  '.',
                  utils.formatDate(journal.date),
                  glosa,
                  flow,
                  taxable,
                ]);
              }
              if (entry.credit !== 0) {
                const flow = utils.round2(-entry.credit);
                totals.outflow += flow;
                totals.taxableOutflow += taxable;
                correlative += 1;
                rows.push([
                  correlative,
                  2,
                  '.',
                  'Asiento manual',
                  '.',
                  utils.formatDate(journal.date),
                  glosa,
                  flow,
                  taxable,
                ]);
              }
            });
        });
      if (month === 12) {
        closingItems = (snap.closingAdjustments || [])
          .filter((item) => item.ownerId === owner.id && item.year === year && cashBookClosingIncluded(closingRule, item.kind))
          .sort((left, right) => left.date.localeCompare(right.date) || left.id - right.id);
        closingBase40 = utils.round2(closingItems
          .filter((item) => item.kind === 'b')
          .reduce((sum, item) => sum + utils.round2(-item.amount), 0));
        closingTax40 = utils.redondeoImpuesto(closingBase40 * (closingRule.tasaBbp / 10000));
        closingItems
          .filter((item) => ['a', 'c'].includes(item.kind))
          .forEach((item) => {
            hasClosingAC = true;
            const reposition = utils.round2(-item.amount);
            closingRepositionAC = utils.round2(closingRepositionAC + reposition);
            correlative += 1;
            rows.push([
              correlative,
              reposition >= 0 ? 1 : 2,
              '',
              'Ajuste al cierre',
              '',
              utils.formatDate(item.date),
              closingAdjustmentsRepo.LABELS[item.kind] || item.kind,
              0,
              reposition,
            ]);
          });
      }
      if (undetermined > 0) {
        const pendientes = undetermined === 1
          ? '1 movimiento sin determinar su efecto en la base imponible'
          : `${undetermined} movimientos sin determinar sus efectos en la base imponible`;
        throw new Error(`No se puede emitir el libro de caja: ${pendientes}.`);
      }
      controlIds.forEach((documentId) => {
        const document = documents.get(documentId);
        if (!document) return;
        const entity = snap.entities.find((item) => item.id === document.entityId);
        const type = snap.documentTypes.find((item) => item.doctype === document.documentTypeId);
        const sale = document.typeVc === 'V';
        const paid = journalsRepo.paidAmount(
          db,
          owner.id,
          document.id,
          sale ? '1010401' : '2010201',
          sale ? 'credit' : 'debit',
        );
        const balance = utils.round2(document.total - paid);
        control.push([
          resolveCashBookRule(
            ruleVersions,
            `${year}-${String(month).padStart(2, '0')}`,
            document.documentTypeId,
            document.typeVc,
          ).registro,
          type ? type.name : systemRepo.documentTypeName(document.documentTypeId),
          entity ? entity.rut : '',
          entity ? entity.name : '',
          document.folio,
          utils.round2(document.total),
          utils.round2(paid),
          balance,
          balance === 0 ? 'Conciliado' : (paid > 0 ? 'Parcial' : 'Pendiente'),
        ]);
      });
    }
    rows.push([]);
    rows.push(['Saldos totales y Libro de Caja']);
    rows.push(['Flujo de Ingreso y Egreso', 'Montos que afectan a la Base Imponible']);
    rows.push([
      'Total Monto Flujo de Ingresos', 'Total Monto Flujo de Egresos', 'Saldo Flujo de Caja',
      'Ingresos', 'Egresos', 'Resultado Neto',
    ]);
    rows.push([
      utils.round2(totals.inflow),
      utils.round2(totals.outflow),
      utils.round2(totals.inflow + totals.outflow),
      utils.round2(totals.taxableInflow),
      utils.round2(totals.taxableOutflow),
      utils.round2(totals.taxableInflow + totals.taxableOutflow),
    ]);
    if (month === 12 && hasClosingAC) {
      rows.push(['Reposición art. 21 (a/c)', closingRepositionAC]);
      rows.push(['Resultado Neto con reposición', utils.round2(
        totals.taxableInflow + totals.taxableOutflow + closingRepositionAC,
      )]);
    }
    if (month === 12 && closingItems.length > 0) {
      rows.push([]);
      rows.push(['Ajustes al cierre (art. 21)']);
      rows.push(['Fecha', 'Glosa', 'Monto origen', 'Reposición', 'Destino', `Débito especial ${cashBookRateLabel(closingRule.tasaDbp)}%`]);
      closingItems.forEach((item) => {
        const reposition = utils.round2(-item.amount);
        rows.push([
          utils.formatDate(item.date),
          closingAdjustmentsRepo.LABELS[item.kind] || item.kind,
          utils.round2(item.amount),
          reposition,
          closingAdjustmentsRepo.DESTINATIONS[item.kind] || '',
          item.kind === 'd' ? utils.redondeoImpuesto(reposition * (closingRule.tasaDbp / 10000)) : '',
        ]);
      });
      if (closingItems.some((item) => item.kind === 'b')) {
        const rateLabel = cashBookRateLabel(closingRule.tasaBbp);
        rows.push([`Base impuesto adicional ${rateLabel}%`, closingBase40]);
        rows.push([`Impuesto adicional ${rateLabel}%`, closingTax40]);
      }
    }
    rows.push([]);
    rows.push(['Control de Documentos']);
    rows.push([
      'Registro', 'Tipo Documento', 'RUT', 'Razón Social', 'Folio',
      'Total Facturado', 'Cobros/Pagos', 'Saldo Pendiente', 'Estado',
    ]);
    if (control.length === 0) rows.push(['Sin documentos conciliados en el periodo']);
    control.forEach((row) => rows.push(row));
    return rows;
  }

  function journalImportTemplateRows(snap) {
    const rows = [JOURNAL_IMPORT_HEADERS.slice()];
    const owner = activeOwnerFrom(snap);
    if (!owner) return rows;
    const accounts = snap.accounts.filter((account) => account.ownerId === owner.id);
    if (accounts.length < 2) return rows;
    const cash = accounts.find((account) => account.category === 'activo' && account.name.trim().toUpperCase() === 'CAJA')
      || accounts.find((account) => account.category === 'activo' && /CAJA|BANCO/i.test(account.name));
    const capital = accounts.find((account) => account.category === 'patrimonio' && account.name.trim().toUpperCase() === 'CAPITAL')
      || accounts.find((account) => account.category === 'patrimonio' && /CAPITAL/i.test(account.name));
    if (!cash || !capital) return rows;
    const startYear = Number(owner.startYear) || Number(snap.settings.workingYear);
    const startMonth = Number(owner.startMonth) || 1;
    const date = `${String(startMonth).padStart(2, '0')}/01/${startYear}`;
    rows.push(['1', date, 'Aporte inicial', cash.code, cash.name, 500000, 0]);
    rows.push(['1', date, 'Aporte inicial', capital.code, capital.name, 0, 500000]);
    return rows;
  }

  function exportRows(payload) {
    const source = payload || {};
    const snap = snapshot();
    let rows;
    switch (source.kind) {
      case 'system-journals':
        rows = systemJournalRows(snap, source.params);
        break;
      case 'system-journals-pdf':
        rows = systemJournalRows(snap, source.params, true);
        break;
      case 'journals':
        rows = journalRows(snap, source.params);
        break;
      case 'journal-import-template':
        rows = journalImportTemplateRows(snap);
        break;
      case 'cash-book':
        rows = cashBookRows(snap, source.params);
        break;
      case 'documents':
        rows = documentRows(snap, source.params);
        break;
      case 'ledger':
        rows = ledgerRows(snap, source.params);
        break;
      case 'tax-balance':
        rows = taxBalanceRows(snap, source.params);
        break;
      case 'niif-financial-position':
        rows = niifFinancialPositionRows(snap, source.params);
        break;
      case 'niif-income-statement':
        rows = niifIncomeStatementRows(snap, source.params);
        break;
      case 'financial-ratios':
        rows = financialRatiosRows(snap, source.params);
        break;
      default:
        throw new Error(`Tipo de exportación no soportado: ${source.kind}.`);
    }
    return rows;
  }

  function exportCsv(payload) {
    return toCsv(exportRows(payload));
  }

  function exportJson() {
    return JSON.stringify(snapshot(), null, 2);
  }

  function importJson(payload) {
    utils.assert(String((payload && payload.text) || '').length <= 25000000, 'El archivo JSON es demasiado grande para importar.');
    let parsed;
    try {
      parsed = JSON.parse(payload && payload.text);
    } catch (error) {
      throw new Error('El JSON ingresado no es válido.');
    }
    backupCurrentDatabase('pre-import-json');
    systemRepo.replace(db, parsed);
    return snapshot();
  }

  function reset() {
    systemRepo.reset(db);
    return snapshot();
  }

  function exportDatabaseBytes() {
    const tempPath = tempDbPath('plasticina-export');
    try {
      db.prepare('VACUUM INTO ?').run(tempPath);
      return fs.readFileSync(tempPath);
    } finally {
      try {
        fs.unlinkSync(tempPath);
      } catch (error) {
        void error;
      }
    }
  }

  function importDatabaseBytes(bytes) {
    const buffer = Buffer.isBuffer(bytes)
      ? bytes
      : (bytes instanceof Uint8Array ? Buffer.from(bytes) : null);
    utils.assert(buffer && buffer.length > 0, 'Los datos de la base de datos no son válidos.');
    utils.assert(buffer.length <= 200 * 1024 * 1024, 'El archivo de base de datos es demasiado grande para importar.');
    const tempPath = tempDbPath('plasticina-import');
    fs.writeFileSync(tempPath, buffer, { mode: 0o600 });
    let attached = false;
    try {
      const imported = new Database(tempPath);
      try {
        const version = migrationModule.readVersion(imported);
        if (version === 2) {
          const problems = migrationModule.preflight(imported);
          utils.assert(problems.length === 0, `No se puede migrar la base importada. ${problems.join(' ')}`);
          migrationModule.migrateV2ToV3(imported);
          migrationModule.migrateV3ToV4(imported);
          migrationModule.migrateV4ToV5(imported);
          migrationModule.migrateV5ToV6(imported);
          migrationModule.migrateV6ToV7(imported);
        } else if (version === 3) {
          migrationModule.migrateV3ToV4(imported);
          migrationModule.migrateV4ToV5(imported);
          migrationModule.migrateV5ToV6(imported);
          migrationModule.migrateV6ToV7(imported);
        } else if (version === 4) {
          migrationModule.migrateV4ToV5(imported);
          migrationModule.migrateV5ToV6(imported);
          migrationModule.migrateV6ToV7(imported);
        } else if (version === 5) {
          migrationModule.migrateV5ToV6(imported);
          migrationModule.migrateV6ToV7(imported);
        } else if (version === 6) {
          migrationModule.migrateV6ToV7(imported);
        } else {
          utils.assert(version === schemaModule.EXPECTED_VERSION,
            'La base de datos importada tiene una versión de esquema no reconocida.');
        }
        schemaModule.applySchema(imported);
        utils.assert(schemaModule.validateSchema(imported), 'La base de datos importada no tiene el esquema de Plasticina.');
        utils.assert(migrationModule.integrityOk(imported), 'La base de datos importada no supera la verificación de integridad.');
      } finally {
        imported.close();
      }
      backupCurrentDatabase('pre-import-sqlite');
      db.prepare('ATTACH DATABASE ? AS imported').run(tempPath);
      attached = true;
      const columnsByTable = {
        owners: ['id', 'rut', 'name', 'is_active', 'account_plan_type', 'start_month', 'start_year'],
        entities: ['id', 'rut', 'name'],
        document_types: ['id', 'doctype', 'name'],
        accounts: ['id', 'owner_id', 'code', 'name', 'category'],
        account_templates: ['id', 'slug', 'name', 'description'],
        account_template_items: ['id', 'template_id', 'code', 'name', 'category'],
        journal_shortcuts: ['id', 'owner_id', 'scope', 'name', 'description', 'glosa', 'created_at', 'updated_at'],
        journal_shortcut_items: ['id', 'shortcut_id', 'line_order', 'account_code', 'account_name', 'side'],
        tax_patterns: ['id', 'owner_id', 'pattern', 'label', 'account_code', 'applies_to', 'rate_bp', 'is_active', 'created_at', 'updated_at'],
        vc_documents: ['id', 'owner_id', 'month_register', 'year_register', 'type_vc', 'entity_id', 'document_type_id', 'folio', 'date', 'rut_ref', 'folio_ref', 'td_ref', 'date_centralize', 'net', 'exempt', 'vat_rec', 'vat_no_rec', 'plus_oth_tax', 'minus_oth_tax', 'total'],
        vc_document_taxes: ['id', 'document_id', 'code', 'rate_bp', 'amount', 'created_at', 'updated_at'],
        journals: ['id', 'owner_id', 'vc_document_id', 'ref_doc_payed', 'year', 'entry_number', 'date', 'description', 'total_debit', 'total_credit', 'is_balanced', 'imported', 'created_at', 'updated_at'],
        journal_entries: ['id', 'journal_id', 'account_code', 'component_name', 'debit', 'credit', 'tax_base_override', 'created_at', 'updated_at'],
        quick_journal_runs: ['id', 'owner_id', 'slug', 'year', 'month', 'journal_id', 'iva_debito', 'iva_credito', 'result_kind', 'result_amount', 'previous_run_id', 'previous_remanente', 'remanente_applied', 'reajuste', 'utm_previous_key', 'utm_previous', 'utm_current_key', 'utm_current', 'sources_json', 'created_at', 'updated_at'],
        closing_adjustments: ['id', 'owner_id', 'source_entry_id', 'year', 'date', 'kind', 'amount', 'created_at', 'updated_at'],
        periods: ['id', 'owner_id', 'year', 'closed_at', 'reopened_at'],
        settings: ['key', 'value'],
      };
      const deleteOrder = [
        'journal_shortcut_items', 'journal_shortcuts',
        'quick_journal_runs', 'closing_adjustments', 'periods', 'journal_entries', 'journals',
        'vc_document_taxes', 'vc_documents', 'tax_patterns',
        'account_template_items', 'account_templates', 'accounts', 'document_types', 'entities', 'owners', 'settings',
      ];
      const insertOrder = [
        'owners', 'journal_shortcuts', 'journal_shortcut_items',
        'periods', 'entities', 'document_types', 'accounts', 'tax_patterns', 'account_templates',
        'account_template_items', 'vc_documents', 'vc_document_taxes', 'journals', 'journal_entries', 'quick_journal_runs',
        'closing_adjustments', 'settings',
      ];
      run(() => {
        deleteOrder.forEach((table) => db.exec(`DELETE FROM main.${table}`));
        insertOrder.forEach((table) => {
          const columns = columnsByTable[table];
          db.exec(`INSERT INTO main.${table} (${columns.join(', ')}) SELECT ${columns.join(', ')} FROM imported.${table}`);
        });
        const fkRows = db.prepare('PRAGMA foreign_key_check').all();
        utils.assert(fkRows.length === 0, 'La base importada contiene referencias inconsistentes.');
      });
    } catch (error) {
      if (error && error.message && (error.message.startsWith('La base') || error.message.startsWith('No se puede migrar'))) {
        throw error;
      }
      throw new Error(`No se pudo importar la base de datos: ${error.message}`);
    } finally {
      if (attached) {
        try { db.exec('DETACH DATABASE imported'); } catch (error) { void error; }
      }
      try { fs.unlinkSync(tempPath); } catch (error) { void error; }
    }
    return snapshot();
  }

  return {
    getSnapshot,
    convertContaRj,
    setWorkingYear,
    setEnabledModules,
    setCountry,
    setCashAccounts,
    setCashBookRules,
    setCashBookTaxBase,
    setCashBookTaxBaseExpanded,
    updateClosingAdjustment,
    deleteClosingAdjustment,
    closePeriod,
    reopenPeriod,
    setNiifEsfMapping,
    setNiifErrMapping,
    createOwner,
    updateOwner,
    activateOwner,
    deleteOwner,
    createAccount,
    updateAccount,
    deleteAccount,
    createTaxPattern,
    updateTaxPattern,
    deleteTaxPattern,
    restoreTaxPatterns,
    createDocument,
    deleteDocument,
    postDocument,
    batchPostDocuments,
    createManualJournal,
    updateJournal,
    updateManualJournal,
    deleteJournal,
    recordPayment,
    batchRecordPayments,
    setUtmYear,
    previewQuickJournal,
    quickJournalOverview,
    createQuickJournal,
    regenerateQuickJournal,
    deleteQuickJournal,
    previewOpeningJournal,
    createOpeningJournal,
    createTemplate,
    updateTemplate,
    deleteTemplate,
    createJournalShortcut,
    updateJournalShortcut,
    deleteJournalShortcut,
    validateJournalShortcuts,
    applyJournalShortcut,
    previewImport,
    validateImport,
    confirmImport,
    previewJournalImport,
    validateJournalImport,
    confirmJournalImport,
    importGenericCsv,
    exportCsv,
    exportRows,
    exportJson,
    importJson,
    reset,
    exportDatabaseBytes,
    importDatabaseBytes,
  };
}

module.exports = { createService };
