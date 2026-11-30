import { describe, expect, it } from 'vitest';
import {
  documentBookGroups,
  documentRows,
  filterDocuments,
  paidAmount,
  paymentsPending,
  pendingDocuments,
  systemJournals,
  taxBalance,
} from '../src/lib/selectors';
import {
  currentYear,
  date as formatearFecha,
  monthEnd,
  monthName,
  monthOptions,
  money,
  number,
  today,
  yearOptions,
} from '../src/lib/format';
import type {
  Account,
  Category,
  DocumentType,
  Entity,
  Journal,
  JournalEntry,
  Owner,
  Snapshot,
  VcDocument,
} from '../src/types/api';

function empresa(cambios: Partial<Owner> = {}): Owner {
  return {
    id: 1,
    rut: '55.555.555-5',
    name: 'Empresa de prueba',
    isActive: true,
    accountPlanType: 'standard_pyme',
    startMonth: 1,
    startYear: 2025,
    ...cambios,
  };
}

function cuenta(codigo: string, categoria: Category, nombre = codigo): Account {
  return { id: 1, ownerId: 1, code: codigo, name: nombre, category: categoria };
}

function entidad(id: number, rut: string, nombre: string): Entity {
  return { id, rut, name: nombre };
}

function tipoDocumento(doctype: number, nombre: string): DocumentType {
  return { id: doctype, doctype, name: nombre };
}

function documento(id: number, cambios: Partial<VcDocument> = {}): VcDocument {
  return {
    id,
    ownerId: 1,
    monthRegister: 6,
    yearRegister: 2025,
    typeVc: 'V',
    entityId: 1,
    documentTypeId: 33,
    folio: id,
    date: '2025-06-15',
    rutRef: null,
    folioRef: null,
    tdRef: null,
    dateCentralize: null,
    net: 1000,
    exempt: 0,
    vatRec: 190,
    vatNoRec: 0,
    plusOthTax: 0,
    minusOthTax: 0,
    total: 1190,
    ...cambios,
  };
}

function asiento(id: number, cambios: Partial<Journal> = {}): Journal {
  return {
    id,
    ownerId: 1,
    vcDocumentId: null,
    refDocPayed: null,
    year: 2025,
    entryNumber: id,
    date: '2025-06-30',
    description: 'Asiento de prueba',
    totalDebit: 0,
    totalCredit: 0,
    isBalanced: true,
    ...cambios,
  };
}

function partida(
  id: number,
  journalId: number,
  accountCode: string,
  debit = 0,
  credit = 0,
  componentName = 'manual',
): JournalEntry {
  return { id, journalId, accountCode, componentName, debit, credit };
}

function instantanea(cambios: Partial<Snapshot> = {}): Snapshot {
  return {
    owners: [empresa()],
    accounts: [cuenta('1010101', 'activo', 'Caja')],
    entities: [entidad(1, '11.111.111-1', 'Cliente Uno')],
    documentTypes: [
      tipoDocumento(33, 'Factura Electrónica'),
      tipoDocumento(39, 'Boleta Electrónica'),
    ],
    documents: [],
    journals: [],
    journalEntries: [],
    templates: [],
    templateItems: [],
    settings: { workingYear: 2025, activeOwnerId: 1 },
    ...cambios,
  };
}

