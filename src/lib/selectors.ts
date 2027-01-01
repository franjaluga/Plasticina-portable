import { money, monthEnd, number } from './format';
import { FINANCIAL_RATIOS, type FinancialRatioFormat } from './financialRatios';
import type {
  Account,
  CashBookClosingRule,
  CashBookManualRule,
  CashBookRule,
  CashBookRulesVersion,
  Category,
  ClosingAdjustmentKind,
  Journal,
  JournalEntry,
  Owner,
  Snapshot,
  VcDocument,
} from '../types/api';

export type { ClosingAdjustmentKind } from '../types/api';

export interface DocumentRow extends VcDocument {
  entityName: string;
  entityRut: string;
  documentTypeName: string;
  posted: boolean;
}

export interface DocumentBookTotals {
  net: number;
  exempt: number;
  vatRec: number;
  vatNoRec: number;
  plusOthTax: number;
  minusOthTax: number;
  total: number;
}

export interface DocumentBookGroup {
  documentTypeId: number;
  documentTypeName: string;
  rows: DocumentRow[];
  totals: DocumentBookTotals;
}

export interface DocumentBook {
  groups: DocumentBookGroup[];
  totals: DocumentBookTotals;
}

export interface JournalRow extends Journal {
  effectiveDate: string;
  entityName: string;
  entityRut: string;
  documentTypeName: string;
  folio: number | null;
  folioRef: number | null;
  hasDocument: boolean;
}

export interface LedgerRow {
  entryId: number;
  journalId: number;
  entryNumber: number;
  date: string;
  accountCode: string;
  accountName: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
}

export interface TaxBalanceRow {
  code: string;
  name: string;
  category: Category | null;
  debit: number;
  credit: number;
  balance: number;
  asset: number;
  liability: number;
  profit: number;
  loss: number;
}

export function activeOwner(snapshot: Snapshot): Owner | null {
  return snapshot.owners.find((owner) => owner.id === snapshot.settings.activeOwnerId) ?? null;
}

export function ownerById(snapshot: Snapshot, id: number | null | undefined): Owner | null {
  if (id === null || id === undefined) return null;
  return snapshot.owners.find((owner) => owner.id === id) ?? null;
}

export function accountsFor(snapshot: Snapshot, ownerId?: number | null): Account[] {
  const target = ownerId ?? snapshot.settings.activeOwnerId;
  return snapshot.accounts
    .filter((account) => account.ownerId === target)
    .sort((left, right) => left.code.localeCompare(right.code));
}

export function accountByCode(
  snapshot: Snapshot,
  code: string,
  ownerId?: number | null,
): Account | undefined {
  return accountsFor(snapshot, ownerId).find((account) => account.code === code);
}

export function documentTypeByDoctype(snapshot: Snapshot, doctype: number) {
  return snapshot.documentTypes.find((item) => item.doctype === doctype);
}

export function documentTypeName(snapshot: Snapshot, doctype: number): string {
  return documentTypeByDoctype(snapshot, doctype)?.name ?? `Tipo ${doctype}`;
}

export function documentRows(snapshot: Snapshot): DocumentRow[] {
  return snapshot.documents.map((document) => {
    const entity = snapshot.entities.find((item) => item.id === document.entityId);
    return {
      ...document,
      entityName: entity?.name ?? '',
      entityRut: entity?.rut ?? '',
      documentTypeName: documentTypeName(snapshot, document.documentTypeId),
      posted: snapshot.journals.some((journal) => journal.vcDocumentId === document.id),
      otherTaxes: (snapshot.documentTaxes ?? []).filter((tax) => tax.documentId === document.id),
    };
  });
}

const BOOK_AMOUNT_KEYS = ['net', 'exempt', 'vatRec', 'vatNoRec', 'plusOthTax', 'minusOthTax', 'total'] as const;
const CREDIT_NOTE_DOCTYPES = new Set([61, 112]);

export function isCreditNoteDocument(document: Pick<VcDocument, 'documentTypeId'>): boolean {
  return CREDIT_NOTE_DOCTYPES.has(document.documentTypeId);
}

export function signedBookAmount(
  document: Pick<VcDocument, 'documentTypeId'>,
  amount: number,
): number {
  return isCreditNoteDocument(document) ? -amount : amount;
}

function emptyBookTotals(): DocumentBookTotals {
  return { net: 0, exempt: 0, vatRec: 0, vatNoRec: 0, plusOthTax: 0, minusOthTax: 0, total: 0 };
}

function roundBookTotals(totals: DocumentBookTotals): DocumentBookTotals {
  BOOK_AMOUNT_KEYS.forEach((key) => {
    totals[key] = Number(totals[key].toFixed(2));
  });
  return totals;
}

export function documentBookGroups(rows: DocumentRow[]): DocumentBook {
  const groups = new Map<number, DocumentBookGroup>();
  rows.forEach((row) => {
    const group = groups.get(row.documentTypeId) ?? {
      documentTypeId: row.documentTypeId,
      documentTypeName: row.documentTypeName || `Tipo ${row.documentTypeId}`,
      rows: [],
      totals: emptyBookTotals(),
    };
    group.rows.push(row);
    groups.set(row.documentTypeId, group);
  });

  const totals = emptyBookTotals();
  const ordered = [...groups.values()]
    .sort((left, right) => left.documentTypeId - right.documentTypeId)
    .map((group) => {
      group.rows.sort(
        (left, right) => left.date.localeCompare(right.date) || left.folio - right.folio,
      );
      group.rows.forEach((row) => {
        BOOK_AMOUNT_KEYS.forEach((key) => {
          const amount = signedBookAmount(row, row[key]);
          group.totals[key] += amount;
          totals[key] += amount;
        });
      });
      roundBookTotals(group.totals);
      return group;
    });

  return { groups: ordered, totals: roundBookTotals(totals) };
}

export function pendingDocuments(snapshot: Snapshot): DocumentRow[] {
  const owner = activeOwner(snapshot);
  if (!owner) return [];
  const since = owner.startYear * 12 + owner.startMonth;
  return documentRows(snapshot)
    .filter((document) => document.ownerId === owner.id)
    .filter((document) => !document.posted)
    .filter((document) => document.yearRegister * 12 + document.monthRegister >= since)
    .sort((left, right) => left.id - right.id);
}

export function filterDocuments(
  rows: DocumentRow[],
  filters: { rut?: string; documentTypeId?: string; date?: string; folio?: string; typeVc?: string },
): DocumentRow[] {
  return rows.filter((row) => {
    if (filters.rut && !row.entityRut.toLowerCase().includes(filters.rut.toLowerCase())) return false;
    if (filters.documentTypeId && String(row.documentTypeId) !== filters.documentTypeId) return false;
    if (filters.date && row.date !== filters.date) return false;
    if (filters.folio && String(row.folio) !== filters.folio) return false;
    if (filters.typeVc && row.typeVc !== filters.typeVc) return false;
    return true;
  });
}

export function journalEntriesFor(snapshot: Snapshot, journalId: number): JournalEntry[] {
  return snapshot.journalEntries.filter((entry) => entry.journalId === journalId);
}

