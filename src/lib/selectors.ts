import { monthEnd } from './format';
import type {
  Account,
  Category,
  Journal,
  JournalEntry,
  Owner,
  Snapshot,
  VcDocument,
} from '../types/api';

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
  category: Category;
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

function categoryFor(snapshot: Snapshot, code: string): Category {
  const ownerId = snapshot.settings.activeOwnerId;
  const account = snapshot.accounts.find((item) => item.code === code && item.ownerId === ownerId);
  if (account) return account.category;
  const first = code.charAt(0);
  if (first === '1') return 'activo';
  if (first === '2') return 'pasivo';
  if (first === '3') return 'patrimonio';
  if (first === '4') return 'ganancia';
  return 'perdida';
}

export function taxBalance(snapshot: Snapshot, year: number, month: number): TaxBalanceRow[] {
  const owner = activeOwner(snapshot);
  if (!owner || year * 12 + month < owner.startYear * 12 + owner.startMonth) return [];
  const totals = new Map<string, { debit: number; credit: number; name: string }>();
  snapshot.journals
    .filter((journal) => journal.ownerId === owner.id && journal.year === year && Number(journal.date.slice(5, 7)) <= month)
    .forEach((journal) => {
      journalEntriesFor(snapshot, journal.id).forEach((entry) => {
        const current = totals.get(entry.accountCode) ?? {
          debit: 0,
          credit: 0,
          name: snapshot.accounts.find((item) => item.code === entry.accountCode)?.name ?? 'Cuenta Sin Nombre',
        };
        current.debit += entry.debit;
        current.credit += entry.credit;
        totals.set(entry.accountCode, current);
      });
    });

  return [...totals.entries()].map(([code, values]) => {
    const category = categoryFor(snapshot, code);
    const signed = category === 'activo' || category === 'perdida'
      ? values.debit - values.credit
      : values.credit - values.debit;
    const bucket = category === 'activo' && signed < 0 ? 'pasivo'
      : category === 'pasivo' && signed < 0 ? 'activo'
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
  journalId: number;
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

export interface CashBookReport {
  movements: CashBookMovement[];
  totals: CashBookTotals;
  control: CashBookControlRow[];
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
  if (!owner) return { movements: [], totals, control: [] };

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
          journalId: journal.id,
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
          if (entry.debit !== 0) {
            const flow = roundCash(entry.debit);
            totals.inflow += flow;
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
              taxBase: 0,
              journalId: journal.id,
              documentId: 0,
              registro: 'RV',
              source: 'asiento',
            });
          }
          if (entry.credit !== 0) {
            const flow = roundCash(-entry.credit);
            totals.outflow += flow;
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
              taxBase: 0,
              journalId: journal.id,
              documentId: 0,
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

  return { movements, totals, control };
}