describe('selectores de documentos y contabilidad', () => {
  it('devuelve únicamente los documentos pendientes del periodo de la empresa activa', () => {
    const captura = instantanea({
      documents: [
        documento(1),
        documento(2, { folio: 2 }),
        documento(3, { folio: 3, yearRegister: 2024, monthRegister: 12 }),
        documento(4, { folio: 4 }),
      ],
      journals: [asiento(1, { vcDocumentId: 1 })],
    });

    const pendientes = pendingDocuments(captura);
    expect(pendientes.map((fila) => fila.id)).toEqual([2, 4]);
    expect(pendientes[0]).toMatchObject({
      entityName: 'Cliente Uno',
      entityRut: '11.111.111-1',
      documentTypeName: 'Factura Electrónica',
      posted: false,
    });
    expect(documentRows(captura)[0].posted).toBe(true);
    expect(filterDocuments(pendientes, { rut: '11.111', documentTypeId: '33', folio: '2' })
      .map((fila) => fila.id)).toEqual([2]);
  });

  it('agrupa el libro por tipo de documento, ordena por fecha y calcula subtotales', () => {
    const captura = instantanea({
      documents: [
        documento(1, {
          folio: 3, documentTypeId: 39, date: '2025-06-20',
          net: 500, exempt: 100, vatRec: 95, plusOthTax: 10, minusOthTax: 5, total: 700,
        }),
        documento(2, { folio: 2, documentTypeId: 33, date: '2025-06-10' }),
        documento(3, { folio: 1, documentTypeId: 33, date: '2025-06-05', net: 2000, vatRec: 380, total: 2380 }),
        documento(4, { folio: 4, documentTypeId: 39, date: '2025-06-01', net: 300, vatRec: 57, total: 357 }),
      ],
    });

    const libro = documentBookGroups(documentRows(captura));
    expect(libro.groups.map((grupo) => grupo.documentTypeId)).toEqual([33, 39]);
    expect(libro.groups[0]).toMatchObject({ documentTypeName: 'Factura Electrónica' });
    expect(libro.groups[0].rows.map((fila) => fila.folio)).toEqual([1, 2]);
    expect(libro.groups[0].totals).toMatchObject({ net: 3000, vatRec: 570, total: 3570 });
    expect(libro.groups[1].rows.map((fila) => fila.folio)).toEqual([4, 3]);
    expect(libro.groups[1].totals).toMatchObject({
      net: 800, exempt: 100, vatRec: 152, plusOthTax: 10, minusOthTax: 5, total: 1057,
    });
    expect(libro.totals).toMatchObject({
      net: 3800, exempt: 100, vatRec: 722, plusOthTax: 10, minusOthTax: 5, total: 4627,
    });
  });

  it('compone las fechas efectivas y los datos de los asientos del sistema', () => {
    const captura = instantanea({
      documents: [
        documento(1, { yearRegister: 2025, monthRegister: 2, folio: 10, folioRef: 9 }),
        documento(2, {
          yearRegister: 0, monthRegister: 0, documentTypeId: 39,
          folio: 11, dateCentralize: '2025-04-10',
        }),
      ],
      journals: [
        asiento(1, { date: '2025-01-15' }),
        asiento(2, { date: '2025-01-01', vcDocumentId: 1 }),
        asiento(3, { date: '2025-01-01', vcDocumentId: 2 }),
      ],
    });

    const filas = systemJournals(captura);
    expect(filas.map((fila) => fila.effectiveDate)).toEqual([
      '2025-01-15', '2025-02-28', '2025-04-30',
    ]);
    expect(filas[0]).toMatchObject({ hasDocument: false, entityName: '', documentTypeName: '' });
    expect(filas[1]).toMatchObject({
      hasDocument: true,
      entityName: 'Cliente Uno',
      entityRut: '11.111.111-1',
      documentTypeName: 'Factura Electrónica',
      folio: 10,
      folioRef: 9,
    });
    expect(filas[2]).toMatchObject({ folio: 11, documentTypeName: 'Boleta Electrónica' });
  });

  it('arma el balance tributario acumulado hasta el mes solicitado', () => {
    const captura = instantanea({
      accounts: [
        cuenta('1010101', 'activo', 'Caja'),
        cuenta('2010201', 'pasivo', 'Proveedores'),
        cuenta('4010110', 'ganancia', 'Ventas'),
        cuenta('4011021', 'perdida', 'IVA no recuperable'),
      ],
      journals: [
        asiento(1, { date: '2025-02-28' }),
        asiento(2, { date: '2025-03-31', entryNumber: 2 }),
      ],
      journalEntries: [
        partida(1, 1, '1010101', 1000, 0),
        partida(2, 1, '4010110', 0, 1000),
        partida(3, 2, '4011021', 300, 0),
        partida(4, 2, '2010201', 0, 300),
      ],
    });

    const saldo = taxBalance(captura, 2025, 3);
    expect(saldo.map((fila) => fila.code)).toEqual([
      '1010101', '2010201', '4010110', '4011021',
    ]);
    expect(saldo[0]).toMatchObject({ name: 'Caja', balance: 1000, asset: 1000, liability: 0 });
    expect(saldo[1]).toMatchObject({ balance: 300, liability: 300 });
    expect(saldo[2]).toMatchObject({ balance: 1000, profit: 1000 });
    expect(saldo[3]).toMatchObject({ balance: 300, loss: 300 });
    expect(taxBalance(captura, 2025, 2).map((fila) => fila.code)).toEqual([
      '1010101', '4010110',
    ]);
    expect(taxBalance(captura, 2024, 12)).toEqual([]);
  });

  it('traslada un saldo acreedor de una cuenta de activo al pasivo', () => {
    const captura = instantanea({
      accounts: [cuenta('1010401', 'activo', 'Clientes')],
      journals: [asiento(1, { date: '2025-03-31' })],
      journalEntries: [partida(1, 1, '1010401', 0, 50)],
    });

    expect(taxBalance(captura, 2025, 3)[0]).toMatchObject({
      code: '1010401', category: 'activo', balance: 50, asset: 0, liability: 50,
    });
  });

  it('calcula los pagos pendientes descontando los abonos registrados', () => {
    const captura = instantanea({
      documents: [
        documento(1, { folio: 1, total: 1000 }),
        documento(2, { folio: 2, typeVc: 'C', total: 500 }),
        documento(3, { folio: 3, total: 100 }),
        documento(4, { folio: 4 }),
      ],
      journals: [
        asiento(1, { vcDocumentId: 1 }),
        asiento(2, { vcDocumentId: 2, entryNumber: 2 }),
        asiento(3, { vcDocumentId: 3, entryNumber: 3 }),
        asiento(4, { refDocPayed: 1, entryNumber: 4 }),
        asiento(5, { refDocPayed: 2, entryNumber: 5 }),
        asiento(6, { refDocPayed: 3, entryNumber: 6 }),
      ],
      journalEntries: [
        partida(1, 4, '1010401', 0, 400, 'total'),
        partida(2, 5, '2010201', 200, 0, 'total'),
        partida(3, 6, '1010401', 0, 100, 'total'),
      ],
    });

    const pendientes = paymentsPending(captura);
    expect(pendientes.map((fila) => fila.folio)).toEqual([1, 2]);
    expect(pendientes[0]).toMatchObject({ paid: 400, balance: 600 });
    expect(pendientes[1]).toMatchObject({ paid: 200, balance: 300 });
    expect(paidAmount(captura, captura.documents[2])).toBe(100);
  });

  it('da forma a meses, años, montos y fechas', () => {
    expect(monthName(1)).toBe('enero');
    expect(monthName(13)).toBe('');
    expect(monthOptions()).toHaveLength(12);
    expect(monthOptions()[0]).toEqual({ value: 1, label: 'enero' });
    expect(yearOptions(2024, 2026)).toEqual([
      { value: 2024, label: '2024' },
      { value: 2025, label: '2025' },
      { value: 2026, label: '2026' },
    ]);
    expect(number(1234.5, 1)).toBe('1.234,5');
    expect(number(null)).toBe('0');
    expect(money(1234)).toBe('$1.234');
    expect(formatearFecha('2025-03-09')).toBe('09/03/2025');
    expect(formatearFecha(null)).toBe('');
    expect(monthEnd(2024, 2)).toBe('2024-02-29');
    expect(monthEnd(2025, 2)).toBe('2025-02-28');
    expect(today()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(currentYear()).toBe(Number(today().slice(0, 4)));
  });
});
