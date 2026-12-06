import { monthEnd } from './format';
import type {
  Account,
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
    };
  });
}

const BOOK_AMOUNT_KEYS = ['net', 'exempt', 'vatRec', 'vatNoRec', 'plusOthTax', 'minusOthTax', 'total'] as const;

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
          group.totals[key] += row[key];
          totals[key] += row[key];
        });
      });
      roundBookTotals(group.totals);
      return group;
    });

  return { groups: ordered, totals: roundBookTotals(totals) };
}

export function pendingDocuments(snapshot: Snapshot): DocumentRow[] {
  const owner = activeOwner(snapshot);
  const since = owner ? owner.startYear * 12 + owner.startMonth : 0;
  return documentRows(snapshot)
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

export function ledgerRows(snapshot: Snapshot, year: number, month: number, accountCode?: string): LedgerRow[] {
  let running = 0;
  return snapshot.journalEntries
    .filter((entry) => entry.accountCode === (accountCode ?? entry.accountCode))
    .flatMap((entry) => {
      const journal = snapshot.journals.find((item) => item.id === entry.journalId);
      if (!journal || journal.year !== year) return [];
      if (month && Number(journal.date.slice(5, 7)) !== month) return [];
      running += entry.debit - entry.credit;
      const account = snapshot.accounts.find((item) => item.code === entry.accountCode);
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
        balance: running,
      }];
    });
}

function categoryFor(account: Account | undefined, code: string): Category | null {
  if (account) return account.category;
  const first = code.charAt(0);
  if (first === '1') return 'activo';
  if (first === '2') return 'pasivo';
  if (first === '3') return 'patrimonio';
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
  patrimonio: 'Patrimonio',
};