export function journalDetail(snapshot: Snapshot, journalId: number) {
  const journal = snapshot.journals.find((item) => item.id === journalId);
  if (!journal) return null;
  const document = snapshot.documents.find((item) => item.id === journal.vcDocumentId);
  const entity = snapshot.entities.find((item) => item.id === document?.entityId);
  return {
    journal,
    document,
    entity,
    entries: journalEntriesFor(snapshot, journalId),
    totalDebit: journalEntriesFor(snapshot, journalId).reduce((sum, entry) => sum + entry.debit, 0),
    totalCredit: journalEntriesFor(snapshot, journalId).reduce((sum, entry) => sum + entry.credit, 0),
  };
}

function effectiveDate(snapshot: Snapshot, journal: Journal): string {
  if (!journal.vcDocumentId) return journal.date;
  const document = snapshot.documents.find((item) => item.id === journal.vcDocumentId);
  if (!document) return journal.date;
  if (document.yearRegister && document.monthRegister) {
    return monthEnd(document.yearRegister, document.monthRegister);
  }
  if (document.dateCentralize) return monthEnd(Number(document.dateCentralize.slice(0, 4)), Number(document.dateCentralize.slice(5, 7)));
  return journal.date;
}

export function systemJournals(snapshot: Snapshot): JournalRow[] {
  return snapshot.journals
    .map((journal) => {
      const document = snapshot.documents.find((item) => item.id === journal.vcDocumentId);
      const entity = snapshot.entities.find((item) => item.id === document?.entityId);
      return {
        ...journal,
        effectiveDate: effectiveDate(snapshot, journal),
        entityName: entity?.name ?? '',
        entityRut: entity?.rut ?? '',
        documentTypeName: document ? documentTypeName(snapshot, document.documentTypeId) : '',
        folio: document?.folio ?? null,
        folioRef: document?.folioRef ?? null,
        hasDocument: Boolean(journal.vcDocumentId),
      };
    })
    .sort((left, right) => left.effectiveDate.localeCompare(right.effectiveDate));
}

