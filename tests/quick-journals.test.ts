import { createRequire } from 'node:module';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Snapshot } from '../src/types/api';

type Servicio = {
  [nombre: string]: (payload?: any) => any;
};

const requireDesdeAqui = createRequire(import.meta.url);
const { createDatabase } = requireDesdeAqui('../electron/db/connection.cjs') as {
  createDatabase: (ruta?: string) => unknown;
};
const { createService } = requireDesdeAqui('../electron/db/service.cjs') as {
  createService: (db: unknown) => Servicio;
};

const SLUG = 'iva-monthly';

describe('asientos rápidos de IVA', () => {
  let servicio: Servicio;
  let snapshot: Snapshot;
  let year: number;

  beforeEach(() => {
    servicio = createService(createDatabase(':memory:'));
    snapshot = servicio.getSnapshot() as Snapshot;
    year = snapshot.settings.workingYear;
  });

  function crearDocumento(options: {
    typeVc: 'V' | 'C';
    folio: number;
    month: number;
    net: number;
    vat: number;
  }): number {
    const entityName = options.typeVc === 'V' ? 'Cliente Prueba' : 'Proveedor Prueba';
    const rut = options.typeVc === 'V' ? '11111111-1' : '22222222-2';
    const created = servicio.createDocument({
      monthRegister: options.month,
      yearRegister: year,
      typeVc: options.typeVc,
      rut,
      entityName,
      documentTypeId: 33,
      folio: options.folio,
      date: `${year}-${String(options.month).padStart(2, '0')}-10`,
      net: options.net,
      exempt: 0,
      vatRec: options.vat,
      vatNoRec: 0,
      plusOthTax: 0,
      minusOthTax: 0,
      total: options.net + options.vat,
    }) as Snapshot;
    return created.documents.find((document) => document.folio === options.folio)!.id;
  }

  function contabilizar(id: number, typeVc: 'V' | 'C'): void {
    servicio.postDocument({ id, netAccount: typeVc === 'V' ? '4010110' : '4010210' });
  }

  function runs(): NonNullable<Snapshot['quickJournalRuns']> {
    return (servicio.getSnapshot() as Snapshot).quickJournalRuns ?? [];
  }

  it('guarda y normaliza la UTM mensual entera por año', () => {
    const guardado = servicio.setUtmYear({
      year,
      values: {
        1: 65000,
        2: '65100',
        3: ' ',
      },
    }) as Snapshot;

    expect(guardado.settings.utmValues?.[`utm_${year}_01`]).toBe('65000');
    expect(guardado.settings.utmValues?.[`utm_${year}_02`]).toBe('65100');
    expect(guardado.settings.utmValues?.[`utm_${year}_03`]).toBeUndefined();
    expect(() => servicio.setUtmYear({ year, values: { 1: 'abc' } })).toThrow(/entero positivo/);
    expect(() => servicio.setUtmYear({ year, values: { 1: '65000.50' } })).toThrow(/entero positivo/);
    expect(() => servicio.setUtmYear({ year, values: { 1: '65000,5' } })).toThrow(/entero positivo/);
  });

  it('crea el asiento mensual y determina pago o remanente', () => {
    const venta = crearDocumento({ typeVc: 'V', folio: 1, month: 1, net: 100000, vat: 19000 });
    contabilizar(venta, 'V');
    const compra = crearDocumento({ typeVc: 'C', folio: 2, month: 1, net: 50000, vat: 9500 });
    contabilizar(compra, 'C');

    const conAsiento = servicio.createQuickJournal({ slug: SLUG, year, month: 1 }) as Snapshot;
    expect(conAsiento.quickJournalRuns).toHaveLength(1);
    const run = conAsiento.quickJournalRuns![0];
    expect(run).toMatchObject({
      ivaDebito: 19000,
      ivaCredito: 9500,
      resultKind: 'pago',
      resultAmount: 9500,
    });
    const lineas = conAsiento.journalEntries.filter((entry) => entry.journalId === run.journalId);
    expect(lineas).toEqual(expect.arrayContaining([
      expect.objectContaining({ accountCode: '2010920', debit: 19000, credit: 0 }),
      expect.objectContaining({ accountCode: '1010802', debit: 0, credit: 9500 }),
      expect.objectContaining({ accountCode: '2010230', debit: 0, credit: 9500 }),
    ]));
    const journal = conAsiento.journals.find((item) => item.id === run.journalId)!;
    expect(journal.totalDebit).toBe(journal.totalCredit);
  });

  it('reajusta el remanente anterior con la UTM del mes de declaración', () => {
    servicio.setUtmYear({ year, values: { 2: '100', 3: '110' } });
    const compra = crearDocumento({ typeVc: 'C', folio: 1, month: 1, net: 100000, vat: 19000 });
    contabilizar(compra, 'C');
    servicio.createQuickJournal({ slug: SLUG, year, month: 1 });

    const preview = servicio.previewQuickJournal({ slug: SLUG, year, month: 2 });
    expect(preview).toMatchObject({
      previousRemanente: 19000,
      utmPrevious: '100',
      utmCurrent: '110',
      remanenteApplied: 20900,
      reajuste: 1900,
      blocked: false,
      canGenerate: true,
    });

    const conAsiento = servicio.createQuickJournal({ slug: SLUG, year, month: 2 }) as Snapshot;
    const febrero = conAsiento.quickJournalRuns!.find((run) => run.month === 2)!;
    expect(febrero).toMatchObject({
      previousRemanente: 19000,
      remanenteApplied: 20900,
      reajuste: 1900,
      resultKind: 'remanente',
      resultAmount: 20900,
    });
    const lineas = conAsiento.journalEntries.filter((entry) => entry.journalId === febrero.journalId);
    expect(lineas).toEqual(expect.arrayContaining([
      expect.objectContaining({ accountCode: '1010803', debit: 1900, credit: 0 }),
      expect.objectContaining({ accountCode: '4012501', debit: 0, credit: 1900 }),
    ]));
  });

  it('registra un reajuste negativo cuando la UTM disminuye', () => {
    servicio.setUtmYear({ year, values: { 2: '110', 3: '100' } });
    const compra = crearDocumento({ typeVc: 'C', folio: 1, month: 1, net: 100000, vat: 19000 });
    contabilizar(compra, 'C');
    servicio.createQuickJournal({ slug: SLUG, year, month: 1 });

    const conAsiento = servicio.createQuickJournal({ slug: SLUG, year, month: 2 }) as Snapshot;
    const febrero = conAsiento.quickJournalRuns!.find((run) => run.month === 2)!;
    expect(febrero).toMatchObject({
      remanenteApplied: 17273,
      reajuste: -1727,
      resultKind: 'remanente',
      resultAmount: 17273,
    });
    const lineas = conAsiento.journalEntries.filter((entry) => entry.journalId === febrero.journalId);
    expect(lineas).toEqual(expect.arrayContaining([
      expect.objectContaining({ accountCode: '4012501', debit: 1727, credit: 0 }),
      expect.objectContaining({ accountCode: '1010803', debit: 0, credit: 1727 }),
    ]));
  });

  it('bloquea el mes si falta el asiento anterior o la UTM requerida', () => {
    servicio.setUtmYear({ year, values: {} });
    const compra = crearDocumento({ typeVc: 'C', folio: 1, month: 1, net: 100000, vat: 19000 });
    contabilizar(compra, 'C');

    expect(() => servicio.createQuickJournal({ slug: SLUG, year, month: 2 }))
      .toThrow(/Primero genera el asiento de IVA de Enero/);

    servicio.createQuickJournal({ slug: SLUG, year, month: 1 });
    const preview = servicio.previewQuickJournal({ slug: SLUG, year, month: 2 });
    expect(preview).toMatchObject({ blocked: true, missingUtm: true, canGenerate: false });
    expect(() => servicio.createQuickJournal({ slug: SLUG, year, month: 2 }))
      .toThrow(/Falta configurar la UTM/);
  });

  it('marca desincronizado un asiento cuando cambian sus documentos y permite regenerarlo', () => {
    const compra = crearDocumento({ typeVc: 'C', folio: 1, month: 1, net: 100000, vat: 19000 });
    contabilizar(compra, 'C');
    servicio.createQuickJournal({ slug: SLUG, year, month: 1 });

    const extra = crearDocumento({ typeVc: 'C', folio: 2, month: 1, net: 20000, vat: 3800 });
    contabilizar(extra, 'C');

    const overview = servicio.quickJournalOverview({ slug: SLUG, year });
    const enero = overview.months.find((month: { month: number }) => month.month === 1);
    expect(enero).toMatchObject({ status: 'desincronizado', stale: true, pendingCount: 1 });

    const run = runs()[0];
    const regenerado = servicio.regenerateQuickJournal({ id: run.id }) as Snapshot;
    expect(regenerado.quickJournalRuns![0]).toMatchObject({ ivaCredito: 22800, resultKind: 'remanente' });
    const despues = servicio.quickJournalOverview({ slug: SLUG, year });
    expect(despues.months.find((month: { month: number }) => month.month === 1))
      .toMatchObject({ status: 'generada', stale: false, pendingCount: 0 });
  });

  it('no permite más de un asiento rápido por mes', () => {
    const compra = crearDocumento({ typeVc: 'C', folio: 1, month: 1, net: 100000, vat: 19000 });
    contabilizar(compra, 'C');
    servicio.createQuickJournal({ slug: SLUG, year, month: 1 });
    expect(() => servicio.createQuickJournal({ slug: SLUG, year, month: 1 }))
      .toThrow(/Ya existe un asiento rápido para ese mes/);
  });
});
