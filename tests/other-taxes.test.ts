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
const { seedV4Data } = requireDesdeAqui('../electron/db/repositories/system.cjs') as {
  seedV4Data: (db: any) => void;
};

const HEADER = [
  'Tipo Doc', 'RUT Proveedor', 'Razon Social', 'Folio', 'Fecha Docto',
  'Monto Exento', 'Monto Neto', 'Monto IVA Recuperable', 'Monto Total',
  'Codigo Otro Impuesto', 'Valor Otro Impuesto', 'Tasa Otro Impuesto',
].join(',');

describe('otros impuestos v5', () => {
  let servicio: Servicio;
  let inicial: Snapshot;

  beforeEach(() => {
    servicio = createService(createDatabase(':memory:'));
    const base = servicio.getSnapshot() as Snapshot;
    const conEjemplo = servicio.createOwner({
      rut: '12345678-9',
      name: 'Empresa Otro Ejemplo',
      accountPlanType: 'pdc-otro-ejemplo',
      startMonth: 1,
      startYear: base.settings.workingYear,
    }) as Snapshot;
    const ejemplo = conEjemplo.owners.find((owner) => owner.rut === '12345678-9')!;
    inicial = servicio.activateOwner({ id: ejemplo.id }) as Snapshot;
  });

  function csv(rows: string[]): string {
    return [HEADER, ...rows].join('\n');
  }

  function compra(cambios: Record<string, unknown> = {}): Record<string, unknown> {
    const anio = inicial.settings.workingYear;
    const net = Number(cambios.net ?? 100000);
    const vatRec = Number(cambios.vatRec ?? 19000);
    const plusOthTax = Number(cambios.plusOthTax ?? 0);
    return {
      monthRegister: 12,
      yearRegister: anio,
      typeVc: 'C',
      rut: '11111111-1',
      entityName: 'Proveedor Prueba',
      documentTypeId: 33,
      folio: 1,
      date: `${anio}-12-01`,
      net,
      exempt: 0,
      vatRec,
      vatNoRec: 0,
      plusOthTax,
      minusOthTax: 0,
      total: net + vatRec + plusOthTax,
      ...cambios,
    };
  }

  it('agrupa continuaciones, ajusta el total y conserva el detalle', () => {
    const anio = inicial.settings.workingYear;
    const preview = servicio.previewImport({
      kind: 'purchases',
      month: 12,
      year: anio,
      text: csv([
        `33,11111111-1,Proveedor Prueba,101,15/12/${anio},0,100000,19000,119000,,,`,
        `33,11111111-1,Proveedor Prueba,101,15/12/${anio},,,,,24,5000,31.5`,
        `33,22222222-2,Proveedor Dos,102,15/12/${anio},0,50000,9500,59500,,,`,
      ]),
    }) as {
      rows: Array<Record<string, any>>;
      groupCount: number;
      valid: boolean;
      notices: string[];
    };

    expect(preview.rows).toHaveLength(3);
    expect(preview.groupCount).toBe(2);
    expect(preview.valid).toBe(true);
    expect(preview.rows[1].__continuation).toBe(true);
    expect(preview.rows[1].__suggestedAccount).toBe('1010810');
    expect(preview.notices).toHaveLength(1);
    expect(preview.notices[0]).toMatch(/el total se ajustó/i);

    const snap = servicio.confirmImport({
      kind: 'purchases',
      month: 12,
      year: anio,
      rows: preview.rows,
    }) as Snapshot;
    expect(snap.documents).toHaveLength(2);
    const documento = snap.documents.find((item) => item.folio === 101)!;
    expect(documento).toMatchObject({ plusOthTax: 5000, total: 124000 });
    expect(snap.documentTaxes).toHaveLength(1);
    expect(snap.documentTaxes![0]).toMatchObject({ documentId: documento.id, code: '24', rateBp: 3150, amount: 5000 });
  });

  it('rechaza impuestos sin documento principal y documentos duplicados', () => {
    const anio = inicial.settings.workingYear;
    const sinPrincipal = servicio.previewImport({
      kind: 'purchases',
      month: 12,
      year: anio,
      text: csv([
        `33,11111111-1,Proveedor Prueba,101,15/12/${anio},,,,,24,5000,31.5`,
      ]),
    }) as { valid: boolean; issues: Record<string, string[]> };
    expect(sinPrincipal.valid).toBe(false);
    expect(Object.values(sinPrincipal.issues).flat().join(' ')).toMatch(/no tiene una fila principal/i);

    const duplicados = servicio.previewImport({
      kind: 'purchases',
      month: 12,
      year: anio,
      text: csv([
        `33,11111111-1,Proveedor Prueba,101,15/12/${anio},0,100000,19000,119000,,,`,
        `33,11111111-1,Proveedor Prueba,101,15/12/${anio},0,100000,19000,119000,,,`,
      ]),
    }) as { valid: boolean; rows: Array<Record<string, any>> };
    expect(duplicados.valid).toBe(false);
    expect(duplicados.rows[0].__errors.join(' ')).toMatch(/duplicado en el CSV/i);
    expect(duplicados.rows[1].__errors.join(' ')).toMatch(/duplicado en el CSV/i);
  });

  it('corrige nombres antiguos de tipos de documento en bases v4 existentes', () => {
    const db = createDatabase(':memory:') as any;
    db.prepare("INSERT INTO document_types (doctype, name) VALUES (56, 'Nota de Credito'), (61, 'Nota de Debito'), (111, 'Nota de Credito de Exportacion')").run();
    seedV4Data(db);
    const nombres = Object.fromEntries(db.prepare('SELECT doctype, name FROM document_types').all()
      .map((row: any) => [row.doctype, row.name]));
    expect(nombres[56]).toBe('Nota de Débito Electrónica');
    expect(nombres[61]).toBe('Nota de Crédito Electrónica');
    expect(nombres[111]).toBe('Nota de Débito de Exportación');
    db.close();
  });

  it('siembra los patrones propuestos, permite editarlos y restaurarlos', () => {
    const ownerId = inicial.settings.activeOwnerId!;
    expect(inicial.taxPatterns).toHaveLength(22);
    const patron = inicial.taxPatterns!.find((item) => (
      item.ownerId === ownerId && item.pattern === '24' && item.appliesTo === 'C' && item.rateBp === 3150
    ));
    expect(patron).toMatchObject({ accountCode: '1010810', isActive: true, rateBp: 3150 });

    const sinPatron = servicio.deleteTaxPattern({ id: patron!.id }) as Snapshot;
    expect(sinPatron.taxPatterns).toHaveLength(21);
    const restaurado = servicio.restoreTaxPatterns() as Snapshot;
    expect(restaurado.taxPatterns).toHaveLength(22);

    const creado = servicio.createTaxPattern({
      pattern: '27*',
      label: 'Regla especial',
      accountCode: '1010813',
      appliesTo: 'V',
      rateBp: 1900,
      isActive: true,
    }) as Snapshot;
    expect(creado.taxPatterns!.some((item) => (
      item.pattern === '27*' && item.appliesTo === 'V' && item.rateBp === 1900
    ))).toBe(true);
    expect(() => servicio.createTaxPattern({
      pattern: '27*',
      label: 'Duplicada',
      accountCode: '1010813',
      appliesTo: 'V',
      rateBp: 1900,
      isActive: true,
    })).toThrow(/Ya existe un patrón/);
    const otraTasa = servicio.createTaxPattern({
      pattern: '27*',
      label: 'Otra tasa',
      accountCode: '1010814',
      appliesTo: 'V',
      rateBp: 2000,
      isActive: true,
    }) as Snapshot;
    expect(otraTasa.taxPatterns!.some((item) => (
      item.pattern === '27*' && item.appliesTo === 'V' && item.rateBp === 2000
    ))).toBe(true);

    const patronRestaurado = restaurado.taxPatterns!.find((item) => (
      item.ownerId === ownerId && item.pattern === '24' && item.appliesTo === 'C' && item.rateBp === 3150
    ))!;
    const actualizado = servicio.updateTaxPattern({
      id: patronRestaurado.id,
      pattern: '24',
      label: 'Patrón 24 actualizado',
      accountCode: patronRestaurado.accountCode,
      appliesTo: 'C',
    }) as Snapshot;
    expect(actualizado.taxPatterns!.find((item) => item.id === patronRestaurado.id)).toMatchObject({
      label: 'Patrón 24 actualizado',
      rateBp: 3150,
      isActive: true,
    });
  });

  it('renombra la cuenta usada por un patrón y bloquea su eliminación', () => {
    const ownerId = inicial.settings.activeOwnerId!;
    const cuenta = inicial.accounts.find((item) => item.ownerId === ownerId && item.code === '2010926')!;
    const actualizado = servicio.updateAccount({
      id: cuenta.id,
      code: '2010999',
      name: 'Impuesto 24 alcoholes',
      category: 'pasivo',
    }) as Snapshot;
    expect(actualizado.taxPatterns!.find((item) => (
      item.pattern === '24' && item.appliesTo === 'V' && item.rateBp === 3150
    ))?.accountCode).toBe('2010999');
    expect(() => servicio.deleteAccount({ id: cuenta.id })).toThrow(/patrones de otros impuestos/);
  });

  it('contabiliza el detalle con la cuenta del patrón', () => {
    const creado = servicio.createDocument(compra({
      plusOthTax: 5000,
      total: 124000,
      otherTaxes: [{ code: '24', rate: 31.5, amount: 5000 }],
    })) as Snapshot;
    const documento = creado.documents[0];
    const contabilizado = servicio.postDocument({
      id: documento.id,
      netAccount: '4010210',
      description: 'Compra con impuesto específico',
    }) as Snapshot;
    const asiento = contabilizado.journals.find((journal) => journal.vcDocumentId === documento.id)!;
    const partidas = contabilizado.journalEntries.filter((entry) => entry.journalId === asiento.id);

    expect(partidas.map((entry) => [entry.componentName, entry.accountCode, entry.debit, entry.credit]))
      .toEqual(expect.arrayContaining([
        ['net', '4010210', 100000, 0],
        ['vatRec', '1010802', 19000, 0],
        ['plusOthTax:24', '1010810', 5000, 0],
        ['total', '2010201', 0, 124000],
      ]));
    expect(asiento).toMatchObject({ isBalanced: true, totalDebit: 124000, totalCredit: 124000 });
  });

  it('contabiliza cada tasa con su cuenta espejo', () => {
    const created = servicio.createDocument(compra({
      net: 100000,
      vatRec: 19000,
      plusOthTax: 16900,
      total: 135900,
      otherTaxes: [
        { code: '24', rate: 32, amount: 3200 },
        { code: '24', rate: 31.5, amount: 3150 },
        { code: '25', rate: 21, amount: 2100 },
        { code: '26', rate: 20.5, amount: 2050 },
        { code: '18', rate: 5, amount: 500 },
        { code: '19', rate: 12, amount: 1200 },
        { code: '27', rate: 10, amount: 1000 },
        { code: '271', rate: 18, amount: 1800 },
        { code: '14', rate: 19, amount: 1900 },
      ],
    })) as Snapshot;
    const documento = created.documents[0];
    const contabilizado = servicio.postDocument({
      id: documento.id,
      netAccount: '4010210',
      description: 'Compra con impuestos por tasa',
    }) as Snapshot;
    const asiento = contabilizado.journals.find((journal) => journal.vcDocumentId === documento.id)!;
    const partidas = contabilizado.journalEntries.filter((entry) => entry.journalId === asiento.id);
    const cuentas = Object.fromEntries(partidas
      .filter((entry) => entry.componentName.startsWith('plusOthTax:'))
      .filter((entry) => entry.componentName !== 'plusOthTax:24')
      .map((entry) => [entry.componentName.replace('plusOthTax:', ''), entry.accountCode]));
    expect(cuentas).toMatchObject({
      '25': '1010812',
      '26': '1010811',
      '18': '1010816',
      '19': '1010817',
      '27': '1010813',
      '271': '1010814',
      '14': '1010815',
    });
    const ila24 = partidas
      .filter((entry) => entry.componentName === 'plusOthTax:24')
      .map((entry) => [entry.accountCode, entry.debit]);
    expect(ila24).toEqual(expect.arrayContaining([
      ['1010818', 3200],
      ['1010810', 3150],
    ]));
    expect(asiento).toMatchObject({ isBalanced: true });
  });

  it('usa las cuentas espejo de venta por código y tasa', () => {
    const anio = inicial.settings.workingYear;
    const created = servicio.createDocument({
      monthRegister: 12,
      yearRegister: anio,
      typeVc: 'V',
      rut: '22222222-2',
      entityName: 'Cliente Prueba',
      documentTypeId: 33,
      folio: 50,
      date: `${anio}-12-02`,
      net: 100000,
      exempt: 0,
      vatRec: 19000,
      vatNoRec: 0,
      plusOthTax: 6300,
      minusOthTax: 0,
      total: 125300,
      otherTaxes: [
        { code: '24', rate: 32, amount: 3200 },
        { code: '14', rate: 19, amount: 1900 },
        { code: '18', rate: 5, amount: 500 },
        { code: '19', rate: 12, amount: 700 },
      ],
    }) as Snapshot;
    const documento = created.documents[0];
    const contabilizado = servicio.postDocument({
      id: documento.id,
      netAccount: '4010110',
      description: 'Venta con impuestos por tasa',
    }) as Snapshot;
    const asiento = contabilizado.journals.find((journal) => journal.vcDocumentId === documento.id)!;
    const partidas = contabilizado.journalEntries.filter((entry) => entry.journalId === asiento.id);
    const cuentas = Object.fromEntries(partidas
      .filter((entry) => entry.componentName.startsWith('plusOthTax:'))
      .map((entry) => [entry.componentName.replace('plusOthTax:', ''), entry.accountCode]));
    expect(cuentas).toMatchObject({
      '24': '2010935',
      '14': '2010932',
      '18': '2010933',
      '19': '2010934',
    });
    expect(asiento).toMatchObject({ isBalanced: true });
  });

  it('advierte cuando un patrón sin tasa cubre una tasa específica', () => {
    servicio.createTaxPattern({
      pattern: '99',
      label: 'Patrón genérico',
      accountCode: '1010804',
      appliesTo: 'C',
      rateBp: -1,
      isActive: true,
    });
    const creado = servicio.createDocument(compra({
      plusOthTax: 1000,
      total: 120000,
      otherTaxes: [{ code: '99', rate: 5, amount: 1000 }],
    })) as Snapshot;
    const documento = creado.documents[0];
    const { result, snapshot } = servicio.batchPostDocuments({
      ids: [documento.id],
      netAccounts: { [documento.id]: '4010210' },
      description: 'Compra con patrón genérico',
    }) as { result: { warnings: Array<{ id: number; message: string }> }; snapshot: Snapshot };
    const asiento = snapshot.journals.find((journal) => journal.vcDocumentId === documento.id)!;
    const partida = snapshot.journalEntries.find((entry) => (
      entry.journalId === asiento.id && entry.componentName === 'plusOthTax:99'
    ))!;
    expect(partida.accountCode).toBe('1010804');
    expect(result.warnings[0].message).toMatch(/patrón sin tasa/i);
  });

  it('usa la cuenta de respaldo y reporta advertencias cuando falta el detalle', () => {
    const creado = servicio.createDocument(compra({
      plusOthTax: 5000,
      total: 124000,
      otherTaxes: [],
    })) as Snapshot;
    const documento = creado.documents[0];
    const { result, snapshot } = servicio.batchPostDocuments({
      ids: [documento.id],
      netAccounts: { [documento.id]: '4010210' },
      description: 'Compra sin detalle',
    }) as { result: { processed: number[]; warnings: Array<{ id: number; message: string }> }; snapshot: Snapshot };

    expect(result.processed).toEqual([documento.id]);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0].message).toMatch(/sin detalle/i);
    const asiento = (snapshot as Snapshot).journals.find((journal) => journal.vcDocumentId === documento.id)!;
    const partida = (snapshot as Snapshot).journalEntries.find((entry) => entry.journalId === asiento.id && entry.componentName === 'plusOthTax')!;
    expect(partida).toMatchObject({ accountCode: '1010804', debit: 5000, credit: 0 });
  });

  it('incluye en el prorrateo del 14D solo los otros impuestos contabilizados a gasto', () => {
    const anio = inicial.settings.workingYear;
    const cuentaGasto = inicial.accounts.find((item) => item.category === 'perdida')!.code;
    servicio.createTaxPattern({
      pattern: '99',
      label: 'Impuesto a gasto prueba',
      accountCode: cuentaGasto,
      appliesTo: 'C',
      rateBp: -1,
      isActive: true,
    });
    servicio.setCashAccounts({ codes: ['1010101'] });

    const pagar = (documentId: number) => servicio.recordPayment({
      documentId, bankAccountCode: '1010101', amount: 62000, date: `${anio}-12-05`,
    });

    const gasto = servicio.createDocument(compra({
      folio: 1,
      plusOthTax: 5000,
      total: 124000,
      otherTaxes: [{ code: '99', rate: 5, amount: 5000 }],
    })) as Snapshot;
    const docGasto = gasto.documents[0];
    servicio.postDocument({ id: docGasto.id, netAccount: cuentaGasto });
    pagar(docGasto.id);

    const activo = servicio.createDocument(compra({
      folio: 2,
      plusOthTax: 5000,
      total: 124000,
      otherTaxes: [{ code: '24', rate: 31.5, amount: 5000 }],
    })) as Snapshot;
    const docActivo = activo.documents.find((item) => item.folio === 2)!;
    servicio.postDocument({ id: docActivo.id, netAccount: cuentaGasto });
    pagar(docActivo.id);

    const texto = servicio.exportCsv({
      kind: 'cash-book', params: { month: 12, year: anio },
    }) as string;
    expect(texto).toContain('-62000;-52500');
    expect(texto).toContain('-62000;-50000');
  });

  it('los impuestos retenidos solo reducen el total exigible en el 14D', () => {
    const anio = inicial.settings.workingYear;
    servicio.setCashAccounts({ codes: ['1010101'] });

    const creado = servicio.createDocument(compra({
      folio: 3,
      minusOthTax: 9000,
      total: 110000,
    })) as Snapshot;
    const documento = creado.documents.find((item) => item.folio === 3)!;
    const contabilizado = servicio.postDocument({
      id: documento.id,
      netAccount: '4010210',
    }) as Snapshot;
    const asiento = contabilizado.journals.find((journal) => journal.vcDocumentId === documento.id)!;
    const partida = contabilizado.journalEntries.find(
      (entry) => entry.journalId === asiento.id && entry.componentName === 'minusOthTax',
    )!;
    expect(partida).toMatchObject({ accountCode: '1010804', debit: 0, credit: 9000 });

    servicio.recordPayment({
      documentId: documento.id,
      bankAccountCode: '1010101',
      amount: 110000,
      date: `${anio}-12-05`,
    });

    const texto = servicio.exportCsv({
      kind: 'cash-book', params: { month: 12, year: anio },
    }) as string;
    expect(texto).toContain('-110000;-100000');
  });
});