export function ledgerRows(
  snapshot: Snapshot,
  dateFrom: string,
  dateTo: string,
  accountCode?: string,
): LedgerRow[] {
  const owner = activeOwner(snapshot);
  if (!owner) return [];
  const rows = snapshot.journalEntries
    .filter((entry) => entry.accountCode === (accountCode ?? entry.accountCode))
    .flatMap((entry) => {
      const journal = snapshot.journals.find((item) => item.id === entry.journalId);
      if (!journal || journal.ownerId !== owner.id) return [];
      if (dateFrom && journal.date < dateFrom) return [];
      if (dateTo && journal.date > dateTo) return [];
      const account = snapshot.accounts.find(
        (item) => item.ownerId === owner.id && item.code === entry.accountCode,
      );
      return [{
        entryId: entry.id,
        journalId: journal.id,
        entryNumber: journal.entryNumber,
        date: journal.date,
        accountCode: entry.accountCode,
        accountName: account?.name ?? 'Cuenta Sin Nombre',
        description: journal.description ?? '',
        debit: entry.debit,
        credit: entry.credit,
        balance: 0,
      }];
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.entryNumber - b.entryNumber || a.journalId - b.journalId || a.entryId - b.entryId);
  let running = 0;
  return rows.map((row) => {
    running += row.debit - row.credit;
    return { ...row, balance: running };
  });
}

function categoryFor(account: Account | undefined, code: string): Category | null {
  if (code.charAt(0) === '3') return 'patrimonio';
  if (account) return account.category;
  const first = code.charAt(0);
  if (first === '1') return 'activo';
  if (first === '2') return 'pasivo';
  return null;
}

export function taxBalance(snapshot: Snapshot, year: number, month: number): TaxBalanceRow[] {
  const owner = activeOwner(snapshot);
  if (!owner || year * 12 + month < owner.startYear * 12 + owner.startMonth) return [];
  const accountByCode = new Map(
    snapshot.accounts
      .filter((item) => item.ownerId === owner.id)
      .map((item) => [item.code, item]),
  );
  const totals = new Map<string, { debit: number; credit: number; name: string }>();
  snapshot.journals
    .filter((journal) => journal.ownerId === owner.id && journal.year === year && Number(journal.date.slice(5, 7)) <= month)
    .forEach((journal) => {
      journalEntriesFor(snapshot, journal.id).forEach((entry) => {
        const current = totals.get(entry.accountCode) ?? {
          debit: 0,
          credit: 0,
          name: accountByCode.get(entry.accountCode)?.name ?? 'Cuenta Sin Nombre',
        };
        current.debit += entry.debit;
        current.credit += entry.credit;
        totals.set(entry.accountCode, current);
      });
    });

  return [...totals.entries()].map(([code, values]) => {
    const category = categoryFor(accountByCode.get(code), code);
    const signed = category === 'activo' || category === 'perdida'
      ? values.debit - values.credit
      : values.credit - values.debit;
    const bucket = category === 'activo' && signed < 0 ? 'pasivo'
      : category === 'pasivo' && signed < 0 ? 'activo'
      : category === 'patrimonio' && signed < 0 ? 'activo'
      : category === 'patrimonio' ? 'pasivo'
      : category === 'ganancia' && signed < 0 ? 'perdida'
      : category === 'perdida' && signed < 0 ? 'ganancia'
      : category;
    const balance = Math.abs(Number(signed.toFixed(2)));
    return {
      code,
      name: values.name,
      category,
      debit: values.debit,
      credit: values.credit,
      balance,
      asset: bucket === 'activo' ? balance : 0,
      liability: bucket === 'pasivo' ? balance : 0,
      profit: bucket === 'ganancia' ? balance : 0,
      loss: bucket === 'perdida' ? balance : 0,
    };
  }).sort((left, right) => left.code.localeCompare(right.code));
}

export interface NiifEsfLine {
  classificationId: string;
  label: string;
  amount: number;
}

export interface NiifEsfSection {
  key: 'activo_corriente' | 'activo_no_corriente' | 'pasivo_corriente' | 'pasivo_no_corriente' | 'patrimonio';
  label: string;
  lines: NiifEsfLine[];
  total: number;
}

export interface NiifEsfReport {
  date: string;
  sections: NiifEsfSection[];
  totalActivosCorrientes: number;
  totalActivosNoCorrientes: number;
  totalActivos: number;
  totalPasivosCorrientes: number;
  totalPasivosNoCorrientes: number;
  totalPasivos: number;
  patrimonioBase: number;
  resultadoEjercicio: number;
  totalPatrimonio: number;
  totalPasivoPatrimonio: number;
  unclassified: Array<{ code: string; name: string; amount: number; bucket: string }>;
}

const NIIF_LABELS: Record<string, string> = {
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

const NON_CURRENT_ASSET_CLASSIFICATIONS = new Set([
  'ppe',
  'propiedades_inversion',
  'activos_intangibles',
  'activos_biologicos',
  'inversiones_asociadas',
]);
const NON_CURRENT_LIABILITY_CLASSIFICATIONS = new Set(['provisiones']);

function niifGroupOf(
  code: string,
  _category: Category | null,
  bucket: 'activo' | 'pasivo' | 'patrimonio',
  classificationId?: string,
): NiifEsfSection['key'] {
  if (bucket === 'patrimonio') return 'patrimonio';
  const prefix3 = code.slice(0, 3);
  if (bucket === 'activo') {
    const nonCurrent = prefix3 === '102'
      || (classificationId !== undefined && NON_CURRENT_ASSET_CLASSIFICATIONS.has(classificationId));
    return nonCurrent ? 'activo_no_corriente' : 'activo_corriente';
  }
  const nonCurrent = prefix3 === '202'
    || (classificationId !== undefined && NON_CURRENT_LIABILITY_CLASSIFICATIONS.has(classificationId));
  return nonCurrent ? 'pasivo_no_corriente' : 'pasivo_corriente';
}

export type NiifErrKind = 'funcion' | 'naturaleza';

export interface NiifErrReportLine {
  id: string;
  label: string;
  amount: number;
  kind: 'line' | 'subtotal' | 'total';
}

export interface NiifErrReport {
  kind: NiifErrKind;
  lines: NiifErrReportLine[];
  unclassified: Array<{ code: string; name: string; amount: number }>;
}

export function incomeStatementNiif(snapshot: Snapshot, year: number, month: number, kind: NiifErrKind): NiifErrReport {
  const owner = activeOwner(snapshot);
  const mapping = (kind === 'naturaleza' ? snapshot.settings.niifErrNaturalezaMapping : snapshot.settings.niifErrFuncionMapping) ?? {};
  const rows = taxBalance(snapshot, year, month);
  const lineTotals = new Map<string, number>();
  const unclassified: NiifErrReport['unclassified'] = [];

  rows.forEach((row) => {
    if (!(row.profit > 0 || row.loss > 0)) return;
    const net = row.category === 'ganancia' || row.profit > 0 ? (row.profit - row.loss) : -(row.loss - row.profit);
    const account = owner
      ? snapshot.accounts.find((item) => item.ownerId === owner.id && item.code === row.code)
      : snapshot.accounts.find((item) => item.code === row.code);
    const lineId = account ? mapping[String(account.id)] : undefined;
    if (!lineId) {
      unclassified.push({ code: row.code, name: row.name, amount: Number(net.toFixed(2)) });
      return;
    }
    lineTotals.set(lineId, Number(((lineTotals.get(lineId) ?? 0) + net).toFixed(2)));
  });

  const v = (id: string) => Number((lineTotals.get(id) ?? 0).toFixed(2));
  const lines: NiifErrReportLine[] = [];

  if (kind === 'funcion') {
    const ingresos = v('ingresos_ordinarios');
    const costo = Math.abs(v('costo_ventas'));
    const gananciaBruta = Number((ingresos - costo).toFixed(2));
    const otrosIngresos = v('otros_ingresos_funcion');
    const admin = Math.abs(v('gastos_administracion'));
    const ventas = Math.abs(v('gastos_ventas'));
    const ingFin = v('ingresos_financieros');
    const costFin = Math.abs(v('costos_financieros'));
    const reajuste = v('resultado_reajuste');
    const antesImp = Number((gananciaBruta + otrosIngresos - admin - ventas + ingFin - costFin + reajuste).toFixed(2));
    const impuesto = Math.abs(v('impuesto_ganancias'));
    const delAno = Number((antesImp - impuesto).toFixed(2));
    lines.push({ id: 'ingresos_ordinarios', label: 'Ingresos de actividades ordinarias', amount: ingresos, kind: 'line' });
    lines.push({ id: 'costo_ventas', label: 'Costo de ventas', amount: -costo, kind: 'line' });
    lines.push({ id: 'ganancia_bruta', label: 'Ganancia Bruta', amount: gananciaBruta, kind: 'subtotal' });
    lines.push({ id: 'otros_ingresos_funcion', label: 'Otros ingresos, por función', amount: otrosIngresos, kind: 'line' });
    lines.push({ id: 'gastos_administracion', label: 'Gastos de Administración', amount: -admin, kind: 'line' });
    lines.push({ id: 'gastos_ventas', label: 'Gastos de Ventas', amount: -ventas, kind: 'line' });
    lines.push({ id: 'ingresos_financieros', label: 'Ingresos financieros', amount: ingFin, kind: 'line' });
    lines.push({ id: 'costos_financieros', label: 'Costos financieros', amount: -costFin, kind: 'line' });
    lines.push({ id: 'resultado_reajuste', label: 'Resultado por unidades de reajuste', amount: reajuste, kind: 'line' });
    lines.push({ id: 'ganancias_antes_impuesto', label: 'Ganancias antes de impuesto (pérdida)', amount: antesImp, kind: 'subtotal' });
    lines.push({ id: 'impuesto_ganancias', label: 'Impuesto a las ganancias', amount: -impuesto, kind: 'line' });
    lines.push({ id: 'ganancias_del_ano', label: 'Ganancias (pérdidas) del año', amount: delAno, kind: 'total' });
  } else {
    const ingresos = v('ingresos_ordinarios');
    const otrosIngresos = v('otros_ingresos_naturaleza');
    const materias = Math.abs(v('materias_primas'));
    const depreciacion = Math.abs(v('depreciacion_amortizacion'));
    const beneficios = Math.abs(v('beneficios_empleados'));
    const otrosGastos = Math.abs(v('otros_gastos_naturaleza'));
    const otrasPerdidas = Math.abs(v('otras_perdidas'));
    const operacionales = Number((ingresos + otrosIngresos - materias - depreciacion - beneficios - otrosGastos - otrasPerdidas).toFixed(2));
    const costFin = Math.abs(v('costos_financieros'));
    const difCambio = v('diferencia_cambio');
    const antesImp = Number((operacionales - costFin + difCambio).toFixed(2));
    const impuesto = Math.abs(v('impuesto_ganancias'));
    const periodo = Number((antesImp - impuesto).toFixed(2));
    lines.push({ id: 'ingresos_ordinarios', label: 'Ingresos de actividades ordinarias', amount: ingresos, kind: 'line' });
    lines.push({ id: 'otros_ingresos_naturaleza', label: 'Otros ingresos por naturaleza', amount: otrosIngresos, kind: 'line' });
    lines.push({ id: 'materias_primas', label: 'Materias primas y consumibles utilizados', amount: -materias, kind: 'line' });
    lines.push({ id: 'depreciacion_amortizacion', label: 'Gastos por depreciación y amortización', amount: -depreciacion, kind: 'line' });
    lines.push({ id: 'beneficios_empleados', label: 'Gastos por beneficios a los empleados', amount: -beneficios, kind: 'line' });
    lines.push({ id: 'otros_gastos_naturaleza', label: 'Otros gastos por naturaleza', amount: -otrosGastos, kind: 'line' });
    lines.push({ id: 'otras_perdidas', label: 'Otras pérdidas', amount: -otrasPerdidas, kind: 'line' });
    lines.push({ id: 'operacionales', label: 'Ganancias (pérdidas) de actividades operacionales', amount: operacionales, kind: 'subtotal' });
    lines.push({ id: 'costos_financieros', label: 'Costos financieros', amount: -costFin, kind: 'line' });
    lines.push({ id: 'diferencia_cambio', label: 'Ganancias de cambio en moneda extranjera', amount: difCambio, kind: 'line' });
    lines.push({ id: 'ganancias_antes_impuesto', label: 'Ganancias (pérdidas) antes de impuesto', amount: antesImp, kind: 'subtotal' });
    lines.push({ id: 'impuesto_ganancias', label: 'Gasto por impuesto a las ganancias', amount: -impuesto, kind: 'line' });
    lines.push({ id: 'ganancia_periodo', label: 'Ganancia (pérdida) del periodo', amount: periodo, kind: 'total' });
    lines.push({ id: 'atribuible_controladora', label: 'Ganancias (pérdidas) atribuible a los propietarios de la controladora', amount: periodo, kind: 'line' });
    lines.push({ id: 'atribuible_no_controladoras', label: 'Ganancia atribuible a participaciones no controladoras', amount: 0, kind: 'line' });
  }

  return { kind, lines, unclassified };
}

export function financialPositionNiif(snapshot: Snapshot, year: number, month: number): NiifEsfReport {
  const owner = activeOwner(snapshot);
  const date = monthEnd(year, month);
  const mapping = snapshot.settings.niifEsfMapping ?? {};
  const rows = taxBalance(snapshot, year, month);
  const grouped: Record<NiifEsfSection['key'], Map<string, number>> = {
    activo_corriente: new Map(),
    activo_no_corriente: new Map(),
    pasivo_corriente: new Map(),
    pasivo_no_corriente: new Map(),
    patrimonio: new Map(),
  };
  let resultadoEjercicio = 0;
  const unclassified: NiifEsfReport['unclassified'] = [];

  rows.forEach((row) => {
    resultadoEjercicio += row.profit - row.loss;
    const bucket: 'activo' | 'pasivo' | 'patrimonio' | null = row.category === 'activo'
      || row.category === 'pasivo'
      || row.category === 'patrimonio'
      ? row.category
      : null;
    if (!bucket) return;
    const signed = row.category === 'activo'
      ? row.debit - row.credit
      : row.credit - row.debit;
    const amount = Number(signed.toFixed(2));
    if (!amount) return;
    const account = owner
      ? snapshot.accounts.find((item) => item.ownerId === owner.id && item.code === row.code)
      : snapshot.accounts.find((item) => item.code === row.code);
    const classificationId = account ? mapping[String(account.id)] : undefined;
    if (!classificationId) {
      unclassified.push({ code: row.code, name: row.name, amount, bucket });
      return;
    }
    const group = niifGroupOf(row.code, row.category, bucket, classificationId);
    grouped[group].set(classificationId, (grouped[group].get(classificationId) ?? 0) + amount);
  });

  const toSection = (key: NiifEsfSection['key'], label: string): NiifEsfSection => {
    const lines = [...grouped[key].entries()]
      .map(([classificationId, amount]) => ({ classificationId, label: NIIF_LABELS[classificationId] ?? classificationId, amount }))
      .sort((a, b) => a.label.localeCompare(b.label));
    const total = Number(lines.reduce((sum, line) => sum + line.amount, 0).toFixed(2));
    return { key, label, lines, total };
  };

  const activoCorriente = toSection('activo_corriente', 'Activos corrientes');
  const activoNoCorriente = toSection('activo_no_corriente', 'Activos no corrientes');
  const pasivoCorriente = toSection('pasivo_corriente', 'Pasivos corrientes');
  const pasivoNoCorriente = toSection('pasivo_no_corriente', 'Pasivos no corrientes');
  const patrimonio = toSection('patrimonio', 'Patrimonio');
  const totalActivos = Number((activoCorriente.total + activoNoCorriente.total).toFixed(2));
  const totalPasivos = Number((pasivoCorriente.total + pasivoNoCorriente.total).toFixed(2));
  const patrimonioBase = patrimonio.total;
  const totalPatrimonio = Number((patrimonioBase + resultadoEjercicio).toFixed(2));

  return {
    date,
    sections: [activoCorriente, activoNoCorriente, pasivoCorriente, pasivoNoCorriente, patrimonio],
    totalActivosCorrientes: activoCorriente.total,
    totalActivosNoCorrientes: activoNoCorriente.total,
    totalActivos,
    totalPasivosCorrientes: pasivoCorriente.total,
    totalPasivosNoCorrientes: pasivoNoCorriente.total,
    totalPasivos,
    patrimonioBase,
    resultadoEjercicio: Number(resultadoEjercicio.toFixed(2)),
    totalPatrimonio,
    totalPasivoPatrimonio: Number((totalPasivos + totalPatrimonio).toFixed(2)),
    unclassified,
  };
}

export interface FinancialRatioInputResult {
  id: string;
  label: string;
  amount: number;
  source: string;
}

export interface FinancialRatioResult {
  id: string;
  groupId: string;
  label: string;
  formula: string;
  reemplazo: string;
  format: FinancialRatioFormat;
  value: number | null;
  inputs: FinancialRatioInputResult[];
}

export interface FinancialRatioReport {
  year: number;
  month: number;
  date: string;
  diasPeriodo: number;
  ratios: FinancialRatioResult[];
  unclassifiedEsf: NiifEsfReport['unclassified'];
  unclassifiedErr: NiifErrReport['unclassified'];
}

export function financialRatios(snapshot: Snapshot, year: number, month: number): FinancialRatioReport {
  const esf = financialPositionNiif(snapshot, year, month);
  const err = incomeStatementNiif(snapshot, year, month, 'funcion');
  const cierre = monthEnd(year, month);
  const fechaCierre = `${cierre.slice(8, 10)}/${cierre.slice(5, 7)}/${year}`;
  const diasPeriodo = Math.round(
    (Date.UTC(year, month - 1, Number(cierre.slice(8, 10))) - Date.UTC(year, 0, 1)) / 86400000,
  ) + 1;

  const esfSource = (concepto: string) =>
    `Estado de situación financiera NIIF Pyme, ${concepto}, al ${fechaCierre}`;
  const errSource = (concepto: string) =>
    `Estado de resultados por función NIIF Pyme, ${concepto}, del 01/01/${year} al ${fechaCierre}`;
  const errAmount = (id: string) => err.lines.find((line) => line.id === id)?.amount ?? 0;
  const esfClassificationAmount = (classificationId: string) =>
    esf.sections.reduce(
      (sum, section) => sum + (section.lines.find((line) => line.classificationId === classificationId)?.amount ?? 0),
      0,
    );

  const input = (id: string, label: string, amount: number, source: string): FinancialRatioInputResult => ({
    id,
    label,
    amount: Number(amount.toFixed(2)),
    source,
  });

  const inputs: Record<string, FinancialRatioInputResult> = {
    activo_corriente: input('activo_corriente', 'Activos corrientes', esf.totalActivosCorrientes, esfSource('sección Activos corrientes')),
    pasivo_corriente: input('pasivo_corriente', 'Pasivos corrientes', esf.totalPasivosCorrientes, esfSource('sección Pasivos corrientes')),
    activo_total: input('activo_total', 'Activo total', esf.totalActivos, esfSource('total de activos')),
    pasivo_total: input('pasivo_total', 'Pasivo total', esf.totalPasivos, esfSource('total de pasivos')),
    patrimonio_total: input('patrimonio_total', 'Patrimonio total', esf.totalPatrimonio, esfSource('total patrimonio')),
    resultado_ejercicio: input('resultado_ejercicio', 'Resultado del ejercicio', esf.resultadoEjercicio, esfSource('resultado del ejercicio')),
    efectivo_equivalentes: input('efectivo_equivalentes', 'Efectivo y equivalentes', esfClassificationAmount('efectivo_equivalentes'), esfSource('clasificación Efectivo y equivalentes')),
    inventarios: input('inventarios', 'Inventarios', esfClassificationAmount('inventarios'), esfSource('clasificación Inventarios')),
    deudores_comerciales: input('deudores_comerciales', 'Deudores comerciales y otras cuentas por cobrar', esfClassificationAmount('deudores_comerciales'), esfSource('clasificación Deudores comerciales y otras cuentas por cobrar')),
    acreedores_comerciales: input('acreedores_comerciales', 'Acreedores comerciales y otras cuentas por pagar', esfClassificationAmount('acreedores_comerciales'), esfSource('clasificación Acreedores comerciales y otras cuentas por pagar')),
    ingresos_ordinarios: input('ingresos_ordinarios', 'Ingresos de actividades ordinarias', errAmount('ingresos_ordinarios'), errSource('Ingresos de actividades ordinarias')),
    costo_ventas: input('costo_ventas', 'Costo de ventas', -errAmount('costo_ventas'), errSource('Costo de ventas')),
    ganancia_bruta: input('ganancia_bruta', 'Ganancia Bruta', errAmount('ganancia_bruta'), errSource('Ganancia Bruta')),
    ganancias_antes_impuesto: input('ganancias_antes_impuesto', 'Ganancias antes de impuesto (pérdida)', errAmount('ganancias_antes_impuesto'), errSource('Ganancias antes de impuesto (pérdida)')),
    costos_financieros: input('costos_financieros', 'Costos financieros', -errAmount('costos_financieros'), errSource('Costos financieros')),
    ingresos_financieros: input('ingresos_financieros', 'Ingresos financieros', errAmount('ingresos_financieros'), errSource('Ingresos financieros')),
    dias_periodo: input('dias_periodo', 'Días del periodo', diasPeriodo, `Periodo acumulado del 01/01/${year} al ${fechaCierre}`),
  };

  const reemplazo = (plantilla: string): string =>
    plantilla.replace(/\{(\w+)\}/g, (_match, id: string) => {
      const amount = inputs[id]?.amount ?? 0;
      return id === 'dias_periodo' ? number(amount, 0) : money(amount);
    });

  const divide = (numerator: number, denominator: number): number | null =>
    denominator === 0 ? null : Number((numerator / denominator).toFixed(4));

  const values: Record<string, number | null> = {
    razon_corriente: divide(inputs.activo_corriente.amount, inputs.pasivo_corriente.amount),
    prueba_acida: divide(inputs.activo_corriente.amount - inputs.inventarios.amount, inputs.pasivo_corriente.amount),
    razon_efectivo: divide(inputs.efectivo_equivalentes.amount, inputs.pasivo_corriente.amount),
    capital_trabajo_neto: Number((inputs.activo_corriente.amount - inputs.pasivo_corriente.amount).toFixed(2)),
    endeudamiento_total: divide(inputs.pasivo_total.amount, inputs.activo_total.amount),
    deuda_patrimonio: divide(inputs.pasivo_total.amount, inputs.patrimonio_total.amount),
    concentracion_corriente: divide(inputs.pasivo_corriente.amount, inputs.pasivo_total.amount),
    rotacion_cxc: divide(inputs.ingresos_ordinarios.amount, inputs.deudores_comerciales.amount),
    dias_cobro: divide(diasPeriodo * inputs.deudores_comerciales.amount, inputs.ingresos_ordinarios.amount),
    rotacion_inventarios: divide(inputs.costo_ventas.amount, inputs.inventarios.amount),
    dias_inventario: divide(diasPeriodo * inputs.inventarios.amount, inputs.costo_ventas.amount),
    rotacion_cxp: divide(inputs.costo_ventas.amount, inputs.acreedores_comerciales.amount),
    dias_pago: divide(diasPeriodo * inputs.acreedores_comerciales.amount, inputs.costo_ventas.amount),
    rotacion_activos: divide(inputs.ingresos_ordinarios.amount, inputs.activo_total.amount),
    margen_bruto: divide(inputs.ganancia_bruta.amount, inputs.ingresos_ordinarios.amount),
    margen_antes_impuesto: divide(inputs.ganancias_antes_impuesto.amount, inputs.ingresos_ordinarios.amount),
    margen_neto: divide(inputs.resultado_ejercicio.amount, inputs.ingresos_ordinarios.amount),
    roa: divide(inputs.resultado_ejercicio.amount, inputs.activo_total.amount),
    roe: divide(inputs.resultado_ejercicio.amount, inputs.patrimonio_total.amount),
    cobertura_intereses: divide(
      inputs.ganancias_antes_impuesto.amount + inputs.costos_financieros.amount - inputs.ingresos_financieros.amount,
      inputs.costos_financieros.amount,
    ),
  };

  return {
    year,
    month,
    date: cierre,
    diasPeriodo,
    ratios: FINANCIAL_RATIOS.map((def) => ({
      id: def.id,
      groupId: def.groupId,
      label: def.label,
      formula: def.formula,
      reemplazo: reemplazo(def.reemplazo),
      format: def.format,
      value: values[def.id] ?? null,
      inputs: def.inputIds.map((inputId) => inputs[inputId]).filter((item) => item !== undefined),
    })),
    unclassifiedEsf: esf.unclassified,
    unclassifiedErr: err.unclassified,
  };
}

export function paidAmount(snapshot: Snapshot, document: VcDocument): number {
  const accountCode = document.typeVc === 'V' ? '1010401' : '2010201';
  const column = document.typeVc === 'V' ? 'credit' : 'debit';
  return snapshot.journals
    .filter((journal) => journal.refDocPayed === document.id && journal.ownerId === document.ownerId)
    .flatMap((journal) => journalEntriesFor(snapshot, journal.id))
    .filter((entry) => entry.accountCode === accountCode)
    .reduce((sum, entry) => sum + (column === 'credit' ? entry.credit : entry.debit), 0);
}

export function paymentsPending(snapshot: Snapshot) {
  const owner = activeOwner(snapshot);
  if (!owner) return [];
  return documentRows(snapshot)
    .filter((document) => document.ownerId === owner.id && document.posted)
    .filter((document) => !isCreditNoteDocument(document))
    .map((document) => ({
      ...document,
      paid: paidAmount(snapshot, document),
      balance: Number((document.total - paidAmount(snapshot, document)).toFixed(2)),
    }))
    .filter((row) => Math.abs(row.balance) > 0)
    .sort((left, right) => Number(left.folio) - Number(right.folio));
}

export function templateItemsFor(snapshot: Snapshot, templateId: number) {
  return snapshot.templateItems
    .filter((item) => item.templateId === templateId)
    .sort((left, right) => left.code.localeCompare(right.code));
}

export const DEFAULT_CASH_ACCOUNT_CODES = ['1010101', '1010102'];

export const CASH_BOOK_DOCUMENT_TYPES: Array<{ doctype: number; name: string }> = [
  { doctype: 33, name: 'Factura Electrónica' },
  { doctype: 34, name: 'Factura Exenta' },
  { doctype: 39, name: 'Boleta Electrónica' },
  { doctype: 41, name: 'Boleta Exenta' },
  { doctype: 56, name: 'Nota de Débito Electrónica' },
  { doctype: 61, name: 'Nota de Crédito Electrónica' },
  { doctype: 110, name: 'Factura de Exportación' },
  { doctype: 111, name: 'Nota de Débito de Exportación' },
  { doctype: 112, name: 'Nota de Crédito de Exportación' },
];

export function cashBookDocumentTypeCatalogue(snapshot: Snapshot): Array<{ doctype: number; name: string }> {
  const byDoctype = new Map<number, string>();
  CASH_BOOK_DOCUMENT_TYPES.forEach((item) => {
    if (item.doctype !== 52) byDoctype.set(item.doctype, item.name);
  });
  snapshot.documentTypes.forEach((item) => {
    if (item.doctype !== 52) byDoctype.set(item.doctype, item.name);
  });
  const ownerId = activeOwner(snapshot)?.id;
  snapshot.documents.forEach((document) => {
    if (document.documentTypeId === 52) return;
    if (ownerId === undefined || document.ownerId === ownerId) {
      if (!byDoctype.has(document.documentTypeId)) {
        byDoctype.set(document.documentTypeId, documentTypeName(snapshot, document.documentTypeId));
      }
    }
  });
  const versions = snapshot.settings.cashBookRules ?? [];
  const latest = resolveCashBookVersion(versions, '9999-12');
  Object.keys(latest?.byKey ?? {}).forEach((key) => {
    const code = Number(key.split(':')[0]);
    if (code === 52) return;
    if (Number.isInteger(code) && !byDoctype.has(code)) byDoctype.set(code, documentTypeName(snapshot, code));
  });
  return [...byDoctype.entries()]
    .map(([doctype, name]) => ({ doctype, name }))
    .sort((left, right) => left.doctype - right.doctype);
}

export function defaultCashBookRule(side: 'V' | 'C'): CashBookRule {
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

export function defaultCashBookManualRule(): CashBookManualRule {
  return { incluir: true, exigirBase: true, glosaFallback: 'Asiento manual' };
}

export function defaultCashBookClosingRule(): CashBookClosingRule {
  return {
    incluirAC: true, incluirB: true, incluirD: true, tasaBbp: 4000, tasaDbp: 1000,
  };
}

export function sanitizeCashBookRule(raw: unknown, side: 'V' | 'C'): CashBookRule {
  const base = defaultCashBookRule(side);
  if (!raw || typeof raw !== 'object') return base;
  const source = raw as Record<string, unknown>;
  return {
    incluir: typeof source.incluir === 'boolean' ? source.incluir : base.incluir,
    sentido: source.sentido === 'ingreso' || source.sentido === 'egreso' ? source.sentido : base.sentido,
    tipoOperacion: source.tipoOperacion === 1 || source.tipoOperacion === 2 ? source.tipoOperacion : base.tipoOperacion,
    registro: source.registro === 'RV' || source.registro === 'RC' ? source.registro : base.registro,
    glosa: typeof source.glosa === 'string' && source.glosa.trim() !== '' ? source.glosa : base.glosa,
    baseMode: source.baseMode === 'prorrateada' || source.baseMode === 'pagado' || source.baseMode === 'cero'
      ? source.baseMode
      : base.baseMode,
  };
}

export function sanitizeCashBookManualRule(raw: unknown): CashBookManualRule {
  const base = defaultCashBookManualRule();
  if (!raw || typeof raw !== 'object') return base;
  const source = raw as Record<string, unknown>;
  return {
    incluir: typeof source.incluir === 'boolean' ? source.incluir : base.incluir,
    exigirBase: typeof source.exigirBase === 'boolean' ? source.exigirBase : base.exigirBase,
    glosaFallback: typeof source.glosaFallback === 'string' && source.glosaFallback.trim() !== ''
      ? source.glosaFallback
      : base.glosaFallback,
  };
}

export function sanitizeCashBookClosingRule(raw: unknown): CashBookClosingRule {
  const base = defaultCashBookClosingRule();
  if (!raw || typeof raw !== 'object') return base;
  const source = raw as Record<string, unknown>;
  const tasa = (value: unknown, fallback: number) => (
    Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 10000 ? value as number : fallback
  );
  return {
    incluirAC: typeof source.incluirAC === 'boolean' ? source.incluirAC : base.incluirAC,
    incluirB: typeof source.incluirB === 'boolean' ? source.incluirB : base.incluirB,
    incluirD: typeof source.incluirD === 'boolean' ? source.incluirD : base.incluirD,
    tasaBbp: tasa(source.tasaBbp, base.tasaBbp),
    tasaDbp: tasa(source.tasaDbp, base.tasaDbp),
  };
}

export function resolveCashBookVersion(
  versions: CashBookRulesVersion[] | undefined,
  periodKey: string,
): CashBookRulesVersion | null {
  if (!Array.isArray(versions)) return null;
  let best: CashBookRulesVersion | null = null;
  versions.forEach((version) => {
    if (!version || typeof version !== 'object') return;
    if (version.effectiveFrom !== null && version.effectiveFrom !== undefined
      && String(version.effectiveFrom) > String(periodKey)) return;
    if (!best || String(version.savedAt || '') >= String(best.savedAt || '')) best = version;
  });
  return best;
}

export function resolveCashBookRule(
  versions: CashBookRulesVersion[] | undefined,
  periodKey: string,
  doctype: number,
  side: 'V' | 'C',
): CashBookRule {
  const version = resolveCashBookVersion(versions, periodKey);
  const raw = version && version.byKey ? version.byKey[`${doctype}:${side}`] : null;
  return sanitizeCashBookRule(raw, side);
}

export function resolveCashBookManualRule(
  versions: CashBookRulesVersion[] | undefined,
  periodKey: string,
): CashBookManualRule {
  const version = resolveCashBookVersion(versions, periodKey);
  return sanitizeCashBookManualRule(version ? version.manual : null);
}

export function resolveCashBookClosingRule(
  versions: CashBookRulesVersion[] | undefined,
  periodKey: string,
): CashBookClosingRule {
  const version = resolveCashBookVersion(versions, periodKey);
  return sanitizeCashBookClosingRule(version ? version.closing : null);
}

export function expenseOtherTaxesAmount(snapshot: Snapshot, document: VcDocument): number {
  const posting = snapshot.journals.find(
    (journal) => journal.ownerId === document.ownerId && journal.vcDocumentId === document.id,
  );
  if (!posting) return 0;
  const accountByCode = new Map(
    snapshot.accounts
      .filter((account) => account.ownerId === document.ownerId)
      .map((account) => [account.code, account]),
  );
  const gross = snapshot.journalEntries
    .filter((entry) => entry.journalId === posting.id
      && (entry.componentName === 'plusOthTax' || entry.componentName.startsWith('plusOthTax:')))
    .filter((entry) => accountByCode.get(entry.accountCode)?.category === 'perdida')
    .reduce((sum, entry) => sum + (entry.debit !== 0 ? entry.debit : entry.credit), 0);
  const headroom = Math.max(0, document.total - (document.net + document.exempt));
  return Math.min(Math.max(0, gross), headroom, Math.max(0, document.plusOthTax));
}

export function cashBookClosingIncluded(rule: CashBookClosingRule, kind: ClosingAdjustmentKind): boolean {
  if (kind === 'a' || kind === 'c') return rule.incluirAC;
  if (kind === 'b') return rule.incluirB;
  if (kind === 'd') return rule.incluirD;
  return true;
}

export function cashBookRateLabel(bp: number): string {
  const pct = bp / 100;
  return Number.isInteger(pct) ? String(pct) : String(pct).replace('.', ',');
}

export function cashBookRuleKey(doctype: number, side: 'V' | 'C'): string {
  return `${doctype}:${side}`;
}

export interface CashBookMovement {
  correlative: number;
  operationType: 1 | 2;
  documentNumber: number | string;
  documentTypeName: string;
  rut: string;
  entityName: string;
  date: string;
  glosa: string;
  flowTotal: number;
  taxBase: number;
  taxBaseOverride: number | null;
  taxBaseUndetermined: boolean;
  journalId: number;
  entryId: number;
  accountCode: string;
  documentId: number;
  registro: 'RV' | 'RC';
  source: 'documento' | 'asiento';
}

export interface CashBookTotals {
  inflow: number;
  outflow: number;
  flowBalance: number;
  taxableInflow: number;
  taxableOutflow: number;
  taxableResult: number;
}

export type CashBookStatus = 'Conciliado' | 'Parcial' | 'Pendiente';

export interface CashBookControlRow {
  registro: 'RV' | 'RC';
  documentTypeName: string;
  rut: string;
  entityName: string;
  folio: number;
  total: number;
  paid: number;
  balance: number;
  status: CashBookStatus;
}

export const CLOSING_ADJUSTMENT_LABELS: Record<ClosingAdjustmentKind, string> = {
  a: 'Art. 21 no afecto inciso primero',
  b: 'Art. 21 afecto inciso primero',
  c: 'Art. 21 no gravado inciso segundo',
  d: 'Art. 21 inciso tercero',
};

export interface CashBookClosingRow {
  id: number;
  kind: ClosingAdjustmentKind;
  label: string;
  date: string;
  year: number;
  amount: number;
  repositionAmount: number;
  sourceEntryId: number;
  sourceJournalId: number;
  sourceDate: string;
  sourceGlosa: string;
  sourceFlowTotal: number;
}

export interface CashBookClosingSummary {
  adjustments: CashBookClosingRow[];
  repositionAC: number;
  base40: number;
  tax40: number;
  tasaBbp: number;
  tasaDbp: number;
}

export interface CashBookReport {
  movements: CashBookMovement[];
  totals: CashBookTotals;
  control: CashBookControlRow[];
  closing: CashBookClosingSummary;
}

function roundCash(value: number): number {
  return Number(value.toFixed(2));
}

function proratedCashBookBase(baseTotal: number, total: number, priorPaid: number, nextPaid: number): number {
  return total > 0
    ? Math.round((baseTotal * nextPaid) / total) - Math.round((baseTotal * priorPaid) / total)
    : 0;
}

export interface CashBookSimulationInput {
  net: number;
  exempt: number;
  vatRec: number;
  vatNoRec: number;
  plusOthTax: number;
  minusOthTax: number;
  paidNow: number;
  paidBefore: number;
  otherTaxAsExpense: boolean;
}

export interface CashBookSimulationResult {
  total: number;
  otherTaxExpense: number;
  proratableBase: number;
  paidAccumulated: number;
  percentBefore: number;
  percentAccumulated: number;
  flowTotal: number;
  taxBase: number;
  taxBaseUnsigned: number;
}

export function simulateCashBookRule(
  rule: CashBookRule,
  input: CashBookSimulationInput,
): CashBookSimulationResult {
  const total = roundCash(
    input.net + input.exempt + input.vatRec + input.vatNoRec + input.plusOthTax - input.minusOthTax,
  );
  const headroom = Math.max(0, total - (input.net + input.exempt));
  const otherTaxExpense = input.otherTaxAsExpense
    ? Math.min(Math.max(0, input.plusOthTax), headroom)
    : 0;
  const proratableBase = roundCash(input.net + input.exempt + otherTaxExpense);
  const paidBefore = Math.max(0, input.paidBefore);
  const paidNow = Math.max(0, input.paidNow);
  const paidAccumulated = paidBefore + paidNow;
  const percentBefore = total > 0 ? (paidBefore / total) * 100 : 0;
  const percentAccumulated = total > 0 ? (paidAccumulated / total) * 100 : 0;
  if (!rule.incluir) {
    return {
      total,
      otherTaxExpense,
      proratableBase,
      paidAccumulated,
      percentBefore,
      percentAccumulated,
      flowTotal: 0,
      taxBase: 0,
      taxBaseUnsigned: 0,
    };
  }
  const sign = rule.sentido === 'ingreso' ? 1 : -1;
  const taxBaseUnsigned = rule.baseMode === 'prorrateada'
    ? proratedCashBookBase(proratableBase, total, paidBefore, paidAccumulated)
    : (rule.baseMode === 'pagado' ? paidNow : 0);
  return {
    total,
    otherTaxExpense,
    proratableBase,
    paidAccumulated,
    percentBefore,
    percentAccumulated,
    flowTotal: roundCash(sign * paidNow),
    taxBase: roundCash(sign * taxBaseUnsigned),
    taxBaseUnsigned,
  };
}

export function cashBook(snapshot: Snapshot, year: number, month: number): CashBookReport {
  const owner = activeOwner(snapshot);
  const totals: CashBookTotals = {
    inflow: 0,
    outflow: 0,
    flowBalance: 0,
    taxableInflow: 0,
    taxableOutflow: 0,
    taxableResult: 0,
  };
  if (!owner) {
    return {
      movements: [],
      totals,
      control: [],
      closing: { adjustments: [], repositionAC: 0, base40: 0, tax40: 0, tasaBbp: 4000, tasaDbp: 1000 },
    };
  }

  const configured = Array.isArray(snapshot.settings.cashAccountCodes)
    ? snapshot.settings.cashAccountCodes
    : DEFAULT_CASH_ACCOUNT_CODES;
  const cashCodes = new Set(configured);
  const documents = new Map<number, VcDocument>();
  snapshot.documents.forEach((document) => {
    if (document.ownerId === owner.id) documents.set(document.id, document);
  });

  const ruleVersions = snapshot.settings.cashBookRules ?? [];
  const movements: CashBookMovement[] = [];
  const controlIds: number[] = [];
  const paidSoFar = new Map<number, number>();
  snapshot.journals
    .filter((item) => item.ownerId === owner.id && item.refDocPayed !== null)
    .filter((item) => item.date < `${year}-${String(month).padStart(2, '0')}-01`)
    .sort((left, right) => left.date.localeCompare(right.date) || left.id - right.id)
    .forEach((item) => {
      const doc = documents.get(Number(item.refDocPayed));
      const paidAmountJournal = item.totalDebit !== 0 ? item.totalDebit : item.totalCredit;
      const current = paidSoFar.get(Number(item.refDocPayed)) ?? 0;
      paidSoFar.set(Number(item.refDocPayed), doc ? Math.min(doc.total, current + paidAmountJournal) : current + paidAmountJournal);
    });

  snapshot.journals
    .filter((journal) => journal.ownerId === owner.id)
    .filter((journal) => (
      Number(journal.date.slice(0, 4)) === year && Number(journal.date.slice(5, 7)) === month
    ))
    .filter((journal) => (
      cashCodes.size > 0 &&
      snapshot.journalEntries.some(
        (entry) => entry.journalId === journal.id && cashCodes.has(entry.accountCode),
      )
    ))
    .sort((left, right) => left.date.localeCompare(right.date) || left.id - right.id)
    .forEach((journal) => {
      const document = journal.refDocPayed === null
        ? undefined
        : documents.get(Number(journal.refDocPayed));
      if (!document && journal.vcDocumentId) return;
      if (document) {
        const entity = snapshot.entities.find((item) => item.id === document.entityId);
        const rule = resolveCashBookRule(
          ruleVersions,
          journal.date.slice(0, 7),
          document.documentTypeId,
          document.typeVc,
        );
        const amount = journal.totalDebit !== 0 ? journal.totalDebit : journal.totalCredit;
        const baseTotal = document.net + document.exempt
          + (rule.baseMode === 'prorrateada' ? expenseOtherTaxesAmount(snapshot, document) : 0);
        const priorPaid = paidSoFar.get(document.id) ?? 0;
        const newPaid = priorPaid + amount;
        const taxablePart = rule.baseMode === 'prorrateada'
          ? proratedCashBookBase(baseTotal, document.total, priorPaid, newPaid)
          : (rule.baseMode === 'pagado' ? amount : 0);
        paidSoFar.set(document.id, newPaid >= document.total ? document.total : newPaid);
        if (!rule.incluir) return;
        const sign = rule.sentido === 'ingreso' ? 1 : -1;
        const flow = roundCash(sign * amount);
        const taxable = roundCash(sign * taxablePart);
        if (rule.sentido === 'ingreso') {
          totals.inflow += flow;
          totals.taxableInflow += taxable;
        } else {
          totals.outflow += flow;
          totals.taxableOutflow += taxable;
        }
        if (!controlIds.includes(document.id)) controlIds.push(document.id);
        movements.push({
          correlative: movements.length + 1,
          operationType: rule.tipoOperacion,
          documentNumber: document.folio,
          documentTypeName: documentTypeName(snapshot, document.documentTypeId),
          rut: entity?.rut ?? '',
          entityName: entity?.name ?? '',
          date: journal.date,
          glosa: rule.glosa,
          flowTotal: flow,
          taxBase: taxable,
          taxBaseOverride: null,
          taxBaseUndetermined: false,
          journalId: journal.id,
          entryId: 0,
          accountCode: '',
          documentId: document.id,
          registro: rule.registro,
          source: 'documento',
        });
        return;
      }
      const manualRule = resolveCashBookManualRule(ruleVersions, journal.date.slice(0, 7));
      if (!manualRule.incluir) return;
      const glosa = (journal.description ?? '').trim() || manualRule.glosaFallback;
      snapshot.journalEntries
        .filter((entry) => entry.journalId === journal.id && cashCodes.has(entry.accountCode))
        .sort((left, right) => left.id - right.id)
        .forEach((entry) => {
          const taxBaseOverride = entry.taxBaseOverride ?? null;
          const taxable = taxBaseOverride === null ? 0 : roundCash(taxBaseOverride);
          const base = {
            taxBase: taxable,
            taxBaseOverride,
            taxBaseUndetermined: taxBaseOverride === null && manualRule.exigirBase,
            journalId: journal.id,
            entryId: entry.id,
            accountCode: entry.accountCode,
            documentId: 0,
          };
          if (entry.debit !== 0) {
            const flow = roundCash(entry.debit);
            totals.inflow += flow;
            totals.taxableInflow += taxable;
            movements.push({
              correlative: movements.length + 1,
              operationType: 1,
              documentNumber: '.',
              documentTypeName: 'Asiento manual',
              rut: '.',
              entityName: '',
              date: journal.date,
              glosa,
              flowTotal: flow,
              ...base,
              registro: 'RV',
              source: 'asiento',
            });
          }
          if (entry.credit !== 0) {
            const flow = roundCash(-entry.credit);
            totals.outflow += flow;
            totals.taxableOutflow += taxable;
            movements.push({
              correlative: movements.length + 1,
              operationType: 2,
              documentNumber: '.',
              documentTypeName: 'Asiento manual',
              rut: '.',
              entityName: '',
              date: journal.date,
              glosa,
              flowTotal: flow,
              ...base,
              registro: 'RC',
              source: 'asiento',
            });
          }
        });
    });

  const control: CashBookControlRow[] = [];
  controlIds.forEach((id) => {
    const document = documents.get(id);
    if (!document) return;
    const entity = snapshot.entities.find((item) => item.id === document.entityId);
    const paid = roundCash(paidAmount(snapshot, document));
    const balance = roundCash(document.total - paid);
    control.push({
      registro: resolveCashBookRule(
        ruleVersions,
        `${year}-${String(month).padStart(2, '0')}`,
        document.documentTypeId,
        document.typeVc,
      ).registro,
      documentTypeName: documentTypeName(snapshot, document.documentTypeId),
      rut: entity?.rut ?? '',
      entityName: entity?.name ?? '',
      folio: document.folio,
      total: roundCash(document.total),
      paid,
      balance,
      status: balance === 0 ? 'Conciliado' : (paid > 0 ? 'Parcial' : 'Pendiente'),
    });
  });

  totals.inflow = roundCash(totals.inflow);
  totals.outflow = roundCash(totals.outflow);
  totals.taxableInflow = roundCash(totals.taxableInflow);
  totals.taxableOutflow = roundCash(totals.taxableOutflow);
  totals.flowBalance = roundCash(totals.inflow + totals.outflow);
  totals.taxableResult = roundCash(totals.taxableInflow + totals.taxableOutflow);

  const closingRule = resolveCashBookClosingRule(ruleVersions, `${year}-12`);
  const closingAdjustments: CashBookClosingRow[] = (month === 12 ? (snapshot.closingAdjustments ?? []) : [])
    .filter((item) => item.ownerId === owner.id && item.year === year && cashBookClosingIncluded(closingRule, item.kind))
    .sort((left, right) => left.date.localeCompare(right.date) || left.id - right.id)
    .map((item) => {
      const entry = snapshot.journalEntries.find((candidate) => candidate.id === item.sourceEntryId);
      const journal = entry
        ? snapshot.journals.find((candidate) => candidate.id === entry.journalId)
        : undefined;
      return {
        id: item.id,
        kind: item.kind,
        label: CLOSING_ADJUSTMENT_LABELS[item.kind],
        date: item.date,
        year: item.year,
        amount: roundCash(item.amount),
        repositionAmount: roundCash(-item.amount),
        sourceEntryId: item.sourceEntryId,
        sourceJournalId: journal?.id ?? 0,
        sourceDate: journal?.date ?? '',
        sourceGlosa: (journal?.description ?? '').trim() || 'Asiento manual',
        sourceFlowTotal: entry ? roundCash(entry.debit !== 0 ? entry.debit : -entry.credit) : 0,
      };
    });
  const repositionAC = roundCash(
    closingAdjustments
      .filter((item) => item.kind === 'a' || item.kind === 'c')
      .reduce((sum, item) => sum + item.repositionAmount, 0),
  );
  const base40 = roundCash(
    closingAdjustments
      .filter((item) => item.kind === 'b')
      .reduce((sum, item) => sum + item.repositionAmount, 0),
  );
  const closing: CashBookClosingSummary = {
    adjustments: closingAdjustments,
    repositionAC,
    base40,
    tax40: Math.round(base40 * (closingRule.tasaBbp / 10000)),
    tasaBbp: closingRule.tasaBbp,
    tasaDbp: closingRule.tasaDbp,
  };

  return { movements, totals, control, closing };
}