function niifGroupOf(code: string, _category: Category | null, bucket: 'activo' | 'pasivo' | 'patrimonio'): NiifEsfSection['key'] {
  if (bucket === 'patrimonio') return 'patrimonio';
  const prefix3 = code.slice(0, 3);
  if (bucket === 'activo') return prefix3 === '102' ? 'activo_no_corriente' : 'activo_corriente';
  return prefix3 === '202' ? 'pasivo_no_corriente' : 'pasivo_corriente';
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
    const costo = v('costo_ventas');
    const gananciaBruta = Number((ingresos - costo).toFixed(2));
    const otrosIngresos = v('otros_ingresos_funcion');
    const admin = v('gastos_administracion');
    const ventas = v('gastos_ventas');
    const ingFin = v('ingresos_financieros');
    const costFin = v('costos_financieros');
    const reajuste = v('resultado_reajuste');
    const antesImp = Number((gananciaBruta + otrosIngresos - admin - ventas + ingFin - costFin + reajuste).toFixed(2));
    const impuesto = v('impuesto_ganancias');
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
    const materias = v('materias_primas');
    const depreciacion = v('depreciacion_amortizacion');
    const beneficios = v('beneficios_empleados');
    const otrosGastos = v('otros_gastos_naturaleza');
    const otrasPerdidas = v('otras_perdidas');
    const operacionales = Number((ingresos + otrosIngresos - materias - depreciacion - beneficios - otrosGastos - otrasPerdidas).toFixed(2));
    const costFin = v('costos_financieros');
    const difCambio = v('diferencia_cambio');
    const antesImp = Number((operacionales - costFin + difCambio).toFixed(2));
    const impuesto = v('impuesto_ganancias');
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
    const bucket: 'activo' | 'pasivo' | 'patrimonio' | null = row.category === 'patrimonio' ? 'patrimonio'
      : row.asset > 0 ? 'activo'
      : row.liability > 0 ? 'pasivo'
      : null;
    if (!bucket) return;
    const amount = row.category === 'patrimonio'
      ? row.liability - row.asset
      : row.asset > 0 ? row.asset : row.liability;
    if (!amount) return;
    const account = owner
      ? snapshot.accounts.find((item) => item.ownerId === owner.id && item.code === row.code)
      : snapshot.accounts.find((item) => item.code === row.code);
    const classificationId = account ? mapping[String(account.id)] : undefined;
    if (!classificationId) {
      unclassified.push({ code: row.code, name: row.name, amount, bucket });
      return;
    }
    const group = niifGroupOf(row.code, row.category, bucket);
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

export const DEFAULT_CASH_ACCOUNT_CODES = ['1010101', '1010102', '1010103'];

export interface CashBookMovement {
  correlative: number;
  operationType: 1 | 2;
  documentNumber: number;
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
      closing: { adjustments: [], repositionAC: 0, base40: 0, tax40: 0 },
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

  const movements: CashBookMovement[] = [];
  const controlIds: number[] = [];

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
      if (document) {
        const entity = snapshot.entities.find((item) => item.id === document.entityId);
        const sale = document.typeVc === 'V';
        const amount = journal.totalDebit !== 0 ? journal.totalDebit : journal.totalCredit;
        const base = roundCash(document.net + document.exempt);
        const flow = roundCash(sale ? amount : -amount);
        const taxable = roundCash(sale ? base : -base);
        if (sale) {
          totals.inflow += flow;
          totals.taxableInflow += taxable;
        } else {
          totals.outflow += flow;
          totals.taxableOutflow += taxable;
        }
        if (!controlIds.includes(document.id)) controlIds.push(document.id);
        movements.push({
          correlative: movements.length + 1,
          operationType: sale ? 1 : 2,
          documentNumber: document.folio,
          documentTypeName: documentTypeName(snapshot, document.documentTypeId),
          rut: entity?.rut ?? '',
          entityName: entity?.name ?? '',
          date: journal.date,
          glosa: sale ? 'Cobro a clientes' : 'Pago a Proveedores',
          flowTotal: flow,
          taxBase: taxable,
          taxBaseOverride: null,
          taxBaseUndetermined: false,
          journalId: journal.id,
          entryId: 0,
          accountCode: '',
          documentId: document.id,
          registro: sale ? 'RV' : 'RC',
          source: 'documento',
        });
        return;
      }
      const glosa = (journal.description ?? '').trim() || 'Asiento manual';
      snapshot.journalEntries
        .filter((entry) => entry.journalId === journal.id && cashCodes.has(entry.accountCode))
        .sort((left, right) => left.id - right.id)
        .forEach((entry) => {
          const taxBaseOverride = entry.taxBaseOverride ?? null;
          const taxable = taxBaseOverride === null ? 0 : roundCash(taxBaseOverride);
          const base = {
            taxBase: taxable,
            taxBaseOverride,
            taxBaseUndetermined: taxBaseOverride === null,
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
              documentNumber: journal.entryNumber,
              documentTypeName: 'Asiento manual',
              rut: '',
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
              documentNumber: journal.entryNumber,
              documentTypeName: 'Asiento manual',
              rut: '',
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
      registro: document.typeVc === 'V' ? 'RV' : 'RC',
      documentTypeName: documentTypeName(snapshot, document.documentTypeId),
      rut: entity?.rut ?? '',
      entityName: entity?.name ?? '',
      folio: document.folio,
      total: roundCash(document.total),
      paid,
      balance,
      status: Math.abs(balance) < 0.01 ? 'Conciliado' : (paid > 0 ? 'Parcial' : 'Pendiente'),
    });
  });

  totals.inflow = roundCash(totals.inflow);
  totals.outflow = roundCash(totals.outflow);
  totals.taxableInflow = roundCash(totals.taxableInflow);
  totals.taxableOutflow = roundCash(totals.taxableOutflow);
  totals.flowBalance = roundCash(totals.inflow + totals.outflow);
  totals.taxableResult = roundCash(totals.taxableInflow + totals.taxableOutflow);

  const closingAdjustments: CashBookClosingRow[] = (snapshot.closingAdjustments ?? [])
    .filter((item) => item.ownerId === owner.id && item.year === year)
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
    tax40: roundCash(base40 * 0.4),
  };

  return { movements, totals, control, closing };
}
