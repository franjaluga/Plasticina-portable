import { describe, expect, it } from 'vitest';
import {
  cashBook,
  cashBookDocumentTypeCatalogue,
  defaultCashBookRule,
  documentBookGroups,
  documentRows,
  filterDocuments,
  financialPositionNiif,
  financialRatios,
  ledgerRows,
  paidAmount,
  paymentsPending,
  pendingDocuments,
  simulateCashBookRule,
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
  return { id: doctype + 1000, doctype, name: nombre };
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
    imported: false,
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
  taxBaseOverride: number | null = null,
): JournalEntry {
  return { id, journalId, accountCode, componentName, debit, credit, taxBaseOverride };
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
    closingAdjustments: [],
    periods: [],
    templates: [],
    templateItems: [],
    settings: { workingYear: 2025, activeOwnerId: 1, cashAccountCodes: ['1010101'], niifEsfMapping: {}, niifErrFuncionMapping: {}, niifErrNaturalezaMapping: {} },
    ...cambios,
  };
}

function instantaneaRatios(conInventarios = true, conCostosFinancieros = true): Snapshot {
  const cuentas: Account[] = [
    { id: 1, ownerId: 1, code: '1010101', name: 'Caja', category: 'activo' },
    { id: 3, ownerId: 1, code: '1010401', name: 'Clientes', category: 'activo' },
    { id: 4, ownerId: 1, code: '1020801', name: 'Propiedades, planta y equipo', category: 'activo' },
    { id: 5, ownerId: 1, code: '2010201', name: 'Proveedores', category: 'pasivo' },
    { id: 6, ownerId: 1, code: '2010101', name: 'Banco', category: 'pasivo' },
    { id: 7, ownerId: 1, code: '3010100', name: 'Capital', category: 'patrimonio' },
    { id: 8, ownerId: 1, code: '4010110', name: 'Ventas', category: 'ganancia' },
    { id: 9, ownerId: 1, code: '4010210', name: 'Costo de ventas', category: 'perdida' },
    { id: 11, ownerId: 1, code: '4010701', name: 'Gastos de administración', category: 'perdida' },
  ];
  const niifEsfMapping: Record<string, string> = {
    '1': 'efectivo_equivalentes',
    '3': 'deudores_comerciales',
    '4': 'ppe',
    '5': 'acreedores_comerciales',
    '6': 'pasivos_financieros',
    '7': 'patrimonio',
  };
  const niifErrFuncionMapping: Record<string, string> = {
    '8': 'ingresos_ordinarios',
    '9': 'costo_ventas',
    '11': 'gastos_administracion',
  };
  if (conInventarios) {
    cuentas.push({ id: 2, ownerId: 1, code: '1010601', name: 'Inventarios', category: 'activo' });
    niifEsfMapping['2'] = 'inventarios';
  }
  if (conCostosFinancieros) {
    cuentas.push({ id: 10, ownerId: 1, code: '4012210', name: 'Costos financieros', category: 'perdida' });
    niifErrFuncionMapping['10'] = 'costos_financieros';
  }

  let siguiente = 1;
  const agregar = (code: string, debit: number, credit: number) => partida(siguiente++, 1, code, debit, credit);
  const entradas: JournalEntry[] = [
    agregar('1010101', 1000, 0),
    agregar('1010401', 600, 0),
    agregar('1020801', 2000, 0),
    agregar('2010201', 0, 500),
    agregar('2010101', 0, 300),
    agregar('3010100', 0, 2300),
    agregar('4010110', 0, 2000),
    agregar('4010210', 800, 0),
    agregar('4010701', 200, 0),
  ];
  if (conInventarios) entradas.push(agregar('1010601', 400, 0));
  if (conCostosFinancieros) entradas.push(agregar('4012210', 100, 0));

  return instantanea({
    accounts: cuentas,
    journals: [asiento(1, { date: '2025-12-31', year: 2025 })],
    journalEntries: entradas,
    settings: {
      workingYear: 2025,
      activeOwnerId: 1,
      cashAccountCodes: ['1010101'],
      niifEsfMapping,
      niifErrFuncionMapping,
      niifErrNaturalezaMapping: {},
    },
  });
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

  it('excluye los documentos pendientes de otras empresas', () => {
    const captura = instantanea({
      owners: [empresa(), empresa({ id: 2, rut: '66.666.666-6', name: 'Otra empresa' })],
      documents: [
        documento(1),
        documento(2, { ownerId: 2, folio: 2 }),
      ],
    });

    expect(pendingDocuments(captura).map((fila) => fila.id)).toEqual([1]);
  });

  it('limita el libro mayor a la empresa activa y filtra por el rango de fechas del asiento', () => {
    const captura = instantanea({
      owners: [empresa(), empresa({ id: 2, rut: '66.666.666-6', name: 'Otra empresa' })],
      accounts: [
        cuenta('1010101', 'activo', 'Caja'),
        { id: 2, ownerId: 2, code: '1010101', name: 'Caja otra empresa', category: 'activo' },
      ],
      documents: [documento(1, { yearRegister: 2025, monthRegister: 6, folio: 10 })],
      journals: [
        asiento(1, { ownerId: 1, vcDocumentId: 1, date: '2025-06-01', year: 2025 }),
        asiento(2, { ownerId: 2, date: '2025-06-15', year: 2025 }),
      ],
      journalEntries: [
        partida(1, 1, '1010101', 100, 0),
        partida(2, 2, '1010101', 999, 0),
      ],
    });

    const filas = ledgerRows(captura, '2025-06-01', '2025-06-30');
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({
      journalId: 1,
      date: '2025-06-01',
      accountName: 'Caja',
      balance: 100,
    });
    expect(ledgerRows(captura, '2025-07-01', '2025-07-31')).toEqual([]);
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

  it('resta las notas de crédito en los subtotales y totales del libro', () => {
    const captura = instantanea({
      documents: [
        documento(1, { documentTypeId: 33, net: 1000, vatRec: 190, total: 1190 }),
        documento(2, {
          documentTypeId: 61, folio: 2, net: 500, vatRec: 95, total: 595,
        }),
      ],
    });

    const libro = documentBookGroups(documentRows(captura));
    expect(libro.groups.map((grupo) => grupo.documentTypeId)).toEqual([33, 61]);
    expect(libro.groups[1].totals).toMatchObject({
      net: -500, vatRec: -95, total: -595,
    });
    expect(libro.totals).toMatchObject({
      net: 500, vatRec: 95, total: 595,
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

  it('clasifica el patrimonio acreedor en el pasivo del inventario y el deudor en el activo', () => {
    const captura = instantanea({
      accounts: [
        cuenta('1010101', 'activo', 'Caja'),
        cuenta('2010201', 'pasivo', 'Proveedores'),
        cuenta('3010100', 'patrimonio', 'CAPITAL'),
        cuenta('3020100', 'patrimonio', 'PERDIDAS ACUMULADAS'),
        cuenta('4010110', 'ganancia', 'Ventas'),
        cuenta('4010210', 'perdida', 'COSTO VENTAS AFECTAS'),
      ],
      journals: [asiento(1, { date: '2025-03-31' })],
      journalEntries: [
        partida(1, 1, '1010101', 1200, 0),
        partida(2, 1, '4010210', 300, 0),
        partida(3, 1, '2010201', 0, 300),
        partida(4, 1, '3010100', 0, 500),
        partida(5, 1, '4010110', 0, 700),
        partida(6, 1, '3020100', 50, 0),
        partida(7, 1, '1010101', 0, 50),
      ],
    });

    const saldo = taxBalance(captura, 2025, 3);
    const porCodigo = new Map(saldo.map((fila) => [fila.code, fila]));
    expect(porCodigo.get('3010100')).toMatchObject({
      category: 'patrimonio', balance: 500, asset: 0, liability: 500, loss: 0, profit: 0,
    });
    expect(porCodigo.get('3020100')).toMatchObject({
      category: 'patrimonio', balance: 50, asset: 50, liability: 0,
    });
    expect(saldo.reduce((sum, fila) => sum + fila.asset, 0)).toBe(1200);
    expect(saldo.reduce((sum, fila) => sum + fila.liability, 0)).toBe(800);
    expect(saldo.reduce((sum, fila) => sum + fila.loss, 0)).toBe(300);
    expect(saldo.reduce((sum, fila) => sum + fila.profit, 0)).toBe(700);
  });

  it('lleva al inventario el patrimonio por prefijo 3 aunque la categoría guardada sea otra', () => {
    const captura = instantanea({
      accounts: [
        cuenta('1010101', 'activo', 'Caja'),
        cuenta('2010201', 'pasivo', 'Proveedores'),
        cuenta('3010100', 'activo', 'CAPITAL'),
        cuenta('3020100', 'ganancia', 'PERDIDAS ACUMULADAS'),
        cuenta('4010110', 'ganancia', 'Ventas'),
        cuenta('4010210', 'perdida', 'COSTO VENTAS AFECTAS'),
      ],
      journals: [asiento(1, { date: '2025-03-31' })],
      journalEntries: [
        partida(1, 1, '1010101', 1200, 0),
        partida(2, 1, '4010210', 300, 0),
        partida(3, 1, '2010201', 0, 300),
        partida(4, 1, '3010100', 0, 500),
        partida(5, 1, '4010110', 0, 700),
        partida(6, 1, '3020100', 50, 0),
        partida(7, 1, '1010101', 0, 50),
      ],
    });

    const saldo = taxBalance(captura, 2025, 3);
    const porCodigo = new Map(saldo.map((fila) => [fila.code, fila]));
    expect(porCodigo.get('3010100')).toMatchObject({
      category: 'patrimonio', balance: 500, asset: 0, liability: 500, loss: 0, profit: 0,
    });
    expect(porCodigo.get('3020100')).toMatchObject({
      category: 'patrimonio', balance: 50, asset: 50, liability: 0, loss: 0, profit: 0,
    });
    expect(saldo.reduce((sum, fila) => sum + fila.asset, 0)).toBe(1200);
    expect(saldo.reduce((sum, fila) => sum + fila.liability, 0)).toBe(800);
    expect(saldo.reduce((sum, fila) => sum + fila.loss, 0)).toBe(300);
    expect(saldo.reduce((sum, fila) => sum + fila.profit, 0)).toBe(700);
  });

  it('voltea los saldos contrarios a la naturaleza en pasivo, ganancia y pérdida', () => {
    const captura = instantanea({
      accounts: [
        cuenta('2010201', 'pasivo', 'Proveedores'),
        cuenta('4010110', 'ganancia', 'Ventas'),
        cuenta('4010210', 'perdida', 'COSTO VENTAS AFECTAS'),
      ],
      journals: [asiento(1, { date: '2025-03-31' })],
      journalEntries: [
        partida(1, 1, '2010201', 80, 0),
        partida(2, 1, '4010110', 30, 0),
        partida(3, 1, '4010210', 0, 20),
      ],
    });

    const saldo = taxBalance(captura, 2025, 3);
    expect(saldo.find((fila) => fila.code === '2010201')).toMatchObject({ asset: 80, liability: 0 });
    expect(saldo.find((fila) => fila.code === '4010110')).toMatchObject({ loss: 30, profit: 0 });
    expect(saldo.find((fila) => fila.code === '4010210')).toMatchObject({ loss: 0, profit: 20 });
  });

  it('usa el nombre y la categoría de la empresa activa cuando otra empresa comparte el código', () => {
    const captura = instantanea({
      owners: [empresa(), empresa({ id: 2, rut: '66.666.666-6', name: 'Otra empresa' })],
      accounts: [
        { id: 99, ownerId: 2, code: '1010101', name: 'Caja de otra empresa', category: 'pasivo' },
        cuenta('1010101', 'activo', 'Caja activa'),
      ],
      journals: [asiento(1, { date: '2025-03-31' })],
      journalEntries: [partida(1, 1, '1010101', 100, 0)],
    });

    expect(taxBalance(captura, 2025, 3)[0]).toMatchObject({
      name: 'Caja activa', category: 'activo', asset: 100, liability: 0,
    });
  });

  it('no adivina ganancia o pérdida para un código 4xxxx sin cuenta de la empresa activa', () => {
    const captura = instantanea({
      accounts: [cuenta('1010101', 'activo', 'Caja')],
      journals: [asiento(1, { date: '2025-03-31' })],
      journalEntries: [partida(1, 1, '4010210', 300, 0)],
    });

    const fila = taxBalance(captura, 2025, 3)[0];
    expect(fila).toMatchObject({ balance: 300, asset: 0, liability: 0, loss: 0, profit: 0 });
    expect(fila.category).toBeNull();
  });

  it('mantiene el patrimonio fuera de los pasivos corrientes en la posición financiera NIIF', () => {
    const captura = instantanea({
      accounts: [
        { id: 1, ownerId: 1, code: '1010101', name: 'Caja', category: 'activo' },
        { id: 2, ownerId: 1, code: '3010100', name: 'CAPITAL', category: 'patrimonio' },
        { id: 3, ownerId: 1, code: '2010201', name: 'Proveedores', category: 'pasivo' },
      ],
      journals: [asiento(1, { date: '2025-03-31' })],
      journalEntries: [
        partida(1, 1, '1010101', 800, 0),
        partida(2, 1, '3010100', 0, 500),
        partida(3, 1, '2010201', 0, 300),
      ],
      settings: {
        workingYear: 2025, activeOwnerId: 1, cashAccountCodes: ['1010101'],
        niifEsfMapping: { '1': 'efectivo_equivalentes', '2': 'patrimonio', '3': 'acreedores_comerciales' },
        niifErrFuncionMapping: {}, niifErrNaturalezaMapping: {},
      },
    });

    const reporte = financialPositionNiif(captura, 2025, 3);
    expect(reporte.patrimonioBase).toBe(500);
    expect(reporte.totalPasivosCorrientes).toBe(300);
    expect(reporte.unclassified).toEqual([]);
  });

  it('nete las cuentas de activo con saldo acreedor dentro del activo en NIIF', () => {
    const captura = instantanea({
      accounts: [
        { id: 1, ownerId: 1, code: '1010101', name: 'Caja', category: 'activo' },
        { id: 2, ownerId: 1, code: '1010401', name: 'Clientes', category: 'activo' },
      ],
      journals: [asiento(1, { date: '2025-03-31' })],
      journalEntries: [
        partida(1, 1, '1010101', 800, 0),
        partida(2, 1, '1010401', 0, 50),
      ],
      settings: {
        workingYear: 2025, activeOwnerId: 1, cashAccountCodes: ['1010101'],
        niifEsfMapping: { '1': 'efectivo_equivalentes', '2': 'deudores_comerciales' },
        niifErrFuncionMapping: {}, niifErrNaturalezaMapping: {},
      },
    });

    const reporte = financialPositionNiif(captura, 2025, 3);
    expect(reporte.totalActivosCorrientes).toBe(750);
    expect(reporte.totalPasivosCorrientes).toBe(0);
    const deudores = reporte.sections
      .find((section) => section.key === 'activo_corriente')!
      .lines.find((line) => line.classificationId === 'deudores_comerciales');
    expect(deudores?.amount).toBe(-50);
  });

  it('calcula los ratios financieros con su fuente y periodo por input', () => {
    const reporte = financialRatios(instantaneaRatios(), 2025, 12);
    const porId = new Map(reporte.ratios.map((ratio) => [ratio.id, ratio.value]));

    expect(reporte.diasPeriodo).toBe(365);
    expect(reporte.ratios).toHaveLength(20);
    expect(porId.get('razon_corriente')).toBeCloseTo(2.5);
    expect(porId.get('prueba_acida')).toBeCloseTo(2);
    expect(porId.get('razon_efectivo')).toBeCloseTo(1.25);
    expect(porId.get('capital_trabajo_neto')).toBe(1200);
    expect(porId.get('endeudamiento_total')).toBeCloseTo(0.2);
    expect(porId.get('deuda_patrimonio')).toBeCloseTo(0.25);
    expect(porId.get('concentracion_corriente')).toBeCloseTo(1);
    expect(porId.get('rotacion_cxc')).toBeCloseTo(2000 / 600, 3);
    expect(porId.get('dias_cobro')).toBeCloseTo(109.5);
    expect(porId.get('rotacion_inventarios')).toBeCloseTo(2);
    expect(porId.get('dias_inventario')).toBeCloseTo(182.5);
    expect(porId.get('rotacion_cxp')).toBeCloseTo(1.6);
    expect(porId.get('dias_pago')).toBeCloseTo(228.125, 3);
    expect(porId.get('rotacion_activos')).toBeCloseTo(0.5);
    expect(porId.get('margen_bruto')).toBeCloseTo(0.6);
    expect(porId.get('margen_antes_impuesto')).toBeCloseTo(0.45);
    expect(porId.get('margen_neto')).toBeCloseTo(0.45);
    expect(porId.get('roa')).toBeCloseTo(0.225);
    expect(porId.get('roe')).toBeCloseTo(900 / 3200, 3);
    expect(porId.get('cobertura_intereses')).toBeCloseTo(10);

    const razonCorriente = reporte.ratios.find((ratio) => ratio.id === 'razon_corriente')!;
    expect(razonCorriente.inputs).toEqual([
      expect.objectContaining({
        id: 'activo_corriente',
        amount: 2000,
        source: 'Estado de situación financiera NIIF Pyme, sección Activos corrientes, al 31/12/2025',
      }),
      expect.objectContaining({ id: 'pasivo_corriente', amount: 800 }),
    ]);
    const pruebaAcida = reporte.ratios.find((ratio) => ratio.id === 'prueba_acida')!;
    expect(pruebaAcida.inputs.find((item) => item.id === 'inventarios')).toMatchObject({
      amount: 400,
      source: 'Estado de situación financiera NIIF Pyme, clasificación Inventarios, al 31/12/2025',
    });
    const margenBruto = reporte.ratios.find((ratio) => ratio.id === 'margen_bruto')!;
    expect(margenBruto.inputs.find((item) => item.id === 'ingresos_ordinarios')).toMatchObject({
      amount: 2000,
      source: 'Estado de resultados por función NIIF Pyme, Ingresos de actividades ordinarias, del 01/01/2025 al 31/12/2025',
    });
    const reemplazoDe = (id: string) => reporte.ratios.find((ratio) => ratio.id === id)!.reemplazo;
    expect(reemplazoDe('razon_corriente')).toBe('$2.000 ÷ $800');
    expect(reemplazoDe('prueba_acida')).toBe('($2.000 − $400) ÷ $800');
    expect(reemplazoDe('capital_trabajo_neto')).toBe('$2.000 − $800');
    expect(reemplazoDe('dias_cobro')).toBe('365 × $600 ÷ $2.000');
    expect(reemplazoDe('cobertura_intereses')).toBe('($900 + $100 − $0) ÷ $100');
    reporte.ratios.forEach((ratio) => expect(ratio.reemplazo).not.toContain('{'));
    reporte.ratios.forEach((ratio) => {
      expect(ratio.inputs.length).toBeGreaterThan(0);
      ratio.inputs.forEach((item) => expect(item.source).toContain('2025'));
    });
  });

  it('deja en sin datos los ratios con denominador cero', () => {
    const reporte = financialRatios(instantaneaRatios(false, false), 2025, 12);
    const porId = new Map(reporte.ratios.map((ratio) => [ratio.id, ratio.value]));

    expect(porId.get('rotacion_inventarios')).toBeNull();
    expect(porId.get('cobertura_intereses')).toBeNull();
    expect(porId.get('razon_corriente')).toBeCloseTo(2);
    const cobertura = reporte.ratios.find((ratio) => ratio.id === 'cobertura_intereses')!;
    expect(cobertura.inputs.find((item) => item.id === 'costos_financieros')).toMatchObject({
      amount: 0,
      source: 'Estado de resultados por función NIIF Pyme, Costos financieros, del 01/01/2025 al 31/12/2025',
    });
    expect(cobertura.reemplazo).toContain('÷ $0');
    expect(reporte.ratios.find((ratio) => ratio.id === 'rotacion_inventarios')!.reemplazo).toBe('$800 ÷ $0');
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

  it('excluye las notas de crédito de los pagos pendientes', () => {
    const captura = instantanea({
      documents: [
        documento(1, { folio: 1, total: 1000 }),
        documento(2, { folio: 2, documentTypeId: 61, total: 500 }),
      ],
      journals: [
        asiento(1, { vcDocumentId: 1 }),
        asiento(2, { vcDocumentId: 2, entryNumber: 2 }),
      ],
    });

    expect(paymentsPending(captura).map((fila) => fila.folio)).toEqual([1]);
  });

  it('genera el libro de caja con movimientos, totales y control de documentos', () => {
    const captura = instantanea({
      settings: { workingYear: 2025, activeOwnerId: 1, cashAccountCodes: ['1010101'], niifEsfMapping: {}, niifErrFuncionMapping: {}, niifErrNaturalezaMapping: {} },
      documents: [
        documento(1, { folio: 1, net: 1000, total: 1190 }),
        documento(2, { folio: 2, typeVc: 'C', net: 500, exempt: 0, total: 500 }),
      ],
      journals: [
        asiento(1, { refDocPayed: 1, date: '2025-06-20', totalDebit: 1190, totalCredit: 1190 }),
        asiento(2, { refDocPayed: 2, date: '2025-06-21', totalDebit: 500, totalCredit: 500 }),
        asiento(3, { refDocPayed: 1, date: '2025-07-01', totalDebit: 1, totalCredit: 1 }),
      ],
      journalEntries: [
        partida(1, 1, '1010101', 1190, 0, 'bank'),
        partida(2, 1, '1010401', 0, 1190, 'total'),
        partida(3, 2, '1010101', 0, 500, 'bank'),
        partida(4, 2, '2010201', 500, 0, 'total'),
        partida(5, 3, '1010101', 1, 0, 'bank'),
      ],
    });

    const libro = cashBook(captura, 2025, 6);
    expect(libro.movements).toHaveLength(2);
    expect(libro.movements[0]).toMatchObject({
      correlative: 1, operationType: 1, documentNumber: 1, flowTotal: 1190, taxBase: 1000, registro: 'RV',
    });
    expect(libro.movements[1]).toMatchObject({
      correlative: 2, operationType: 2, documentNumber: 2, flowTotal: -500, taxBase: -500, registro: 'RC',
    });
    expect(libro.totals).toEqual({
      inflow: 1190,
      outflow: -500,
      flowBalance: 690,
      taxableInflow: 1000,
      taxableOutflow: -500,
      taxableResult: 500,
    });
    expect(libro.control.map((fila) => fila.status)).toEqual(['Conciliado', 'Conciliado']);

    const sinCuentas = cashBook(
      { ...captura, settings: { ...captura.settings, cashAccountCodes: [] } },
      2025,
      6,
    );
    expect(sinCuentas.movements).toHaveLength(0);
  });

  it('prorratea la base imponible excluyendo el IVA en documentos mixtos', () => {
    const captura = instantanea({
      documents: [
        documento(1, { folio: 1, net: 100, exempt: 50, vatRec: 19, total: 169 }),
      ],
      journals: [
        asiento(1, { refDocPayed: 1, date: '2025-06-20', totalDebit: 30, totalCredit: 30 }),
        asiento(2, { refDocPayed: 1, date: '2025-06-21', totalDebit: 139, totalCredit: 139 }),
      ],
      journalEntries: [
        partida(1, 1, '1010101', 30, 0, 'bank'),
        partida(2, 1, '1010401', 0, 30, 'total'),
        partida(3, 2, '1010101', 139, 0, 'bank'),
        partida(4, 2, '1010401', 0, 139, 'total'),
      ],
    });

    const libro = cashBook(captura, 2025, 6);
    expect(libro.movements).toHaveLength(2);
    expect(libro.movements[0]).toMatchObject({ flowTotal: 30, taxBase: 27, registro: 'RV' });
    expect(libro.movements[1]).toMatchObject({ flowTotal: 139, taxBase: 123, registro: 'RV' });
    expect(libro.totals).toMatchObject({
      inflow: 169,
      taxableInflow: 150,
      taxableOutflow: 0,
      taxableResult: 150,
    });
  });

  it('prorratea otros impuestos solo si en el devengo fueron a gasto', () => {
    const cuentas = [
      cuenta('1010101', 'activo', 'Caja'),
      cuenta('1010810', 'activo', 'ILA activo'),
      cuenta('4010810', 'perdida', 'ILA gasto'),
      cuenta('1010401', 'activo', 'Clientes'),
    ];
    const build = (
      taxAccount: string,
      withPosting = true,
      extra?: { account: string; amount: number; code: string },
    ) => instantanea({
      accounts: cuentas,
      documents: [documento(1, {
        folio: 1,
        net: 100,
        exempt: 50,
        vatRec: 19,
        plusOthTax: extra ? 51 : 31,
        total: extra ? 220 : 200,
      })],
      journals: [
        ...(withPosting
          ? [asiento(10, { vcDocumentId: 1, date: '2025-06-10', totalDebit: extra ? 220 : 200, totalCredit: extra ? 220 : 200 })]
          : []),
        asiento(1, { refDocPayed: 1, date: '2025-06-20', totalDebit: 100, totalCredit: 100 }),
      ],
      journalEntries: [
        ...(withPosting
          ? [
            partida(20, 10, '1010401', 100, 0, 'net'),
            partida(21, 10, taxAccount, 31, 0, 'plusOthTax:24'),
            ...(extra ? [partida(22, 10, extra.account, extra.amount, 0, `plusOthTax:${extra.code}`)] : []),
          ]
          : []),
        partida(1, 1, '1010101', 100, 0, 'bank'),
        partida(2, 1, '1010401', 0, 100, 'total'),
      ],
    });

    expect(cashBook(build('4010810'), 2025, 6).movements[0]).toMatchObject({ taxBase: 91 });
    expect(cashBook(build('1010810'), 2025, 6).movements[0]).toMatchObject({ taxBase: 75 });
    expect(cashBook(build('4010810', true, { account: '1010810', amount: 20, code: '27' }), 2025, 6).movements[0])
      .toMatchObject({ taxBase: 82 });
    expect(cashBook(build('4010810', false), 2025, 6).movements[0]).toMatchObject({ taxBase: 75 });
  });

  it('los impuestos retenidos solo reducen el denominador del prorrateo', () => {
    const captura = instantanea({
      documents: [documento(1, {
        folio: 1, net: 1000, exempt: 0, vatRec: 190, plusOthTax: 0, minusOthTax: 90, total: 1100,
      })],
      journals: [
        asiento(1, { refDocPayed: 1, date: '2025-06-20', totalDebit: 550, totalCredit: 550 }),
      ],
      journalEntries: [
        partida(1, 1, '1010101', 550, 0, 'bank'),
        partida(2, 1, '1010401', 0, 550, 'total'),
      ],
    });

    const libro = cashBook(captura, 2025, 6);
    expect(libro.movements[0]).toMatchObject({ flowTotal: 550, taxBase: 500 });
  });

  it('pasa la base imponible 1:1 en un documento exento puro', () => {
    const captura = instantanea({
      documents: [
        documento(1, { folio: 1, net: 0, exempt: 100, vatRec: 0, total: 100 }),
      ],
      journals: [
        asiento(1, { refDocPayed: 1, date: '2025-06-20', totalDebit: 10, totalCredit: 10 }),
      ],
      journalEntries: [
        partida(1, 1, '1010101', 10, 0, 'bank'),
        partida(2, 1, '1010401', 0, 10, 'total'),
      ],
    });

    const libro = cashBook(captura, 2025, 6);
    expect(libro.movements[0]).toMatchObject({ flowTotal: 10, taxBase: 10, registro: 'RV' });
    expect(libro.totals).toMatchObject({ inflow: 10, taxableInflow: 10 });
  });

  it('usa la base definida en asientos manuales y marca los no determinados', () => {
    const captura = instantanea({
      settings: { workingYear: 2025, activeOwnerId: 1, cashAccountCodes: ['1010101'], niifEsfMapping: {}, niifErrFuncionMapping: {}, niifErrNaturalezaMapping: {} },
      documents: [],
      journals: [
        asiento(1, { date: '2025-06-05', description: 'Pago gasto' }),
        asiento(2, { date: '2025-06-06', description: 'Cobro cliente' }),
      ],
      journalEntries: [
        partida(1, 1, '1010101', 0, 1190, 'manual', -1000),
        partida(2, 1, '4010905', 1190, 0),
        partida(3, 2, '1010101', 500, 0),
        partida(4, 2, '3010100', 0, 500),
      ],
    });

    const libro = cashBook(captura, 2025, 6);
    expect(libro.movements[0]).toMatchObject({
      entryId: 1, accountCode: '1010101', taxBase: -1000, taxBaseOverride: -1000, taxBaseUndetermined: false,
    });
    expect(libro.movements[1]).toMatchObject({
      entryId: 3, taxBase: 0, taxBaseOverride: null, taxBaseUndetermined: true,
    });
    expect(libro.totals).toMatchObject({
      inflow: 500,
      outflow: -1190,
      flowBalance: -690,
      taxableInflow: 0,
      taxableOutflow: -1000,
      taxableResult: -1000,
    });
  });

  it('resume los ajustes al cierre art. 21 del ejercicio sin tocar los totales de flujo', () => {
    const captura = instantanea({
      settings: { workingYear: 2025, activeOwnerId: 1, cashAccountCodes: ['1010101'], niifEsfMapping: {}, niifErrFuncionMapping: {}, niifErrNaturalezaMapping: {} },
      documents: [],
      journals: [
        asiento(1, { date: '2025-06-05', description: 'Pago gasto' }),
        asiento(2, { date: '2025-07-05', description: 'Otro gasto' }),
      ],
      journalEntries: [
        partida(1, 1, '1010101', 0, 5000, 'manual', -5000),
        partida(2, 1, '50101', 5000, 0),
        partida(3, 2, '1010101', 0, 3000, 'manual', -3000),
        partida(4, 2, '50101', 3000, 0),
      ],
      closingAdjustments: [
        { id: 1, ownerId: 1, sourceEntryId: 1, year: 2025, date: '2025-12-31', kind: 'a', amount: -5000 },
        { id: 2, ownerId: 1, sourceEntryId: 3, year: 2025, date: '2025-12-31', kind: 'c', amount: -1000 },
        { id: 3, ownerId: 1, sourceEntryId: 1, year: 2025, date: '2025-12-31', kind: 'b', amount: -3000 },
        { id: 4, ownerId: 1, sourceEntryId: 3, year: 2025, date: '2025-12-31', kind: 'd', amount: -2000 },
        { id: 5, ownerId: 1, sourceEntryId: 1, year: 2024, date: '2024-12-31', kind: 'b', amount: -9999 },
      ],
    });

    const libro = cashBook(captura, 2025, 12);
    expect(libro.closing.adjustments).toHaveLength(4);
    expect(libro.closing.adjustments[0]).toMatchObject({
      kind: 'a',
      label: 'Art. 21 no afecto inciso primero',
      amount: -5000,
      repositionAmount: 5000,
      sourceGlosa: 'Pago gasto',
      sourceFlowTotal: -5000,
    });
    expect(libro.closing.repositionAC).toBe(6000);
    expect(libro.closing.base40).toBe(3000);
    expect(libro.closing.tax40).toBe(1200);
    expect(libro.closing.adjustments.find((item) => item.kind === 'd')?.repositionAmount).toBe(2000);
    expect(libro.totals.taxableInflow).toBe(0);
    expect(libro.totals.taxableOutflow).toBe(0);
  });

  it('excluye el tipo 52 del catálogo de documentos del 14D', () => {
    const captura = instantanea({
      documentTypes: [tipoDocumento(33, 'Factura Electrónica'), tipoDocumento(52, 'Guía de Despacho')],
      documents: [documento(1, { documentTypeId: 52 })],
    });
    const codigos = cashBookDocumentTypeCatalogue(captura).map((item) => item.doctype);
    expect(codigos).toContain(33);
    expect(codigos).not.toContain(52);
  });

  it('aplica reglas personalizadas por tipo de documento y lado', () => {
    const captura = instantanea({
      settings: {
        workingYear: 2025,
        activeOwnerId: 1,
        cashAccountCodes: ['1010101'],
        niifEsfMapping: {},
        niifErrFuncionMapping: {},
        niifErrNaturalezaMapping: {},
        cashBookRules: [{
          effectiveFrom: null,
          savedAt: '2025-06-01T00:00:00.000Z',
          byKey: {
            '33:V': {
              ...defaultCashBookRule('V'),
              sentido: 'egreso',
              tipoOperacion: 2,
              registro: 'RC',
              glosa: 'Reversa personalizada',
              baseMode: 'pagado',
            },
            '33:C': { ...defaultCashBookRule('C'), incluir: false },
          },
          manual: { incluir: true, exigirBase: true, glosaFallback: 'Asiento manual' },
          closing: { incluirAC: true, incluirB: true, incluirD: true, tasaBbp: 4000, tasaDbp: 1000 },
        }],
      },
      documents: [
        documento(1, { folio: 1, net: 1000, total: 1190 }),
        documento(2, { folio: 2, typeVc: 'C', net: 500, exempt: 0, total: 500 }),
      ],
      journals: [
        asiento(1, { refDocPayed: 1, date: '2025-06-20', totalDebit: 1190, totalCredit: 1190 }),
        asiento(2, { refDocPayed: 2, date: '2025-06-21', totalDebit: 500, totalCredit: 500 }),
      ],
      journalEntries: [
        partida(1, 1, '1010101', 1190, 0, 'bank'),
        partida(2, 1, '1010401', 0, 1190, 'total'),
        partida(3, 2, '1010101', 0, 500, 'bank'),
        partida(4, 2, '2010201', 500, 0, 'total'),
      ],
    });

    const libro = cashBook(captura, 2025, 6);
    expect(libro.movements).toHaveLength(1);
    expect(libro.movements[0]).toMatchObject({
      operationType: 2,
      documentNumber: 1,
      glosa: 'Reversa personalizada',
      flowTotal: -1190,
      taxBase: -1190,
      registro: 'RC',
    });
    expect(libro.totals).toMatchObject({ inflow: 0, outflow: -1190, taxableOutflow: -1190 });
    expect(libro.control).toHaveLength(1);
    expect(libro.control[0].registro).toBe('RC');
  });

  it('respeta la vigencia de una versión de reglas y excluye siempre el devengo', () => {
    const base = instantanea({
      documents: [documento(1, { folio: 1, net: 1000, total: 1190 })],
      journals: [
        asiento(1, { refDocPayed: 1, date: '2025-06-20', totalDebit: 595, totalCredit: 595 }),
        asiento(2, { refDocPayed: 1, date: '2025-07-20', totalDebit: 595, totalCredit: 595 }),
      ],
      journalEntries: [
        partida(1, 1, '1010101', 595, 0, 'bank'),
        partida(2, 1, '1010401', 0, 595, 'total'),
        partida(3, 2, '1010101', 595, 0, 'bank'),
        partida(4, 2, '1010401', 0, 595, 'total'),
      ],
    });
    const conVigencia: Snapshot = {
      ...base,
      settings: {
        ...base.settings,
        cashBookRules: [{
          effectiveFrom: '2025-07',
          savedAt: '2025-06-15T00:00:00.000Z',
          byKey: { '33:V': { ...defaultCashBookRule('V'), incluir: false } },
          manual: { incluir: true, exigirBase: true, glosaFallback: 'Asiento manual' },
          closing: { incluirAC: true, incluirB: true, incluirD: true, tasaBbp: 4000, tasaDbp: 1000 },
        }],
      },
    };
    expect(cashBook(conVigencia, 2025, 6).movements).toHaveLength(1);
    expect(cashBook(conVigencia, 2025, 7).movements).toHaveLength(0);

    const devengo = instantanea({
      documents: [documento(1, { folio: 7, net: 1000, total: 1190 })],
      journals: [
        asiento(1, { vcDocumentId: 1, date: '2025-06-10', totalDebit: 1190, totalCredit: 1190 }),
      ],
      journalEntries: [
        partida(1, 1, '1010401', 1190, 0, 'total'),
        partida(2, 1, '4010110', 0, 1190, 'total'),
      ],
    });
    expect(cashBook(devengo, 2025, 6).movements).toHaveLength(0);
  });

  it('aplica reglas de asientos manuales y de ajustes al cierre', () => {
    const captura = instantanea({
      settings: {
        workingYear: 2025,
        activeOwnerId: 1,
        cashAccountCodes: ['1010101'],
        niifEsfMapping: {},
        niifErrFuncionMapping: {},
        niifErrNaturalezaMapping: {},
        cashBookRules: [{
          effectiveFrom: null,
          savedAt: '2025-06-01T00:00:00.000Z',
          byKey: {},
          manual: { incluir: true, exigirBase: false, glosaFallback: 'Movimiento interno' },
          closing: { incluirAC: false, incluirB: true, incluirD: true, tasaBbp: 1000, tasaDbp: 500 },
        }],
      },
      documents: [],
      journals: [
        asiento(1, { date: '2025-06-05', description: '' }),
      ],
      journalEntries: [
        partida(1, 1, '1010101', 0, 5000, 'manual', null),
        partida(2, 1, '50101', 5000, 0),
      ],
      closingAdjustments: [
        { id: 1, ownerId: 1, sourceEntryId: 1, year: 2025, date: '2025-12-31', kind: 'a', amount: -5000 },
        { id: 2, ownerId: 1, sourceEntryId: 1, year: 2025, date: '2025-12-31', kind: 'b', amount: -3000 },
      ],
    });

    const libro = cashBook(captura, 2025, 6);
    expect(libro.movements).toHaveLength(1);
    expect(libro.movements[0]).toMatchObject({
      glosa: 'Movimiento interno',
      taxBaseUndetermined: false,
    });

    const diciembre = cashBook(captura, 2025, 12);
    expect(diciembre.closing.adjustments.map((item) => item.kind)).toEqual(['b']);
    expect(diciembre.closing.repositionAC).toBe(0);
    expect(diciembre.closing.base40).toBe(3000);
    expect(diciembre.closing.tax40).toBe(300);
    expect(diciembre.closing.tasaDbp).toBe(500);
  });

  it('incluye asientos sin documento, aperturas y transferencias entre cuentas de efectivo', () => {
    const captura = instantanea({
      settings: { workingYear: 2025, activeOwnerId: 1, cashAccountCodes: ['1010101', '1010102'], niifEsfMapping: {}, niifErrFuncionMapping: {}, niifErrNaturalezaMapping: {} },
      documents: [],
      journals: [
        asiento(1, { date: '2025-06-02', description: 'Apertura', totalDebit: 1000, totalCredit: 1000 }),
        asiento(2, { date: '2025-06-03', description: 'Gasto directo', totalDebit: 300, totalCredit: 300 }),
        asiento(3, { date: '2025-06-04', description: 'Transferencia', totalDebit: 200, totalCredit: 200 }),
      ],
      journalEntries: [
        partida(1, 1, '1010101', 1000, 0, 'manual'),
        partida(2, 1, '3010100', 0, 1000, 'manual'),
        partida(3, 2, '50101', 300, 0, 'manual'),
        partida(4, 2, '1010101', 0, 300, 'manual'),
        partida(5, 3, '1010101', 200, 0, 'manual'),
        partida(6, 3, '1010102', 0, 200, 'manual'),
      ],
    });

    const libro = cashBook(captura, 2025, 6);
    expect(libro.movements).toHaveLength(4);
    expect(libro.movements.every((fila) => fila.source === 'asiento')).toBe(true);
    expect(libro.movements.map((fila) => fila.flowTotal)).toEqual([1000, -300, 200, -200]);
    expect(libro.movements.map((fila) => fila.documentTypeName)).toEqual([
      'Asiento manual', 'Asiento manual', 'Asiento manual', 'Asiento manual',
    ]);
    expect(libro.movements.map((fila) => fila.documentNumber)).toEqual([
      '.', '.', '.', '.',
    ]);
    expect(libro.movements.map((fila) => fila.rut)).toEqual([
      '.', '.', '.', '.',
    ]);
    expect(libro.movements.every((fila) => fila.taxBase === 0)).toBe(true);
    expect(libro.control).toHaveLength(0);
    expect(libro.totals).toEqual({
      inflow: 1200,
      outflow: -500,
      flowBalance: 700,
      taxableInflow: 0,
      taxableOutflow: 0,
      taxableResult: 0,
    });
  });

  it('simula una regla del 14D: prorrateada a gasto vs. a activo y pago parcial', () => {
    const compra = {
      net: 100000, exempt: 0, vatRec: 19000, vatNoRec: 0,
      plusOthTax: 5000, minusOthTax: 0, paidNow: 62000, paidBefore: 0,
    };
    const gasto = simulateCashBookRule(defaultCashBookRule('C'), { ...compra, otherTaxAsExpense: true });
    expect(gasto).toMatchObject({
      total: 124000, otherTaxExpense: 5000, proratableBase: 105000,
      flowTotal: -62000, taxBase: -52500, taxBaseUnsigned: 52500,
      percentBefore: 0, percentAccumulated: 50,
    });
    const activo = simulateCashBookRule(defaultCashBookRule('C'), { ...compra, otherTaxAsExpense: false });
    expect(activo).toMatchObject({
      total: 124000, otherTaxExpense: 0, proratableBase: 100000, taxBase: -50000,
    });
  });

  it('simula una regla del 14D: pagado, cero, excluir, acumulado y retenidos', () => {
    const base = {
      net: 100000, exempt: 0, vatRec: 19000, vatNoRec: 0,
      plusOthTax: 5000, minusOthTax: 0, paidNow: 62000, paidBefore: 0, otherTaxAsExpense: true,
    };
    expect(simulateCashBookRule(
      { ...defaultCashBookRule('C'), baseMode: 'pagado' }, base,
    )).toMatchObject({ taxBaseUnsigned: 62000, taxBase: -62000 });
    expect(simulateCashBookRule(
      { ...defaultCashBookRule('C'), baseMode: 'cero' }, base,
    )).toMatchObject({ taxBaseUnsigned: 0, taxBase: 0, flowTotal: -62000 });
    expect(simulateCashBookRule(
      { ...defaultCashBookRule('C'), incluir: false }, base,
    )).toMatchObject({ taxBase: 0, flowTotal: 0, proratableBase: 105000 });
    expect(simulateCashBookRule(defaultCashBookRule('C'), {
      ...base, paidNow: 31000, paidBefore: 31000,
    })).toMatchObject({
      paidAccumulated: 62000, percentBefore: 25, percentAccumulated: 50, taxBase: -26250,
    });
    expect(simulateCashBookRule(defaultCashBookRule('C'), {
      net: 100000, exempt: 0, vatRec: 19000, vatNoRec: 0,
      plusOthTax: 0, minusOthTax: 9000, paidNow: 110000, paidBefore: 0, otherTaxAsExpense: false,
    })).toMatchObject({ total: 110000, proratableBase: 100000, taxBase: -100000 });
    expect(simulateCashBookRule(defaultCashBookRule('V'), {
      net: 100000, exempt: 0, vatRec: 0, vatNoRec: 0,
      plusOthTax: 5000, minusOthTax: 4000, paidNow: 101000, paidBefore: 0, otherTaxAsExpense: true,
    })).toMatchObject({ total: 101000, otherTaxExpense: 1000, taxBase: 101000 });
  });

  it('el simulador del 14D calza con el movimiento real cuando el otro impuesto va a gasto', () => {
    const captura = instantanea({
      accounts: [cuenta('1010101', 'activo', 'Caja'), cuenta('50101', 'perdida', 'Gasto')],
      documents: [documento(1, {
        typeVc: 'C', net: 100000, exempt: 0, vatRec: 19000, plusOthTax: 5000, total: 124000,
      })],
      journals: [
        asiento(1, { vcDocumentId: 1, date: '2025-06-10' }),
        asiento(2, { refDocPayed: 1, date: '2025-06-20', totalDebit: 62000, totalCredit: 62000 }),
      ],
      journalEntries: [
        partida(1, 1, '50101', 5000, 0, 'plusOthTax'),
        partida(2, 2, '1010101', 62000, 0, 'bank'),
        partida(3, 2, '2010201', 0, 62000, 'total'),
      ],
    });
    const movimiento = cashBook(captura, 2025, 6).movements[0];
    const simulado = simulateCashBookRule(defaultCashBookRule('C'), {
      net: 100000, exempt: 0, vatRec: 19000, vatNoRec: 0,
      plusOthTax: 5000, minusOthTax: 0, paidNow: 62000, paidBefore: 0, otherTaxAsExpense: true,
    });
    expect(movimiento).toMatchObject({ flowTotal: -62000, taxBase: -52500 });
    expect(simulado.flowTotal).toBe(movimiento.flowTotal);
    expect(simulado.taxBase).toBe(movimiento.taxBase);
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
