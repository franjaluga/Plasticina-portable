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
const { parseAmount } = requireDesdeAqui('../electron/db/utils.cjs') as {
  parseAmount: (value: unknown) => number;
};
const { seedIfEmpty, seedPlanPresets } = requireDesdeAqui('../electron/db/repositories/system.cjs') as {
  seedIfEmpty: (db: any) => void;
  seedPlanPresets: (db: any) => void;
};

describe('servicio de base de datos', () => {
  let servicio: Servicio;
  let inicial: Snapshot;

  beforeEach(() => {
    servicio = createService(createDatabase(':memory:'));
    inicial = servicio.getSnapshot() as Snapshot;
  });

  function documento(cambios: Record<string, unknown> = {}): Record<string, unknown> {
    const anio = inicial.settings.workingYear;
    return {
      monthRegister: 12,
      yearRegister: anio,
      typeVc: 'V',
      rut: '11111111-1',
      entityName: 'Cliente Prueba',
      documentTypeId: 33,
      folio: 1,
      date: `${anio}-12-01`,
      net: 100000,
      exempt: 0,
      vatRec: 19000,
      vatNoRec: 0,
      plusOthTax: 0,
      minusOthTax: 0,
      total: 119000,
      ...cambios,
    };
  }

  function empresaApertura(anioInicio: number, svc: Servicio = servicio): Snapshot['owners'][number] {
    const conEmpresa = svc.createOwner({
      rut: '66666666-6',
      name: 'Empresa Apertura',
      startMonth: 1,
      startYear: anioInicio,
    }) as Snapshot;
    const empresa = conEmpresa.owners.find((owner) => owner.rut === '66666666-6')!;
    svc.activateOwner({ id: empresa.id });
    return empresa;
  }

  function cerrarAnios(svc: Servicio, desde: number, hasta: number) {
    for (let year = desde; year <= hasta; year += 1) {
      svc.closePeriod({ year });
    }
  }

  function lineasDe(snapshot: Snapshot, journalId: number): Array<[string, number, number]> {
    return snapshot.journalEntries
      .filter((entry) => entry.journalId === journalId)
      .map((entry) => [entry.accountCode, entry.debit, entry.credit] as [string, number, number])
      .sort((a, b) => a[0].localeCompare(b[0]));
  }

  it('siembra 130 cuentas base, una empresa activa y las UTM 2026', () => {
    expect(inicial.accounts).toHaveLength(130);
    expect(inicial.templateItems).toHaveLength(309);
    expect(inicial.owners).toHaveLength(1);
    expect(inicial.owners[0]).toMatchObject({ rut: '55555555-5', name: 'Test', isActive: true });
    expect(inicial.settings.activeOwnerId).toBe(inicial.owners[0].id);
    expect(inicial.documents).toHaveLength(0);
    expect(inicial.journals).toHaveLength(0);
    expect(inicial.settings.utmValues).toMatchObject({
      utm_2026_01: '69751',
      utm_2026_02: '69611',
      utm_2026_03: '69889',
      utm_2026_04: '69889',
      utm_2026_05: '70588',
      utm_2026_06: '71506',
      utm_2026_07: '71649',
      utm_2026_08: '71649',
      utm_2026_09: '71721',
      utm_2026_10: '72151',
      utm_2026_11: '72440',
      utm_2026_12: '72802',
    });
  });

  it('interpreta montos en formato chileno y estadounidense', () => {
    expect(parseAmount('1.234.567')).toBe(1234567);
    expect(parseAmount('1.234,56')).toBe(1234.56);
    expect(parseAmount('1,234,567.89')).toBe(1234567.89);
    expect(parseAmount('1,234')).toBe(1234);
    expect(parseAmount('1,23')).toBe(1.23);
  });

  it('siembra los planes PDC base y otro ejemplo', () => {
    expect(inicial.owners[0].accountPlanType).toBe('pdc-base');
    const base = inicial.templates.find((template) => template.slug === 'pdc-base')!;
    const ejemplo = inicial.templates.find((template) => template.slug === 'pdc-otro-ejemplo')!;
    expect(inicial.templates.some((template) => template.slug === 'standard_pyme')).toBe(false);
    expect(inicial.templateItems.filter((item) => item.templateId === base.id)).toHaveLength(130);
    expect(inicial.templateItems.filter((item) => item.templateId === ejemplo.id)).toHaveLength(179);
    expect(inicial.accounts.find((account) => account.code === '1010804')?.name).toBe('OTROS IMPUESTOS');
    expect(inicial.templateItems.find((item) => item.templateId === base.id && item.code === '1010804')?.name)
      .toBe('OTROS IMPUESTOS');
    expect(inicial.templateItems.find((item) => item.templateId === ejemplo.id && item.code === '1010804')?.name)
      .toBe('OTROS IMPUESTOS');
    expect(inicial.taxPatterns ?? []).toHaveLength(0);
  });

  it('corrige el nombre legado de la cuenta 1010804 en cuentas y plantillas', () => {
    const db = createDatabase(':memory:') as any;
    db.prepare("UPDATE accounts SET name = 'IMPUESTO ADICIONAL' WHERE code = '1010804'").run();
    db.prepare("UPDATE account_template_items SET name = 'IMPUESTO ADICIONAL' WHERE code = '1010804'").run();

    seedIfEmpty(db);
    const corregido = createService(db).getSnapshot() as Snapshot;
    expect(corregido.accounts.find((account) => account.code === '1010804')?.name).toBe('OTROS IMPUESTOS');
    expect(corregido.templateItems.filter((item) => item.code === '1010804').every((item) => item.name === 'OTROS IMPUESTOS'))
      .toBe(true);
  });

  it('genera una plantilla de asientos con un único aporte inicial de caja contra capital', () => {
    const csv = servicio.exportCsv({ kind: 'journal-import-template' }) as string;
    const lines = csv.replace(/^\uFEFF/, '').split('\r\n');

    expect(lines).toEqual([
      'N° Asiento;Fecha;Glosa / Descripción;Código Cuenta;Nombre Cuenta;Debe;Haber',
      '1;01/01/2026;Aporte inicial;1010101;CAJA;500000;0',
      '1;01/01/2026;Aporte inicial;3010100;CAPITAL;0;500000',
    ]);
    expect(csv).not.toContain('Asiento de ejemplo');
  });

  it('crea una empresa con el plan pdc-otro-ejemplo y sus patrones', () => {
    const anio = inicial.settings.workingYear;
    const conEjemplo = servicio.createOwner({
      rut: '12345678-9',
      name: 'Empresa Ejemplo',
      accountPlanType: 'pdc-otro-ejemplo',
      startMonth: 1,
      startYear: anio,
    }) as Snapshot;
    const ejemplo = conEjemplo.owners.find((owner) => owner.rut === '12345678-9')!;
    expect(conEjemplo.accounts.filter((account) => account.ownerId === ejemplo.id)).toHaveLength(179);
    expect((conEjemplo.taxPatterns ?? []).filter((pattern) => pattern.ownerId === ejemplo.id)).toHaveLength(22);
  });

  it('migra la plantilla y empresas estándar a pdc-otro-ejemplo', () => {
    const db = createDatabase(':memory:') as any;
    db.exec(`
      DELETE FROM account_template_items;
      DELETE FROM account_templates;
      DELETE FROM owners;
      DELETE FROM settings;
    `);
    const template = db.prepare(`INSERT INTO account_templates (slug, name, description)
      VALUES ('standard_pyme', 'Plan estándar PYME', NULL)`).run();
    db.prepare(`INSERT INTO account_template_items (template_id, code, name, category)
      VALUES (?, '1010101', 'CAJA', 'activo')`).run(template.lastInsertRowid);
    db.prepare(`INSERT INTO owners (rut, name, is_active, account_plan_type, start_month, start_year)
      VALUES ('11111111-1', 'Empresa Legada', 1, 'standard_pyme', 1, 2026)`).run();

    seedPlanPresets(db);
    const migrado = createService(db).getSnapshot() as Snapshot;
    const ejemplo = migrado.templates.find((item) => item.slug === 'pdc-otro-ejemplo')!;
    expect(ejemplo.id).toBe(Number(template.lastInsertRowid));
    expect(migrado.templateItems.filter((item) => item.templateId === ejemplo.id)).toHaveLength(1);
    expect(migrado.owners[0].accountPlanType).toBe('pdc-otro-ejemplo');
    expect(migrado.templates.some((item) => item.slug === 'standard_pyme')).toBe(false);
  });

  it('crea una empresa con su plan de cuentas y valida los datos', () => {
    const anio = inicial.settings.workingYear;
    const conEmpresa = servicio.createOwner({
      rut: '12345678-9',
      name: 'Nueva Empresa',
      startMonth: 1,
      startYear: anio,
    }) as Snapshot;
    const nueva = conEmpresa.owners.find((owner) => owner.rut === '12345678-9')!;
    expect(nueva).toMatchObject({ name: 'Nueva Empresa', isActive: false, startMonth: 1 });
    expect(conEmpresa.accounts.filter((account) => account.ownerId === nueva.id)).toHaveLength(130);

    expect(() => servicio.createOwner({
      rut: '12345678-9', name: 'Otra', startMonth: 1, startYear: anio,
    })).toThrow(/Ya existe una empresa con ese RUT/);
    expect(() => servicio.createOwner({
      rut: '99999999-9', name: '', startMonth: 1, startYear: anio,
    })).toThrow(/campo Nombre es obligatorio/);
    expect(() => servicio.createOwner({
      rut: '99999999-9', name: 'Inválida', startMonth: 13, startYear: anio,
    })).toThrow(/campo Mes de inicio/);

    const activa = servicio.activateOwner({ id: nueva.id }) as Snapshot;
    expect(activa.settings.activeOwnerId).toBe(nueva.id);
    expect(activa.owners.filter((owner) => owner.isActive)).toHaveLength(1);
  });

  it('crea cuentas y rechaza datos inválidos o duplicados', () => {
    const ownerId = inicial.owners[0].id;
    const conCuenta = servicio.createAccount({
      ownerId, code: '9999999', name: 'Cuenta de prueba', category: 'activo',
    }) as Snapshot;
    expect(conCuenta.accounts.some((account) => account.code === '9999999')).toBe(true);

    expect(() => servicio.createAccount({
      ownerId, code: '9999999', name: 'Duplicada', category: 'activo',
    })).toThrow(/Ya existe esa cuenta/);
    expect(() => servicio.createAccount({
      ownerId, code: '8888888', name: 'Categoría inválida', category: 'otra',
    })).toThrow(/categoría de la cuenta no es válida/);
    expect(() => servicio.createAccount({
      ownerId: 999, code: '7777777', name: 'Sin empresa', category: 'activo',
    })).toThrow(/Seleccione una empresa válida/);
  });

  it('rechaza documentos descuadrados y duplicados', () => {
    expect(() => servicio.createDocument(documento({ net: 1000, total: 2000 })))
      .toThrow(/El total no cuadra con los componentes/);

    const conDocumento = servicio.createDocument(documento()) as Snapshot;
    expect(conDocumento.documents).toHaveLength(1);
    expect(conDocumento.documents[0]).toMatchObject({ folio: 1, total: 119000, typeVc: 'V' });

    expect(() => servicio.createDocument(documento()))
      .toThrow(/ya se encuentra registrado/);
  });

  it('contabiliza un documento con cierre de mes y asiento cuadrado', () => {
    servicio.createDocument(documento());
    const id = (servicio.getSnapshot() as Snapshot).documents[0].id;
    const anio = inicial.settings.workingYear;
    const conAsiento = servicio.postDocument({
      id, netAccount: '4010110', description: 'Venta de prueba',
    }) as Snapshot;
    const asiento = conAsiento.journals.find((journal) => journal.vcDocumentId === id)!;
    const partidas = conAsiento.journalEntries.filter((entry) => entry.journalId === asiento.id);

    expect(asiento).toMatchObject({
      date: `${anio}-12-31`,
      year: anio,
      description: 'Venta de prueba',
      isBalanced: true,
      totalDebit: 119000,
      totalCredit: 119000,
    });
    expect(partidas.map((entry) => [entry.componentName, entry.accountCode, entry.debit, entry.credit]))
      .toEqual(expect.arrayContaining([
        ['net', '4010110', 0, 100000],
        ['vatRec', '2010920', 0, 19000],
        ['total', '1010401', 119000, 0],
      ]));
    expect(() => servicio.postDocument({ id, netAccount: '4010110' }))
      .toThrow(/ya ha sido contabilizado previamente/);
  });

  it('informa errores por fila al contabilizar documentos en lote', () => {
    servicio.createDocument(documento({ folio: 1 }));
    const conDocumentos = servicio.createDocument(documento({
      folio: 2, rut: '22222222-2', entityName: 'Otro cliente',
    })) as Snapshot;
    const [primero, segundo] = conDocumentos.documents;
    servicio.postDocument({ id: segundo.id, netAccount: '4010110' });

    const { snapshot, result } = servicio.batchPostDocuments({
      ids: [primero.id, segundo.id, 999],
      netAccounts: { [primero.id]: '4010110', [segundo.id]: '4010110' },
      description: 'Contabilización en lote',
    });

    expect(result.processed).toEqual([primero.id]);
    expect(result.errors).toHaveLength(2);
    expect(result.errors[0]).toMatchObject({ id: segundo.id });
    expect(result.errors[0].error).toMatch(/ya ha sido contabilizado previamente/);
    expect(result.errors[1]).toMatchObject({ id: 999 });
    expect(result.errors[1].error).toMatch(/cuenta contable para el Neto/);
    expect((snapshot as Snapshot).journals).toHaveLength(2);
  });

  it('aplica las reglas de cuadre a los asientos manuales', () => {
    const anio = inicial.settings.workingYear;
    const fecha = `${anio}-11-15`;
    const entradaDebe = { accountCode: '1010101', debit: 500, credit: 0 };
    const entradaHaber = { accountCode: '4010110', debit: 0, credit: 500 };
    const entradas = [entradaDebe, entradaHaber];

    expect(() => servicio.createManualJournal({ date: fecha, entries: [entradaDebe] }))
      .toThrow(/no está cuadrado/);
    expect(() => servicio.createManualJournal({
      date: fecha,
      entries: [
        { accountCode: '1010101', debit: -5, credit: 0 },
        { accountCode: '4010110', debit: 0, credit: -5 },
      ],
    })).toThrow(/No se permiten montos negativos/);
    expect(() => servicio.createManualJournal({
      date: fecha,
      entries: [{ accountCode: '1010101', debit: 5, credit: 5 }],
    })).toThrow(/solo Debe o solo Haber/);
    expect(() => servicio.createManualJournal({
      date: fecha,
      entries: [{ debit: 5, credit: 0 }, { accountCode: '4010110', debit: 0, credit: 5 }],
    })).toThrow(/Cada línea con monto debe tener una cuenta contable/);

    const conAsiento = servicio.createManualJournal({
      date: fecha, description: 'Asiento manual', entries: entradas,
    }) as Snapshot;
    const manual = conAsiento.journals.find((journal) => !journal.vcDocumentId && !journal.refDocPayed)!;
    expect(manual).toMatchObject({
      date: fecha, description: 'Asiento manual', isBalanced: true, totalDebit: 500, totalCredit: 500,
    });
    expect(conAsiento.journalEntries.filter((entry) => entry.journalId === manual.id)).toHaveLength(2);
  });

  it('exporta el balance tributario de 8 columnas con el patrimonio en el pasivo y el resultado cuadrado', () => {
    const anio = inicial.settings.workingYear;
    servicio.createManualJournal({
      date: `${anio}-03-31`,
      description: 'Ejemplo balance 8 columnas',
      entries: [
        { accountCode: '1010101', debit: 1200, credit: 0 },
        { accountCode: '4010210', debit: 300, credit: 0 },
        { accountCode: '2010201', debit: 0, credit: 300 },
        { accountCode: '3010100', debit: 0, credit: 500 },
        { accountCode: '4010110', debit: 0, credit: 700 },
      ],
    });

    const texto = servicio.exportCsv({
      kind: 'tax-balance', params: { month: 3, year: anio },
    }) as string;
    const lineas = texto.replace(/^\uFEFF/, '').split('\r\n').map((linea) => linea.split(';'));
    const filaPorCodigo = (codigo: string) => lineas.find((linea) => linea[0] === codigo)!;
    const filaPorEtiqueta = (etiqueta: string) => lineas.find((linea) => linea[0] === etiqueta)!;

    expect(filaPorCodigo('3010100')).toEqual(['3010100', 'CAPITAL', '0', '500', '0', '500', '0', '500', '0', '0']);
    expect(filaPorCodigo('4010210').slice(6)).toEqual(['0', '0', '300', '0']);
    expect(filaPorEtiqueta('Sumas').slice(2).map(Number)).toEqual([1500, 1500, 1500, 1500, 1200, 800, 300, 700]);
    expect(filaPorEtiqueta('Resultado del Ejercicio (Utilidad)').slice(6).map(Number)).toEqual([0, 400, 400, 0]);
    expect(filaPorEtiqueta('Sumas Iguales').slice(2).map(Number)).toEqual([1500, 1500, 1500, 1500, 1200, 1200, 700, 700]);
    expect(texto).toContain('Art. 100 del Código Tributario, los antecedentes fueron presentados ante mí como fidedignos.');

    const sinGlosa = servicio.exportCsv({
      kind: 'tax-balance', params: { month: 3, year: anio, withArt100: false },
    }) as string;
    expect(sinGlosa).not.toContain('Art. 100 del Código Tributario');

    const sinGlosaTexto = servicio.exportCsv({
      kind: 'tax-balance', params: { month: 3, year: anio, withArt100: 'false' },
    }) as string;
    expect(sinGlosaTexto).not.toContain('Art. 100 del Código Tributario');

    const sinGlosaCero = servicio.exportCsv({
      kind: 'tax-balance', params: { month: 3, year: anio, withArt100: '0' },
    }) as string;
    expect(sinGlosaCero).not.toContain('Art. 100 del Código Tributario');

    const conGlosa = servicio.exportCsv({
      kind: 'tax-balance', params: { month: 3, year: anio, withArt100: '1' },
    }) as string;
    expect(conGlosa).toContain('Art. 100 del Código Tributario, los antecedentes fueron presentados ante mí como fidedignos.');
  });

  it('suma cada columna del balance de 8 columnas sin duplicar las complementarias volteadas', () => {
    const anio = inicial.settings.workingYear;
    servicio.createManualJournal({
      date: `${anio}-03-31`,
      description: 'Complementarias y saldos contrarios en balance 8 columnas',
      entries: [
        { accountCode: '1020810', debit: 1000, credit: 0 },
        { accountCode: '1020811', debit: 0, credit: 200 },
        { accountCode: '2010201', debit: 80, credit: 0 },
        { accountCode: '3010100', debit: 0, credit: 490 },
        { accountCode: '4010110', debit: 0, credit: 700 },
        { accountCode: '4010120', debit: 30, credit: 0 },
        { accountCode: '4010210', debit: 0, credit: 20 },
        { accountCode: '4010220', debit: 300, credit: 0 },
      ],
    });

    const texto = servicio.exportCsv({
      kind: 'tax-balance', params: { month: 3, year: anio, withArt100: false },
    }) as string;
    const lineas = texto.replace(/^\uFEFF/, '').split('\r\n').map((linea) => linea.split(';'));
    const filaPorCodigo = (codigo: string) => lineas.find((linea) => linea[0] === codigo)!;
    const filaPorEtiqueta = (etiqueta: string) => lineas.find((linea) => linea[0] === etiqueta)!;

    expect(filaPorCodigo('1020811').slice(6).map(Number)).toEqual([0, 200, 0, 0]);
    expect(filaPorCodigo('2010201').slice(6).map(Number)).toEqual([80, 0, 0, 0]);
    expect(filaPorCodigo('4010120').slice(6).map(Number)).toEqual([0, 0, 30, 0]);
    expect(filaPorCodigo('4010210').slice(6).map(Number)).toEqual([0, 0, 0, 20]);
    expect(filaPorEtiqueta('Sumas').slice(2).map(Number)).toEqual([1410, 1410, 1410, 1410, 1080, 690, 330, 720]);
    expect(filaPorEtiqueta('Resultado del Ejercicio (Utilidad)').slice(6).map(Number)).toEqual([0, 390, 390, 0]);
    expect(filaPorEtiqueta('Sumas Iguales').slice(2).map(Number)).toEqual([1410, 1410, 1410, 1410, 1080, 1080, 720, 720]);
  });

  it('exporta en el inventario las cuentas 3xxxx aunque su categoría guardada no sea patrimonio', () => {
    const anio = inicial.settings.workingYear;
    const ownerId = inicial.owners[0].id;
    servicio.createAccount({ ownerId, code: '3090100', name: 'CAPITAL EXTRA', category: 'activo' });
    servicio.createAccount({ ownerId, code: '3090200', name: 'RETIROS EXTRA', category: 'ganancia' });
    servicio.createManualJournal({
      date: `${anio}-03-31`,
      description: 'Ejemplo patrimonio por prefijo en inventario',
      entries: [
        { accountCode: '1010101', debit: 1200, credit: 0 },
        { accountCode: '3090200', debit: 50, credit: 0 },
        { accountCode: '2010201', debit: 0, credit: 300 },
        { accountCode: '3090100', debit: 0, credit: 500 },
        { accountCode: '4010110', debit: 0, credit: 450 },
      ],
    });

    const texto = servicio.exportCsv({
      kind: 'tax-balance', params: { month: 3, year: anio, withArt100: false },
    }) as string;
    const lineas = texto.replace(/^\uFEFF/, '').split('\r\n').map((linea) => linea.split(';'));
    const filaPorCodigo = (codigo: string) => lineas.find((linea) => linea[0] === codigo)!;
    const filaPorEtiqueta = (etiqueta: string) => lineas.find((linea) => linea[0] === etiqueta)!;

    expect(filaPorCodigo('3090100').slice(2).map(Number)).toEqual([0, 500, 0, 500, 0, 500, 0, 0]);
    expect(filaPorCodigo('3090200').slice(2).map(Number)).toEqual([50, 0, 50, 0, 50, 0, 0, 0]);
    expect(filaPorEtiqueta('Sumas').slice(2).map(Number)).toEqual([1250, 1250, 1250, 1250, 1250, 800, 0, 450]);
    expect(filaPorEtiqueta('Resultado del Ejercicio (Utilidad)').slice(6).map(Number)).toEqual([0, 450, 450, 0]);
    expect(filaPorEtiqueta('Sumas Iguales').slice(2).map(Number)).toEqual([1250, 1250, 1250, 1250, 1250, 1250, 450, 450]);
  });

  it('genera la apertura con utilidad: saldos al cierre, pérdidas y ganancias y traspaso a acumuladas', () => {
    const anioActual = new Date().getFullYear();
    const origen = anioActual - 1;
    empresaApertura(origen);
    servicio.createManualJournal({
      date: `${origen}-03-31`,
      description: 'Movimientos del ejercicio anterior',
      entries: [
        { accountCode: '1010101', debit: 1200, credit: 0 },
        { accountCode: '4010210', debit: 300, credit: 0 },
        { accountCode: '2010201', debit: 0, credit: 300 },
        { accountCode: '3010100', debit: 0, credit: 500 },
        { accountCode: '4010110', debit: 0, credit: 700 },
      ],
    });

    const bloqueada = servicio.previewOpeningJournal();
    expect(bloqueada.openingYear).toBe(anioActual);
    expect(bloqueada.originYear).toBe(origen);
    expect(bloqueada.canGenerate).toBe(false);
    expect(bloqueada.blockedReason).toMatch(/cerrar primero el año/);

    cerrarAnios(servicio, origen, origen);
    const preview = servicio.previewOpeningJournal();
    expect(preview.canGenerate).toBe(true);
    expect(preview.resultKind).toBe('utilidad');
    expect(preview.resultAmount).toBe(400);
    expect(preview.destinationCode).toBe('3020200');
    expect(preview.openingEntries.map((entry: any) => entry.accountCode))
      .not.toEqual(expect.arrayContaining(['4010110', '4010210']));
    expect([preview.openingTotalDebit, preview.openingTotalCredit]).toEqual([1200, 1200]);

    const creado = servicio.createOpeningJournal() as Snapshot;
    const apertura = creado.journals.find((journal) => journal.description === `Asiento de apertura ${anioActual}`)!;
    const traspaso = creado.journals.find((journal) => journal.description === `Traspaso resultado ejercicio ${origen} a resultados acumulados`)!;
    expect(apertura).toMatchObject({ date: `${anioActual}-01-01`, entryNumber: 1, totalDebit: 1200, totalCredit: 1200 });
    expect(traspaso).toMatchObject({ date: `${anioActual}-01-01`, entryNumber: 2, totalDebit: 400, totalCredit: 400 });
    expect(lineasDe(creado, apertura.id)).toEqual([
      ['1010101', 1200, 0],
      ['2010201', 0, 300],
      ['3010100', 0, 500],
      ['3020300', 0, 400],
    ]);
    expect(lineasDe(creado, traspaso.id)).toEqual([
      ['3020200', 0, 400],
      ['3020300', 400, 0],
    ]);

    const texto = servicio.exportCsv({ kind: 'tax-balance', params: { month: 1, year: anioActual, withArt100: false } }) as string;
    const lineas = texto.replace(/^\uFEFF/, '').split('\r\n').map((linea) => linea.split(';'));
    const filaPorEtiqueta = (etiqueta: string) => lineas.find((linea) => linea[0] === etiqueta)!;
    expect(filaPorEtiqueta('3020300').slice(2).map(Number)).toEqual([400, 400, 0, 0, 0, 0, 0, 0]);
    expect(filaPorEtiqueta('Sumas Iguales').slice(2).map(Number)).toEqual([1600, 1600, 1200, 1200, 1200, 1200, 0, 0]);

    const repetida = servicio.previewOpeningJournal();
    expect(repetida.canGenerate).toBe(false);
    expect(repetida.existingJournal).toEqual({ id: apertura.id, entryNumber: 1 });
    expect(() => servicio.createOpeningJournal()).toThrow(/Ya existe el asiento de apertura/);
  });

  it('la apertura calza con los saldos deudor y acreedor del balance de 8 columnas de diciembre del origen', () => {
    const anioActual = new Date().getFullYear();
    const origen = anioActual - 1;
    empresaApertura(origen);
    servicio.createManualJournal({
      date: `${origen}-03-31`,
      description: 'Movimientos del ejercicio anterior',
      entries: [
        { accountCode: '1010101', debit: 1200, credit: 0 },
        { accountCode: '1010101', debit: 0, credit: 400 },
        { accountCode: '1010102', debit: 400, credit: 0 },
        { accountCode: '4010210', debit: 300, credit: 0 },
        { accountCode: '2010201', debit: 0, credit: 300 },
        { accountCode: '3010100', debit: 0, credit: 500 },
        { accountCode: '4010110', debit: 0, credit: 700 },
      ],
    });
    cerrarAnios(servicio, origen, origen);

    const texto = servicio.exportCsv({ kind: 'tax-balance', params: { month: 12, year: origen, withArt100: false } }) as string;
    const filasBalance = texto.replace(/^\uFEFF/, '').split('\r\n').map((linea) => linea.split(';'))
      .filter((columnas) => columnas.length === 10 && /^\d+$/.test(columnas[0]));
    expect(filasBalance.map((columnas) => columnas[0])).toEqual(['1010101', '1010102', '2010201', '3010100', '4010110', '4010210']);

    const preview = servicio.previewOpeningJournal({ year: anioActual });
    expect(preview.canGenerate).toBe(true);
    filasBalance.forEach((columnas) => {
      const [code, , , , saldoDeudor, saldoAcreedor] = columnas;
      const linea = preview.openingEntries.find((entry: any) => entry.accountCode === code);
      if (code.startsWith('4')) {
        expect(linea).toBeUndefined();
      } else if (Number(saldoDeudor) > 0 || Number(saldoAcreedor) > 0) {
        expect(linea).toEqual(expect.objectContaining({
          accountCode: code, debit: Number(saldoDeudor), credit: Number(saldoAcreedor),
        }));
      } else {
        expect(linea).toBeUndefined();
      }
    });
    expect(preview.resultAmount).toBe(400);
    expect(preview.openingTotalDebit).toBe(preview.openingTotalCredit);
  });

  it('genera la apertura con pérdida hacia pérdidas acumuladas', () => {
    const anioActual = new Date().getFullYear();
    const origen = anioActual - 1;
    empresaApertura(origen);
    servicio.createManualJournal({
      date: `${origen}-06-30`,
      description: 'Ejercicio con pérdida',
      entries: [
        { accountCode: '1010101', debit: 600, credit: 0 },
        { accountCode: '4010210', debit: 500, credit: 0 },
        { accountCode: '2010201', debit: 0, credit: 300 },
        { accountCode: '3010100', debit: 0, credit: 800 },
      ],
    });
    cerrarAnios(servicio, origen, origen);

    const preview = servicio.previewOpeningJournal();
    expect(preview.resultKind).toBe('perdida');
    expect(preview.resultAmount).toBe(-500);
    expect(preview.destinationCode).toBe('3020100');

    const creado = servicio.createOpeningJournal() as Snapshot;
    const apertura = creado.journals.find((journal) => journal.description === `Asiento de apertura ${anioActual}`)!;
    const traspaso = creado.journals.find((journal) => journal.description === `Traspaso resultado ejercicio ${origen} a resultados acumulados`)!;
    expect(lineasDe(creado, apertura.id)).toEqual([
      ['1010101', 600, 0],
      ['2010201', 0, 300],
      ['3010100', 0, 800],
      ['3020300', 500, 0],
    ]);
    expect(lineasDe(creado, traspaso.id)).toEqual([
      ['3020100', 500, 0],
      ['3020300', 0, 500],
    ]);
  });

  it('calcula la apertura solo desde los saldos del balance del año origen, sin arrastrar años previos', () => {
    const anioActual = new Date().getFullYear();
    const origen = anioActual - 1;
    const inicio = anioActual - 2;
    empresaApertura(inicio);
    servicio.createManualJournal({
      date: `${inicio}-02-28`,
      description: 'Saldo previo en pérdidas y ganancias',
      entries: [
        { accountCode: '1010101', debit: 1000, credit: 0 },
        { accountCode: '3010100', debit: 0, credit: 900 },
        { accountCode: '3020300', debit: 0, credit: 100 },
      ],
    });
    servicio.createManualJournal({
      date: `${inicio}-05-31`,
      description: 'Utilidad primer año',
      entries: [
        { accountCode: '1010101', debit: 200, credit: 0 },
        { accountCode: '4010110', debit: 0, credit: 200 },
      ],
    });
    servicio.createManualJournal({
      date: `${origen}-09-30`,
      description: 'Gasto segundo año',
      entries: [
        { accountCode: '4010210', debit: 50, credit: 0 },
        { accountCode: '1010101', debit: 0, credit: 50 },
      ],
    });
    cerrarAnios(servicio, inicio, origen);

    const preview = servicio.previewOpeningJournal();
    expect(preview.resultAccountsAmount).toBe(-50);
    expect(preview.previousPnlBalance).toBe(0);
    expect(preview.resultAmount).toBe(-50);
    expect(preview.destinationCode).toBe('3020100');
    expect(preview.openingEntries).toEqual([
      expect.objectContaining({ accountCode: '1010101', debit: 0, credit: 50 }),
      expect.objectContaining({ accountCode: '3020300', debit: 50, credit: 0 }),
    ]);

    const creado = servicio.createOpeningJournal() as Snapshot;
    const traspaso = creado.journals.find((journal) => journal.description === `Traspaso resultado ejercicio ${origen} a resultados acumulados`)!;
    expect(lineasDe(creado, traspaso.id)).toEqual([
      ['3020100', 50, 0],
      ['3020300', 0, 50],
    ]);
  });

  it('genera solo la apertura cuando el resultado es cero', () => {
    const anioActual = new Date().getFullYear();
    const origen = anioActual - 1;
    empresaApertura(origen);
    servicio.createManualJournal({
      date: `${origen}-04-30`,
      description: 'Solo cuentas de balance',
      entries: [
        { accountCode: '1010101', debit: 500, credit: 0 },
        { accountCode: '3010100', debit: 0, credit: 500 },
      ],
    });
    cerrarAnios(servicio, origen, origen);

    const preview = servicio.previewOpeningJournal();
    expect(preview.resultKind).toBe('cuadra');
    expect(preview.resultAmount).toBe(0);
    expect(preview.transferEntries).toEqual([]);

    const antes = (servicio.getSnapshot() as Snapshot).journals.length;
    const creado = servicio.createOpeningJournal() as Snapshot;
    expect(creado.journals).toHaveLength(antes + 1);
    expect(creado.journals.some((journal) => (journal.description ?? '').startsWith('Traspaso resultado'))).toBe(false);
  });

  it('la segunda apertura parte del saldo al cierre del año anterior sin duplicar la apertura previa', () => {
    const anioActual = new Date().getFullYear();
    const origen = anioActual - 2;
    const siguiente = origen + 1;
    empresaApertura(origen);
    servicio.createManualJournal({
      date: `${origen}-03-31`,
      description: 'Saldo caja primer año',
      entries: [
        { accountCode: '1010101', debit: 713795, credit: 0 },
        { accountCode: '3010100', debit: 0, credit: 713795 },
      ],
    });
    cerrarAnios(servicio, origen, origen);

    const primera = servicio.createOpeningJournal({ year: siguiente }) as Snapshot;
    const aperturaPrevia = primera.journals.find((journal) => journal.description === `Asiento de apertura ${siguiente}`)!;
    expect(lineasDe(primera, aperturaPrevia.id)).toEqual([
      ['1010101', 713795, 0],
      ['3010100', 0, 713795],
    ]);

    servicio.createManualJournal({
      date: `${siguiente}-06-30`,
      description: 'Gasto que deja caja en cero',
      entries: [
        { accountCode: '4010210', debit: 713795, credit: 0 },
        { accountCode: '1010101', debit: 0, credit: 713795 },
      ],
    });
    cerrarAnios(servicio, siguiente, siguiente);

    const preview = servicio.previewOpeningJournal({ year: anioActual });
    expect(preview.originYear).toBe(siguiente);
    expect(preview.openingEntries.map((entry: any) => entry.accountCode)).not.toContain('1010101');
    expect(preview.openingEntries).toEqual(expect.arrayContaining([
      expect.objectContaining({ accountCode: '3010100', debit: 0, credit: 713795 }),
      expect.objectContaining({ accountCode: '3020300', debit: 713795, credit: 0 }),
    ]));
    expect(preview.resultAmount).toBe(-713795);
    expect(preview.destinationCode).toBe('3020100');

    const creado = servicio.createOpeningJournal({ year: anioActual }) as Snapshot;
    const apertura = creado.journals.find((journal) => journal.description === `Asiento de apertura ${anioActual}`)!;
    expect(lineasDe(creado, apertura.id)).toEqual([
      ['3010100', 0, 713795],
      ['3020300', 713795, 0],
    ]);
  });

  it('encadena la utilidad: la segunda apertura refleja el cierre anterior y no recuenta el resultado previo', () => {
    const anioActual = new Date().getFullYear();
    const inicio = anioActual - 2;
    const origen = anioActual - 1;
    empresaApertura(inicio);
    servicio.createManualJournal({
      date: `${inicio}-03-31`,
      description: 'Utilidad primer año',
      entries: [
        { accountCode: '1010101', debit: 1000, credit: 0 },
        { accountCode: '3010100', debit: 0, credit: 600 },
        { accountCode: '4010110', debit: 0, credit: 400 },
      ],
    });
    cerrarAnios(servicio, inicio, inicio);
    servicio.createOpeningJournal({ year: origen });

    servicio.createManualJournal({
      date: `${origen}-04-30`,
      description: 'Ingreso segundo año',
      entries: [
        { accountCode: '1010101', debit: 200, credit: 0 },
        { accountCode: '4010110', debit: 0, credit: 200 },
      ],
    });
    servicio.createManualJournal({
      date: `${origen}-09-30`,
      description: 'Gasto segundo año',
      entries: [
        { accountCode: '4010210', debit: 50, credit: 0 },
        { accountCode: '1010101', debit: 0, credit: 50 },
      ],
    });
    cerrarAnios(servicio, origen, origen);

    const preview = servicio.previewOpeningJournal({ year: anioActual });
    expect(preview.resultAccountsAmount).toBe(150);
    expect(preview.previousPnlBalance).toBe(0);
    expect(preview.resultAmount).toBe(150);
    expect(preview.destinationCode).toBe('3020200');
    expect(preview.openingEntries).toEqual(expect.arrayContaining([
      expect.objectContaining({ accountCode: '1010101', debit: 1150, credit: 0 }),
      expect.objectContaining({ accountCode: '3010100', debit: 0, credit: 600 }),
      expect.objectContaining({ accountCode: '3020200', debit: 0, credit: 400 }),
      expect.objectContaining({ accountCode: '3020300', debit: 0, credit: 150 }),
    ]));

    const creado = servicio.createOpeningJournal({ year: anioActual }) as Snapshot;
    const apertura = creado.journals.find((journal) => journal.description === `Asiento de apertura ${anioActual}`)!;
    const traspaso = creado.journals.find((journal) => journal.description === `Traspaso resultado ejercicio ${origen} a resultados acumulados`)!;
    expect(lineasDe(creado, apertura.id)).toEqual([
      ['1010101', 1150, 0],
      ['3010100', 0, 600],
      ['3020200', 0, 400],
      ['3020300', 0, 150],
    ]);
    expect(lineasDe(creado, traspaso.id)).toEqual([
      ['3020200', 0, 150],
      ['3020300', 150, 0],
    ]);
  });

  it('bloquea la apertura si falta la cuenta de resultados acumulados de destino', () => {
    const db = createDatabase(':memory:') as any;
    const svc = createService(db);
    const anioActual = new Date().getFullYear();
    const origen = anioActual - 1;
    empresaApertura(origen, svc);
    db.prepare("DELETE FROM accounts WHERE code = '3020200'").run();
    svc.createManualJournal({
      date: `${origen}-03-31`,
      description: 'Utilidad sin destino',
      entries: [
        { accountCode: '1010101', debit: 700, credit: 0 },
        { accountCode: '4010110', debit: 0, credit: 700 },
      ],
    });
    cerrarAnios(svc, origen, origen);

    const preview = svc.previewOpeningJournal();
    expect(preview.canGenerate).toBe(false);
    expect(preview.missingAccounts).toContain('3020200');
    expect(preview.blockedReason).toMatch(/3020200/);
    expect(() => svc.createOpeningJournal()).toThrow(/3020200/);
  });

  it('genera la apertura de un año distinto al del sistema cuando su año anterior está cerrado', () => {
    const anioActual = new Date().getFullYear();
    const inicio = anioActual - 3;
    const origen = anioActual - 2;
    const apertura = anioActual - 1;
    empresaApertura(inicio);
    servicio.createManualJournal({
      date: `${inicio}-03-31`,
      description: 'Movimientos primer año',
      entries: [
        { accountCode: '1010101', debit: 1000, credit: 0 },
        { accountCode: '3010100', debit: 0, credit: 600 },
        { accountCode: '4010110', debit: 0, credit: 400 },
      ],
    });
    servicio.createManualJournal({
      date: `${origen}-09-30`,
      description: 'Gasto segundo año',
      entries: [
        { accountCode: '4010210', debit: 50, credit: 0 },
        { accountCode: '1010101', debit: 0, credit: 50 },
      ],
    });
    servicio.createManualJournal({
      date: `${apertura}-02-28`,
      description: 'Movimiento del año de apertura (fuera del corte)',
      entries: [
        { accountCode: '1010101', debit: 9999, credit: 0 },
        { accountCode: '3010100', debit: 0, credit: 9999 },
      ],
    });
    cerrarAnios(servicio, inicio, origen);

    const bloqueada = servicio.previewOpeningJournal();
    expect(bloqueada.openingYear).toBe(anioActual);
    expect(bloqueada.canGenerate).toBe(false);
    expect(bloqueada.blockedReason).toMatch(new RegExp(`cerrar primero el año ${apertura}`));
    expect(() => servicio.createOpeningJournal({ year: anioActual })).toThrow(/cerrar primero/);

    const preview = servicio.previewOpeningJournal({ year: apertura });
    expect(preview.openingYear).toBe(apertura);
    expect(preview.originYear).toBe(origen);
    expect(preview.canGenerate).toBe(true);
    expect(preview.resultAmount).toBe(-50);
    expect(preview.destinationCode).toBe('3020100');
    expect(preview.openingTotalDebit).toBe(50);
    expect(preview.openingTotalCredit).toBe(50);
    expect(preview.openingEntries).toEqual([
      expect.objectContaining({ accountCode: '1010101', debit: 0, credit: 50 }),
      expect.objectContaining({ accountCode: '3020300', debit: 50, credit: 0 }),
    ]);

    const creado = servicio.createOpeningJournal({ year: apertura }) as Snapshot;
    const aperturaCreada = creado.journals.find((journal) => journal.description === `Asiento de apertura ${apertura}`)!;
    const traspaso = creado.journals.find((journal) => journal.description === `Traspaso resultado ejercicio ${origen} a resultados acumulados`)!;
    expect(aperturaCreada).toMatchObject({ date: `${apertura}-01-01`, totalDebit: 50, totalCredit: 50 });
    expect(traspaso).toMatchObject({ date: `${apertura}-01-01`, totalDebit: 50, totalCredit: 50 });
    expect(lineasDe(creado, aperturaCreada.id)).toEqual([
      ['1010101', 0, 50],
      ['3020300', 50, 0],
    ]);
    expect(lineasDe(creado, traspaso.id)).toEqual([
      ['3020100', 50, 0],
      ['3020300', 0, 50],
    ]);

    expect(() => servicio.createOpeningJournal({ year: apertura })).toThrow(new RegExp(`Ya existe el asiento de apertura ${apertura}`));
    expect(() => servicio.previewOpeningJournal({ year: 1999 })).toThrow(/número entero válido/);
    expect(() => servicio.previewOpeningJournal({ year: apertura + 0.5 })).toThrow(/número entero válido/);
    expect(() => servicio.previewOpeningJournal({ year: anioActual + 3 })).toThrow(/número entero válido/);
    expect(() => servicio.createOpeningJournal({ year: 'abc' })).toThrow(/número entero válido/);
  });

  it('reduce el saldo pendiente al registrar pagos', () => {
    servicio.createDocument(documento());
    const id = (servicio.getSnapshot() as Snapshot).documents[0].id;
    const anio = inicial.settings.workingYear;
    servicio.postDocument({ id, netAccount: '4010110' });

    const conPago = servicio.recordPayment({
      documentId: id, bankAccountCode: '1010101', amount: 19000, date: `${anio}-12-05`,
    }) as Snapshot;
    const pago = conPago.journals.find((journal) => journal.refDocPayed === id)!;
    expect(pago).toMatchObject({ isBalanced: true, totalDebit: 19000, totalCredit: 19000 });
    expect(conPago.journalEntries.filter((entry) => entry.journalId === pago.id))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ accountCode: '1010101', componentName: 'bank', debit: 19000, credit: 0 }),
        expect.objectContaining({ accountCode: '1010401', componentName: 'total', debit: 0, credit: 19000 }),
      ]));

    const conSegundoPago = servicio.recordPayment({
      documentId: id, bankAccountCode: '1010101', amount: 100000, date: `${anio}-12-06`,
    }) as Snapshot;
    expect(conSegundoPago.journals.filter((journal) => journal.refDocPayed === id)).toHaveLength(2);

    expect(() => servicio.recordPayment({
      documentId: id, bankAccountCode: '1010101', amount: 1, date: `${anio}-12-07`,
    })).toThrow(/excede el saldo pendiente/);
  });

  it('rechaza registrar pagos sobre notas de crédito', () => {
    const anio = inicial.settings.workingYear;
    servicio.createDocument(documento({ documentTypeId: 61, folio: 2 }));
    const id = (servicio.getSnapshot() as Snapshot).documents[0].id;
    servicio.postDocument({ id, netAccount: '4010110' });

    expect(() => servicio.recordPayment({
      documentId: id, bankAccountCode: '1010101', amount: 1000, date: `${anio}-12-05`,
    })).toThrow(/nota de crédito/);
  });

  it('registra cobros y pagos por lote con fecha y cuenta comunes conservando cada monto', () => {
    const anio = inicial.settings.workingYear;
    servicio.createDocument(documento({ folio: 1 }));
    servicio.createDocument(documento({
      folio: 2, typeVc: 'C', net: 50000, vatRec: 9500, total: 59500,
    }));
    const documentos = (servicio.getSnapshot() as Snapshot).documents;
    const ventaId = documentos.find((doc) => doc.folio === 1)!.id;
    const compraId = documentos.find((doc) => doc.folio === 2)!.id;
    servicio.postDocument({ id: ventaId, netAccount: '4010110' });
    servicio.postDocument({ id: compraId, netAccount: '4010210' });

    const { snapshot, result } = servicio.batchRecordPayments({
      payments: [
        { documentId: ventaId, amount: 119000 },
        { documentId: compraId, amount: 20000 },
      ],
      bankAccountCode: '1010101',
      date: `${anio}-12-10`,
    });

    expect(result.processed).toEqual([ventaId, compraId]);
    expect(result.errors).toEqual([]);
    const pagos = snapshot.journals.filter((journal: any) => journal.refDocPayed !== null);
    expect(pagos).toHaveLength(2);
    expect(pagos.every((journal: any) => journal.date === `${anio}-12-10`)).toBe(true);
    const cobro = pagos.find((journal: any) => journal.refDocPayed === ventaId)!;
    expect(snapshot.journalEntries.filter((entry: any) => entry.journalId === cobro.id))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ accountCode: '1010101', componentName: 'bank', debit: 119000, credit: 0 }),
        expect.objectContaining({ accountCode: '1010401', componentName: 'total', debit: 0, credit: 119000 }),
      ]));
    const pago = pagos.find((journal: any) => journal.refDocPayed === compraId)!;
    expect(snapshot.journalEntries.filter((entry: any) => entry.journalId === pago.id))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ accountCode: '2010201', componentName: 'total', debit: 20000, credit: 0 }),
        expect.objectContaining({ accountCode: '1010101', componentName: 'bank', debit: 0, credit: 20000 }),
      ]));
  });

  it('en el lote registra los documentos válidos y deja los fallidos pendientes con su error', () => {
    const anio = inicial.settings.workingYear;
    servicio.createDocument(documento({ folio: 1 }));
    servicio.createDocument(documento({ folio: 2 }));
    const documentos = (servicio.getSnapshot() as Snapshot).documents;
    const id1 = documentos.find((doc: any) => doc.folio === 1)!.id;
    const id2 = documentos.find((doc: any) => doc.folio === 2)!.id;
    servicio.postDocument({ id: id1, netAccount: '4010110' });
    servicio.postDocument({ id: id2, netAccount: '4010110' });

    const { result } = servicio.batchRecordPayments({
      payments: [
        { documentId: id1, amount: 119000 },
        { documentId: id2, amount: 999999 },
      ],
      bankAccountCode: '1010101',
      date: `${anio}-12-10`,
    });

    expect(result.processed).toEqual([id1]);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ id: id2 });
    expect(result.errors[0].error).toMatch(/excede el saldo pendiente/);
    const actual = servicio.getSnapshot() as Snapshot;
    expect(actual.journals.filter((journal) => journal.refDocPayed === id1)).toHaveLength(1);
    expect(actual.journals.filter((journal) => journal.refDocPayed === id2)).toHaveLength(0);

    expect(() => servicio.batchRecordPayments({
      payments: [], bankAccountCode: '1010101', date: `${anio}-12-10`,
    })).toThrow(/al menos un documento/);
    expect(() => servicio.batchRecordPayments({
      payments: [{ documentId: id1, amount: 1 }], bankAccountCode: '9999999', date: `${anio}-12-10`,
    })).toThrow(/no existe para la empresa activa/);
    expect((servicio.getSnapshot() as Snapshot).journals
      .filter((journal) => journal.refDocPayed === id2)).toHaveLength(0);
  });

  it('no permite mover un asiento de documento a otro periodo', () => {
    const anio = inicial.settings.workingYear;
    servicio.createDocument(documento({ folio: 3 }));
    const id = (servicio.getSnapshot() as Snapshot).documents[0].id;
    const conAsiento = servicio.postDocument({ id, netAccount: '4010110' }) as Snapshot;
    const journal = conAsiento.journals.find((item) => item.vcDocumentId === id)!;
    const entries = conAsiento.journalEntries
      .filter((entry) => entry.journalId === journal.id)
      .map((entry) => ({
        accountCode: entry.accountCode,
        componentName: entry.componentName,
        debit: entry.debit,
        credit: entry.credit,
      }));

    expect(() => servicio.updateJournal({
      id: journal.id, date: `${anio}-11-15`, description: journal.description, entries,
    })).toThrow(/periodo del documento/);

    const actualizado = servicio.updateJournal({
      id: journal.id, date: `${anio}-12-15`, description: journal.description, entries,
    }) as Snapshot;
    expect(actualizado.journals.find((item) => item.id === journal.id)!.date).toBe(`${anio}-12-15`);
  });

  it('configura las cuentas de efectivo y exporta el libro de caja', () => {
    const anio = inicial.settings.workingYear;
    expect(inicial.settings.cashAccountCodes).toEqual(['1010101', '1010102']);

    const conCuentas = servicio.setCashAccounts({ codes: ['1010102', '1010102', ''] }) as Snapshot;
    expect(conCuentas.settings.cashAccountCodes).toEqual(['1010102']);
    expect(() => servicio.setCashAccounts({ codes: ['9999999'] })).toThrow(/no existe/);

    servicio.setCashAccounts({ codes: ['1010101'] });
    servicio.createDocument(documento());
    const id = (servicio.getSnapshot() as Snapshot).documents[0].id;
    servicio.postDocument({ id, netAccount: '4010110' });
    servicio.recordPayment({
      documentId: id, bankAccountCode: '1010101', amount: 119000, date: `${anio}-12-05`,
    });
    servicio.createManualJournal({
      date: `${anio}-12-10`,
      description: 'Aporte de capital',
      entries: [
        { accountCode: '1010101', debit: 5000, credit: 0 },
        { accountCode: '3010100', debit: 0, credit: 5000 },
      ],
    });

    const manual = (servicio.getSnapshot() as Snapshot).journalEntries
      .find((entry) => entry.accountCode === '1010101' && entry.debit === 5000)!;
    expect(manual.taxBaseOverride).toBeNull();
    expect(() => servicio.exportCsv({
      kind: 'cash-book', params: { month: 12, year: anio },
    })).toThrow(/sin determinar/);

    const conBase = servicio.setCashBookTaxBase({ entryId: manual.id, taxBase: 5000 }) as Snapshot;
    expect(conBase.journalEntries.find((entry) => entry.id === manual.id)?.taxBaseOverride).toBe(5000);

    const texto = servicio.exportCsv({
      kind: 'cash-book', params: { month: 12, year: anio },
    }) as string;
    expect(texto).toContain('N° Correlativo');
    expect(texto).toContain('Cobro a clientes');
    expect(texto).toContain('Asiento manual');
    expect(texto).toContain(';.;Asiento manual;.;');
    expect(texto).toContain('Aporte de capital;5000;5000');
    expect(texto).toContain('Saldos totales y Libro de Caja');
    expect(texto).toContain('Flujo de Ingreso y Egreso;Montos que afectan a la Base Imponible');
    expect(texto).toContain(
      'Total Monto Flujo de Ingresos;Total Monto Flujo de Egresos;Saldo Flujo de Caja;Ingresos;Egresos;Resultado Neto',
    );
    expect(texto).toContain('124000;0;124000;105000;0;105000');
    expect(texto).toContain('Control de Documentos');
    expect(texto).toContain('Conciliado');

    servicio.setCashBookTaxBase({ entryId: manual.id, taxBase: null });
    expect((servicio.getSnapshot() as Snapshot).journalEntries
      .find((entry) => entry.id === manual.id)?.taxBaseOverride).toBeNull();
    expect(() => servicio.exportCsv({
      kind: 'cash-book', params: { month: 12, year: anio },
    })).toThrow(/sin determinar/);

    servicio.setCashBookTaxBase({ entryId: manual.id, taxBase: 0 });
    expect(() => servicio.exportCsv({
      kind: 'cash-book', params: { month: 12, year: anio },
    })).not.toThrow();
    expect(() => servicio.setCashBookTaxBase({ entryId: 999999, taxBase: 1 })).toThrow(/no encontrado/);

    servicio.setCashAccounts({ codes: [] });
    const vacio = servicio.exportCsv({
      kind: 'cash-book', params: { month: 12, year: anio },
    }) as string;
    expect(vacio).not.toContain('Cobro a clientes');
    expect(vacio).not.toContain('Asiento manual');
  });

  it('guarda reglas del libro de caja por empresa y las aplica solo en el 14D', () => {
    const anio = inicial.settings.workingYear;
    expect(inicial.settings.cashBookRules).toEqual([]);
    const reglaVenta = {
      incluir: true, sentido: 'ingreso', tipoOperacion: 1,
      registro: 'RV', glosa: 'Cobro personalizado', baseMode: 'pagado',
    };
    const manual = { incluir: true, exigirBase: true, glosaFallback: 'Asiento manual' };
    const closing = { incluirAC: true, incluirB: true, incluirD: true, tasaBbp: 4000, tasaDbp: 1000 };
    expect(() => servicio.setCashBookRules({ byKey: {}, manual, closing })).toThrow(/recalculan/);
    expect(() => servicio.setCashBookRules({ recalcular: true, byKey: { '999:V': reglaVenta }, manual, closing }))
      .toThrow(/no existe/);
    expect(() => servicio.setCashBookRules({
      recalcular: true,
      byKey: { '33:V': { ...reglaVenta, glosa: '  ' } },
      manual,
      closing,
    })).toThrow(/glosa/);
    expect(() => servicio.setCashBookRules({
      recalcular: true,
      byKey: { '33:V': reglaVenta },
      manual,
      closing: { ...closing, tasaBbp: 10001 },
    })).toThrow(/porcentajes/);

    servicio.setCashAccounts({ codes: ['1010101'] });
    servicio.createDocument(documento());
    const id = (servicio.getSnapshot() as Snapshot).documents[0].id;
    servicio.postDocument({ id, netAccount: '4010110' });
    servicio.recordPayment({
      documentId: id, bankAccountCode: '1010101', amount: 119000, date: `${anio}-12-05`,
    });
    servicio.createManualJournal({
      date: `${anio}-12-10`,
      description: 'Aporte de capital',
      entries: [
        { accountCode: '1010101', debit: 5000, credit: 0 },
        { accountCode: '3010100', debit: 0, credit: 5000 },
      ],
    });
    const manualEntry = (servicio.getSnapshot() as Snapshot).journalEntries
      .find((entry) => entry.accountCode === '1010101' && entry.debit === 5000)!;
    servicio.setCashBookTaxBase({ entryId: manualEntry.id, taxBase: 5000 });

    const guardadas = servicio.setCashBookRules({
      recalcular: true,
      byKey: { '33:V': reglaVenta },
      manual,
      closing,
    }) as Snapshot;
    expect(guardadas.settings.cashBookRules).toHaveLength(1);
    expect(guardadas.settings.cashBookRules![0]).toMatchObject({
      effectiveFrom: null,
      byKey: { '33:V': { glosa: 'Cobro personalizado', baseMode: 'pagado' } },
    });

    const texto = servicio.exportCsv({
      kind: 'cash-book', params: { month: 12, year: anio },
    }) as string;
    expect(texto).toContain('Cobro personalizado;119000;119000');
    expect(texto).not.toContain('Cobro a clientes');

    const json = servicio.exportJson() as string;
    servicio.importJson({ text: json });
    const restaurado = servicio.getSnapshot() as Snapshot;
    expect(restaurado.settings.cashBookRules).toHaveLength(1);
    expect(restaurado.settings.cashBookRules![0].byKey['33:V'].glosa).toBe('Cobro personalizado');

    const sinRecalcular = servicio.setCashBookRules({
      recalcular: false,
      byKey: { '33:V': { ...reglaVenta, incluir: false } },
      manual,
      closing,
    }) as Snapshot;
    expect(sinRecalcular.settings.cashBookRules).toHaveLength(2);
    expect(sinRecalcular.settings.cashBookRules![1].effectiveFrom).toMatch(/^\d{4}-\d{2}$/);
    const textoSinVenta = servicio.exportCsv({
      kind: 'cash-book', params: { month: 12, year: anio },
    }) as string;
    expect(textoSinVenta).not.toContain('Cobro personalizado');
  });

  it('genera, edita y elimina ajustes al cierre art. 21 enlazados al movimiento origen', () => {
    const anio = servicio.getSnapshot().settings.workingYear;
    servicio.setCashAccounts({ codes: ['1010101'] });
    servicio.createManualJournal({
      date: `${anio}-11-10`,
      description: 'Gasto rechazado',
      entries: [
        { accountCode: '4010810', debit: 5000, credit: 0 },
        { accountCode: '1010101', debit: 0, credit: 5000 },
      ],
    });
    const manual = (servicio.getSnapshot() as Snapshot).journalEntries
      .find((entry) => entry.accountCode === '1010101' && entry.credit === 5000)!;

    const conAjuste = servicio.setCashBookTaxBaseExpanded({
      entryId: manual.id, taxBase: -5000, kind: 'a',
    }) as Snapshot;
    expect(conAjuste.journalEntries.find((entry) => entry.id === manual.id)?.taxBaseOverride).toBe(-5000);
    expect(conAjuste.closingAdjustments).toHaveLength(1);
    expect(conAjuste.closingAdjustments[0]).toMatchObject({
      sourceEntryId: manual.id, kind: 'a', amount: -5000, year: anio, date: `${anio}-12-31`,
    });
    const ajusteId = conAjuste.closingAdjustments[0].id;
    expect(() => servicio.setCashBookTaxBaseExpanded({ entryId: manual.id, taxBase: -5000, kind: 'b' }))
      .toThrow(/ya tiene un ajuste al cierre/);
    expect(() => servicio.setCashBookTaxBase({ entryId: manual.id, taxBase: -4000 }))
      .toThrow(/ajuste al cierre asociado/);

    const editado = servicio.updateClosingAdjustment({ id: ajusteId, kind: 'c', amount: -6000 }) as Snapshot;
    expect(editado.closingAdjustments[0]).toMatchObject({ kind: 'c', amount: -6000 });
    expect(editado.journalEntries.find((entry) => entry.id === manual.id)?.taxBaseOverride).toBe(-6000);
    expect(() => servicio.updateClosingAdjustment({ id: ajusteId, kind: 'c', amount: -6000.5 }))
      .toThrow(/número entero/);

    const texto = servicio.exportCsv({
      kind: 'cash-book', params: { month: 12, year: anio },
    }) as string;
    expect(texto).toContain('Ajuste al cierre');
    expect(texto).toContain('Art. 21 no gravado inciso segundo');
    expect(texto).toContain('Reposición art. 21 (a/c);6000');

    servicio.createManualJournal({
      date: `${anio}-11-11`,
      description: 'Otro gasto rechazado',
      entries: [
        { accountCode: '4010810', debit: 3000, credit: 0 },
        { accountCode: '1010101', debit: 0, credit: 3000 },
      ],
    });
    const segundo = (servicio.getSnapshot() as Snapshot).journalEntries
      .find((entry) => entry.accountCode === '1010101' && entry.credit === 3000)!;
    const conB = servicio.setCashBookTaxBaseExpanded({
      entryId: segundo.id, taxBase: -3000, kind: 'b',
    }) as Snapshot;
    const ajusteBId = conB.closingAdjustments.find((item) => item.sourceEntryId === segundo.id)!.id;
    servicio.updateClosingAdjustment({ id: ajusteId, kind: 'd', amount: -2000 });
    const textoAnexo = servicio.exportCsv({
      kind: 'cash-book', params: { month: 12, year: anio },
    }) as string;
    expect(textoAnexo).toContain('Ajustes al cierre (art. 21)');
    expect(textoAnexo).toContain(
      `31/12/${anio};Art. 21 inciso tercero;-2000;2000;Base gasto rechazado que afecta a los dueños;200`,
    );
    expect(textoAnexo).toContain('Art. 21 afecto inciso primero;-3000;3000;Base impuesto adicional 40%');
    expect(textoAnexo).toContain('Base impuesto adicional 40%;3000');
    expect(textoAnexo).toContain('Impuesto adicional 40%;1200');
    servicio.deleteClosingAdjustment({ id: ajusteBId });
    servicio.updateClosingAdjustment({ id: ajusteId, kind: 'c', amount: -6000 });

    servicio.deleteClosingAdjustment({ id: ajusteId });
    const revertido = servicio.getSnapshot() as Snapshot;
    expect(revertido.closingAdjustments).toHaveLength(0);
    expect(revertido.journalEntries.find((entry) => entry.id === manual.id)?.taxBaseOverride).toBeNull();
    expect(() => servicio.exportCsv({
      kind: 'cash-book', params: { month: 11, year: anio },
    })).toThrow(/sin determinar/);
  });

  it('guarda equivalencias NIIF por empresa y genera el estado de situación financiera', () => {
    servicio.createDocument(documento());
    const id = (servicio.getSnapshot() as Snapshot).documents[0].id;
    servicio.postDocument({ id, netAccount: '4010110' });

    const antes = servicio.getSnapshot() as Snapshot;
    const clientes = antes.accounts.find((account) => account.code === '1010401')!;
    const ivaCf = antes.accounts.find((account) => account.code === '1010802')!;
    const ingreso = antes.accounts.find((account) => account.code === '4010110')!;
    expect(antes.settings.niifEsfMapping[String(clientes.id)]).toBe('deudores_comerciales');

    const conMapa = servicio.setNiifEsfMapping({
      mapping: {
        [String(clientes.id)]: 'deudores_comerciales',
        [String(ivaCf.id)]: 'impuestos_corrientes',
      },
    }) as Snapshot;
    expect(conMapa.settings.niifEsfMapping[String(clientes.id)]).toBe('deudores_comerciales');
    expect(conMapa.settings.niifEsfMapping[String(ivaCf.id)]).toBe('impuestos_corrientes');
    expect(conMapa.settings.niifEsfMapping[String(ingreso.id)]).toBeUndefined();

    expect(() => servicio.setNiifEsfMapping({ mapping: { '999999': 'patrimonio' } }))
      .toThrow(/no pertenece al plan de cuentas activo/);
    expect(() => servicio.setNiifEsfMapping({ mapping: { [String(clientes.id)]: 'no_existe' } }))
      .toThrow(/clasificación NIIF seleccionada no es válida/);

    const texto = servicio.exportCsv({
      kind: 'niif-financial-position',
      params: { month: 12, year: inicial.settings.workingYear },
    }) as string;
    expect(texto).toContain('Estado de situación financiera (NIIF Pyme)');
    expect(texto).toContain('Deudores comerciales y otras cuentas por cobrar');
    expect(texto).toContain('Pasivos y activos por impuestos corrientes');
    expect(texto).toContain('Resultado del ejercicio');
    expect(texto).toContain('TOTAL ACTIVOS');
    expect(texto).toContain('TOTAL PASIVOS Y PATRIMONIO');
  });

  it('guarda equivalencias y exporta estado de resultados por función y por naturaleza', () => {
    const anio = inicial.settings.workingYear;
    servicio.setWorkingYear({ year: anio + 1 });
    servicio.createDocument(documento({ yearRegister: anio + 1, date: `${anio + 1}-12-01` }));
    const id = (servicio.getSnapshot() as Snapshot).documents[0].id;
    servicio.postDocument({ id, netAccount: '4010110' });

    const antes = servicio.getSnapshot() as Snapshot;
    const ingreso = antes.accounts.find((account) => account.code === '4010110')!;
    expect(antes.settings.niifErrFuncionMapping[String(ingreso.id)]).toBe('ingresos_ordinarios');

    const conMapa = servicio.setNiifErrMapping({
      kind: 'funcion',
      mapping: { [String(ingreso.id)]: 'otros_ingresos_funcion' },
    }) as Snapshot;
    expect(conMapa.settings.niifErrFuncionMapping[String(ingreso.id)]).toBe('otros_ingresos_funcion');

    const funcion = servicio.exportCsv({
      kind: 'niif-income-statement',
      params: { month: 12, year: anio + 1, kind: 'funcion', compare: 1 },
    }) as string;
    expect(funcion).toContain('Estado de resultados por función (NIIF Pyme)');
    expect(funcion).toContain('Ingresos de actividades ordinarias');
    expect(funcion).toContain('Ganancia Bruta');
    expect(funcion).toContain('Ganancias (pérdidas) del año');
    expect(funcion).toContain('Otros ingresos, por función');
    expect(funcion).toContain(`01/12/${anio + 1} al 31/12/${anio + 1}`);
    expect(funcion).toContain(`01/12/${anio} al 31/12/${anio}`);

    const naturaleza = servicio.exportCsv({
      kind: 'niif-income-statement',
      params: { month: 12, year: anio + 1, kind: 'naturaleza', compare: 1 },
    }) as string;
    expect(naturaleza).toContain('Estado de resultados por naturaleza (NIIF Pyme)');
    expect(naturaleza).toContain('Ganancias (pérdidas) de actividades operacionales');
    expect(naturaleza).toContain('Ganancia (pérdida) del periodo');
    expect(naturaleza).toContain(`01/12/${anio + 1} al 31/12/${anio + 1}`);
    expect(naturaleza).toContain(`01/12/${anio} al 31/12/${anio}`);
  });

  it('exporta ratios financieros con comparativo por año y reemplazo', () => {
    const anio = inicial.settings.workingYear;
    const snap = servicio.getSnapshot() as Snapshot;
    const porCodigo = (codigo: string) => snap.accounts.find((account) => account.code === codigo)!;
    servicio.setNiifEsfMapping({
      mapping: {
        [String(porCodigo('1010101').id)]: 'efectivo_equivalentes',
        [String(porCodigo('1010401').id)]: 'deudores_comerciales',
        [String(porCodigo('2010201').id)]: 'acreedores_comerciales',
      },
    });
    servicio.setNiifErrMapping({
      kind: 'funcion',
      mapping: { [String(porCodigo('4010110').id)]: 'ingresos_ordinarios' },
    });
    [anio, anio + 1].forEach((anioAsiento) => {
      servicio.createManualJournal({
        date: `${anioAsiento}-03-31`,
        description: 'Asiento ratios',
        entries: [
          { accountCode: '1010101', debit: 1000, credit: 0 },
          { accountCode: '1010401', debit: 600, credit: 0 },
          { accountCode: '2010201', debit: 0, credit: 800 },
          { accountCode: '4010110', debit: 0, credit: 800 },
        ],
      });
    });

    const texto = servicio.exportCsv({
      kind: 'financial-ratios',
      params: { month: 12, year: anio + 1, compare: 1 },
    }) as string;

    expect(texto).toContain('Ratios financieros (Especiales financieros)');
    expect(texto).toContain('Razón corriente');
    expect(texto).toContain('Prueba ácida');
    expect(texto).toContain('Cobertura de intereses');
    expect(texto).not.toContain('Detalle de cálculo');
    expect(texto).toContain(`31/12/${anio + 1}`);
    expect(texto).toContain(`31/12/${anio}`);
    expect(texto).toContain(`ERR 01/01/${anio + 1} al 31/12/${anio + 1}`);
    expect(texto).toContain(`ERR 01/01/${anio} al 31/12/${anio}`);
    expect(texto).not.toContain('Estado de situación financiera NIIF Pyme');
    expect(texto).not.toContain('Estado de resultados por función NIIF Pyme');
    expect(texto).not.toContain(';Fuente');
    expect(texto).toContain(`Fórmula;Reemplazo ${anio + 1};${anio + 1} · ESF al`);
    const linea = texto.split('\r\n').find((item) => item.startsWith('Liquidez;Razón corriente;veces;'));
    expect(linea).toBeTruthy();
    expect(linea).toContain(';$1.600 ÷ $800;2;2');

    const textoLimitado = servicio.exportCsv({
      kind: 'financial-ratios',
      params: { month: 12, year: anio + 1, compare: 5 },
    }) as string;
    expect(textoLimitado).toContain(`${anio} · ESF al 31/12/${anio}`);
    expect(textoLimitado).not.toContain(`${anio - 1} · ESF al`);
  });

  it('exporta documentos a CSV en formato de libro agrupado', () => {
    servicio.createDocument(documento());
    servicio.createDocument(documento({
      documentTypeId: 39, folio: 2, date: `${inicial.settings.workingYear}-12-15`,
      net: 50000, vatRec: 9500, total: 59500,
    }));
    const texto = servicio.exportCsv({
      kind: 'documents', params: { month: 12, year: inicial.settings.workingYear },
    }) as string;

    expect(typeof texto).toBe('string');
    expect(texto.startsWith('\uFEFF')).toBe(true);
    expect(texto).toContain('Tipo Documento');
    expect(texto).toContain('11111111-1');
    expect(texto).toContain('119000');
    expect(texto).toContain('59500');
    expect(texto).toContain('Subtotal');
    expect(texto).toContain('Total general');
    expect(texto).toContain('178500');

    const lineas = texto.split('\r\n');
    const factura = lineas.findIndex((linea) => linea.startsWith('33 - Factura'));
    const boleta = lineas.findIndex((linea) => linea.startsWith('39 - Boleta'));
    expect(factura).toBeGreaterThan(0);
    expect(boleta).toBeGreaterThan(factura);

    expect(() => servicio.exportCsv({ kind: 'desconocido' })).toThrow(/Tipo de exportación no soportado/);
  });

  it('exportRows devuelve las mismas filas de las que sale el CSV', () => {
    servicio.createDocument(documento());
    const params = { month: 12, year: inicial.settings.workingYear };
    const filas = servicio.exportRows({ kind: 'documents', params });
    const texto = servicio.exportCsv({ kind: 'documents', params }) as string;

    expect(Array.isArray(filas)).toBe(true);
    expect(filas[0][0]).toBe('Tipo Documento');
    expect(texto).toContain('11111111-1');
    expect((filas as unknown[][]).flat().map(String)).toContain('11111111-1');
    expect(() => servicio.exportRows({ kind: 'desconocido' })).toThrow(/Tipo de exportación no soportado/);
  });

  it('exporta el libro mayor fila a fila con saldo acumulado y totales', () => {
    const anio = inicial.settings.workingYear;
    const movimiento = (fecha: string, descripcion: string, debeCaja: number, haberCaja: number) => servicio.createManualJournal({
      date: fecha,
      description: descripcion,
      entries: [
        { accountCode: '1010101', debit: debeCaja, credit: haberCaja },
        { accountCode: '3010100', debit: haberCaja, credit: debeCaja },
      ],
    });
    movimiento(`${anio}-01-05`, 'FUERA antes', 1000, 0);
    movimiento(`${anio}-01-10`, 'DENTRO inicio', 1000, 0);
    movimiento(`${anio}-01-15`, 'DENTRO medio', 0, 400);
    movimiento(`${anio}-01-20`, 'DENTRO fin', 250, 0);
    movimiento(`${anio}-01-25`, 'FUERA despues', 999, 0);

    const params = { date_from: `${anio}-01-10`, date_to: `${anio}-01-20`, accountCode: '1010101' };
    const filas = servicio.exportRows({ kind: 'ledger', params }) as unknown[][];
    expect(filas[0]).toEqual(['N° Asiento', 'Fecha', 'Glosa', 'Cuenta', 'Debe', 'Haber', 'Saldo']);
    const datos = filas.slice(1, 4);
    expect(datos.map((fila) => fila[2])).toEqual(['DENTRO inicio', 'DENTRO medio', 'DENTRO fin']);
    expect(datos.map((fila) => fila[4])).toEqual([1000, 0, 250]);
    expect(datos.map((fila) => fila[5])).toEqual([0, 400, 0]);
    expect(datos.map((fila) => fila[6])).toEqual([1000, 600, 850]);
    expect(filas[4]).toEqual(Array(7).fill('---'));
    expect(filas[5][2]).toBe('TOTALES');
    expect(filas[5].slice(4)).toEqual([1250, 400, 850]);

    const legado = servicio.exportRows({
      kind: 'ledger',
      params: { year: anio, month: 1, accountCode: '1010101' },
    }) as unknown[][];
    expect(legado.slice(1, 6).map((fila) => fila[2])).toEqual([
      'FUERA antes', 'DENTRO inicio', 'DENTRO medio', 'DENTRO fin', 'FUERA despues',
    ]);

    const texto = servicio.exportCsv({ kind: 'ledger', params }) as string;
    expect(texto).toContain('Saldo');
    expect(texto).toContain('TOTALES');
    expect(texto).not.toContain('FUERA antes');
    expect(texto).not.toContain('FUERA despues');
  });

  it('exporta notas de crédito con signo negativo y detalle de impuestos opcional', () => {
    const anio = inicial.settings.workingYear;
    servicio.setEnabledModules({ modules: ['documents', 'document-book-detail'] });
    servicio.createDocument(documento());
    servicio.createDocument(documento({
      documentTypeId: 61, folio: 2, net: 100000, vatRec: 19000, total: 119000,
    }));
    servicio.createDocument(documento({
      folio: 3, net: 100000, vatRec: 19000, plusOthTax: 5000, total: 124000,
      otherTaxes: [{ code: '24', rate: 31.5, amount: 5000 }],
    }));
    servicio.createDocument(documento({
      folio: 4, net: 100000, vatRec: 19000, plusOthTax: 3000, total: 122000,
    }));

    const conDetalle = servicio.exportCsv({
      kind: 'documents', params: { month: 12, year: anio },
    }) as string;
    const lineas = conDetalle.split('\r\n');
    expect(lineas[0]).toContain('Impuesto 24');
    expect(lineas[0]).toContain('Otros Impuestos (sin detalle)');
    expect(lineas[0]).not.toContain('Otros Impuestos (+)');

    const nota = lineas.find((linea) => linea.startsWith(';2;'))!;
    expect(nota).toContain('-100000');
    expect(nota).toContain('-19000');
    expect(nota).toContain('-119000');
    expect(lineas.find((linea) => linea.startsWith(';3;'))).toContain('5000');
    expect(lineas.find((linea) => linea.startsWith(';4;'))).toContain('3000');

    servicio.setEnabledModules({ modules: ['documents'] });
    const sinDetalle = servicio.exportCsv({
      kind: 'documents', params: { month: 12, year: anio },
    }) as string;
    const encabezado = sinDetalle.split('\r\n')[0];
    expect(encabezado).toContain('Otros Impuestos (+)');
    expect(encabezado).not.toContain('Impuesto 24');
    expect(encabezado).not.toContain('Otros Impuestos (sin detalle)');
  });

  it('bloquea importaciones y documentos anteriores al inicio de actividades', () => {
    const anio = inicial.settings.workingYear;
    const conEmpresa = servicio.createOwner({
      rut: '22222222-2',
      name: 'Empresa Tardia',
      startMonth: 12,
      startYear: anio,
    }) as Snapshot;
    const empresa = conEmpresa.owners.find((owner) => owner.rut === '22222222-2')!;
    servicio.activateOwner({ id: empresa.id });

    const csv = [
      'Tipo Doc;RUT Proveedor;Razon Social;Folio;Fecha Docto;Monto Exento;Monto Neto;Monto IVA;Monto Total',
      `33;11111111-1;Proveedor Uno;1;15/11/${anio};0;100000;19000;119000`,
    ].join('\n');
    const preview = servicio.previewImport({
      kind: 'purchases', text: csv, month: 11, year: anio,
    });

    expect(preview.valid).toBe(false);
    expect(preview.issues.period?.join(' ')).toMatch(/anterior al inicio de actividades/);
    expect(preview.rows[0].__errors.join(' ')).toMatch(/anterior al inicio de actividades/);
    expect(() => servicio.confirmImport({
      kind: 'purchases', rows: preview.rows, month: 11, year: anio,
    })).toThrow(/No se importó ningún documento/);
    expect((servicio.getSnapshot() as Snapshot).documents).toHaveLength(0);
    expect(() => servicio.createDocument(documento({
      monthRegister: 11,
      date: `${anio}-11-15`,
    }))).toThrow(/anterior al inicio de actividades/);
  });

  it('cierra y reabre periodos por año de forma secuencial', () => {
    const anio = inicial.settings.workingYear;
    expect(() => servicio.closePeriod({ year: anio + 1 })).toThrow(/Primero debes cerrar el año/);

    const cerrado = servicio.closePeriod({ year: anio }) as Snapshot;
    const periodo = cerrado.periods.find((item) => item.ownerId === cerrado.settings.activeOwnerId && item.year === anio);
    expect(periodo).toMatchObject({ year: anio, reopenedAt: null });
    expect('month' in (periodo as unknown as Record<string, unknown>)).toBe(false);
    expect(() => servicio.createDocument(documento({ date: `${anio}-05-10`, monthRegister: 5 }))).toThrow(/año .* está cerrado/i);

    const reabierto = servicio.reopenPeriod({ year: anio }) as Snapshot;
    const periodoAbierto = reabierto.periods.find((item) => item.ownerId === reabierto.settings.activeOwnerId && item.year === anio);
    expect(periodoAbierto?.reopenedAt).not.toBeNull();

    const creado = servicio.createDocument(documento({ date: `${anio}-05-10`, monthRegister: 5, folio: 99 })) as Snapshot;
    expect(creado.documents.some((doc) => doc.folio === 99)).toBe(true);
  });

  it('bloquea centralizaciones anteriores al inicio de actividades', () => {
    const anio = inicial.settings.workingYear;
    const conEmpresa = servicio.createOwner({
      rut: '33333333-3',
      name: 'Empresa Centralizacion',
      startMonth: 12,
      startYear: anio,
    }) as Snapshot;
    const empresa = conEmpresa.owners.find((owner) => owner.rut === '33333333-3')!;
    servicio.activateOwner({ id: empresa.id });

    const csv = [
      'Tipo Doc;RUT Proveedor;Razon Social;Folio;Fecha Docto;Fecha Recepcion;Monto Exento;Monto Neto;Monto IVA;Monto Total',
      `33;11111111-1;Proveedor Uno;1;15/12/${anio};15/11/${anio};0;100000;19000;119000`,
    ].join('\n');
    const preview = servicio.previewImport({
      kind: 'purchases', text: csv, month: 12, year: anio,
    });

    expect(preview.valid).toBe(false);
    expect(preview.issues.dateCentralize?.join(' ')).toMatch(/anterior al inicio de actividades/);
    expect(preview.rows[0].__errorFields.dateCentralize).toEqual(
      expect.arrayContaining([expect.stringMatching(/anterior al inicio de actividades/)]),
    );
    expect(() => servicio.confirmImport({
      kind: 'purchases', rows: preview.rows, month: 12, year: anio,
    })).toThrow(/No se importó ningún documento/);
    expect((servicio.getSnapshot() as Snapshot).documents).toHaveLength(0);

    expect(() => servicio.createDocument(documento({
      dateCentralize: `${anio}-11-15`,
    }))).toThrow(/fecha de centralización.*anterior al inicio de actividades/i);

    const generico = [
      'Tipo Doc;Tipo V/C;RUT Proveedor;Razon Social;Folio;Fecha Docto;Fecha Recepcion;Mes Registro;Año Registro;Monto Exento;Monto Neto;Monto IVA;Monto Total',
      `33;C;11111111-1;Proveedor Uno;2;15/12/${anio};15/11/${anio};12;${anio};0;100000;19000;119000`,
    ].join('\n');
    expect(() => servicio.importGenericCsv({ text: generico }))
      .toThrow(/fecha de centralización.*anterior al inicio de actividades/i);
  });

  it('valida filas editadas y devuelve errores por celda', () => {
    const anio = inicial.settings.workingYear;
    const csv = [
      'Tipo Doc;RUT Receptor;Folio;Fecha Docto;Monto Exento;Monto Neto;Monto IVA;Monto Total',
      `39;11111111-1;;15/12/${anio};0;100000;19000;119000`,
    ].join('\n');
    const preview = servicio.previewImport({
      kind: 'sales-boleta', text: csv, month: 12, year: anio,
    });

    expect(preview.valid).toBe(false);
    expect(preview.rows[0].__errorFields.folio).toEqual(
      expect.arrayContaining([expect.stringMatching(/Folio/)]),
    );

    const fixed = preview.rows.map((row: Record<string, unknown>) => ({
      ...row,
      Folio: '7',
      folio: '7',
    }));
    const validation = servicio.validateImport({
      kind: 'sales-boleta', rows: fixed, month: 12, year: anio,
    });
    expect(validation.valid).toBe(true);
    expect(validation.rows[0].__errors).toEqual([]);
  });

  it('rechaza documentos tipo 52 al crearlos y al importarlos', () => {
    const anio = inicial.settings.workingYear;
    expect(() => servicio.createDocument(documento({ documentTypeId: 52 })))
      .toThrow(/guías de despacho/);

    const csv = [
      'Tipo Doc;RUT Receptor;Folio;Fecha Docto;Monto Exento;Monto Neto;Monto IVA;Monto Total',
      `52;11111111-1;9;15/12/${anio};0;100000;19000;119000`,
    ].join('\n');
    const preview = servicio.previewImport({
      kind: 'sales-boleta', text: csv, month: 12, year: anio,
    });
    expect(preview.valid).toBe(false);
    expect(preview.rows[0].__errorFields.documentTypeId).toEqual(
      expect.arrayContaining([expect.stringMatching(/guías de despacho/)]),
    );
    expect((servicio.getSnapshot() as Snapshot).documents).toHaveLength(0);
  });

  it('informa todas las filas rechazadas al confirmar una importación', () => {
    const anio = inicial.settings.workingYear;
    const csv = [
      'Tipo Doc;RUT Receptor;Folio;Fecha Docto;Monto Exento;Monto Neto;Monto IVA;Monto Total',
      `39;11111111-1;;15/12/${anio};0;100000;19000;119000`,
      `39;22222222-2;2;15/12/${anio};0;100000;19000;118000`,
    ].join('\n');
    const preview = servicio.previewImport({
      kind: 'sales-boleta', text: csv, month: 12, year: anio,
    });

    expect(preview.valid).toBe(false);
    expect(() => servicio.confirmImport({
      kind: 'sales-boleta', rows: preview.rows, month: 12, year: anio,
    })).toThrow(/fila 1/);
    expect(() => servicio.confirmImport({
      kind: 'sales-boleta', rows: preview.rows, month: 12, year: anio,
    })).toThrow(/fila 2/);
    expect((servicio.getSnapshot() as Snapshot).documents).toHaveLength(0);
  });

  it('exporta e importa el estado JSON', () => {
    servicio.createDocument(documento());
    servicio.createManualJournal({
      date: `${inicial.settings.workingYear}-12-10`,
      description: 'Aporte de capital',
      entries: [
        { accountCode: '1010101', debit: 5000, credit: 0 },
        { accountCode: '3010100', debit: 0, credit: 5000 },
      ],
    });
    const manual = (servicio.getSnapshot() as Snapshot).journalEntries
      .find((entry) => entry.accountCode === '1010101')!;
    servicio.setCashBookTaxBase({ entryId: manual.id, taxBase: -1500 });
    const texto = servicio.exportJson() as string;
    expect(JSON.parse(texto).documents).toHaveLength(1);

    servicio.reset();
    expect((servicio.getSnapshot() as Snapshot).documents).toHaveLength(0);

    const importado = servicio.importJson({ text: texto }) as Snapshot;
    expect(importado.documents).toHaveLength(1);
    expect(importado.documents[0]).toMatchObject({ folio: 1, total: 119000 });
    expect(importado.journalEntries.find((entry: any) => entry.accountCode === '1010101')?.taxBaseOverride)
      .toBe(-1500);
    expect(() => servicio.importJson({ text: '{' })).toThrow(/JSON ingresado no es válido/);

    const conLegado = JSON.parse(texto) as { settings: { utmValues: Record<string, string> } };
    conLegado.settings.utmValues.utm_2026_01 = '69751.00';
    const importadoLegacy = servicio.importJson({ text: JSON.stringify(conLegado) }) as Snapshot;
    expect(importadoLegacy.settings.utmValues?.utm_2026_01).toBe('69751');

    conLegado.settings.utmValues.utm_2026_01 = '69751.50';
    expect(() => servicio.importJson({ text: JSON.stringify(conLegado) })).toThrow(/enteros positivos/);
  });

  it('restaura la siembra inicial al reiniciar', () => {
    servicio.createOwner({
      rut: '12345678-9', name: 'Nueva Empresa',
      startMonth: 1, startYear: inicial.settings.workingYear,
    });
    servicio.createDocument(documento());

    const reiniciado = servicio.reset() as Snapshot;
    expect(reiniciado.owners).toHaveLength(1);
    expect(reiniciado.owners[0]).toMatchObject({ rut: '55555555-5', isActive: true });
    expect(reiniciado.accounts).toHaveLength(130);
    expect(reiniciado.documents).toHaveLength(0);
    expect(reiniciado.journals).toHaveLength(0);
    expect(reiniciado.journalEntries).toHaveLength(0);
    expect(reiniciado.settings.activeOwnerId).toBe(reiniciado.owners[0].id);
    expect(reiniciado.settings.utmValues?.['utm_2026_01']).toBe('69751');
  });

  it('importación de asientos detecta cuentas faltantes y permite crearlas al confirmar', () => {
    const anio = inicial.settings.workingYear;
    const csv = [
      'N° Asiento,Fecha,Glosa / Descripción,Código Cuenta,Nombre Cuenta,Debe,Haber',
      `1,01/03/${anio},Asiento nuevo,9999999,Cuenta nueva importada,1000,0`,
      `1,01/03/${anio},Asiento nuevo,1010101,Caja,0,1000`,
    ].join('\n');

    const preview = servicio.previewJournalImport({ text: csv }) as any;
    expect(preview.valid).toBe(false);
    expect(preview.missingAccounts).toEqual([
      { code: '9999999', name: 'Cuenta nueva importada', category: 'ganancia', rowCount: 1 },
    ]);
    expect(preview.issues.general).toContain('La cuenta contable 9999999 no existe para la empresa activa.');

    const validada = servicio.validateJournalImport({ rows: preview.rows, createMissingAccounts: true }) as any;
    expect(validada.valid).toBe(true);
    expect(validada.missingAccounts[0]).toMatchObject({ code: '9999999', name: 'Cuenta nueva importada' });
    expect(validada.notices.join(' ')).toContain('Se creará la cuenta 9999999 - Cuenta nueva importada (ganancia)');

    const confirmado = servicio.confirmJournalImport({ rows: preview.rows, createMissingAccounts: true }) as Snapshot;
    const creada = confirmado.accounts.find((account) => account.code === '9999999');
    expect(creada).toMatchObject({ name: 'Cuenta nueva importada', category: 'ganancia' });
    expect(confirmado.journals).toHaveLength(1);
    expect(confirmado.journalEntries.filter((entry) => entry.accountCode === '9999999')).toHaveLength(1);
  });

  it('importación de asientos no crea cuentas faltantes sin confirmación explícita', () => {
    const anio = inicial.settings.workingYear;
    const csv = [
      'N° Asiento,Fecha,Glosa / Descripción,Código Cuenta,Nombre Cuenta,Debe,Haber',
      `1,01/03/${anio},Asiento nuevo,9999998,Cuenta no creada,1000,0`,
      `1,01/03/${anio},Asiento nuevo,1010101,Caja,0,1000`,
    ].join('\n');
    const preview = servicio.previewJournalImport({ text: csv }) as any;

    expect(() => servicio.confirmJournalImport({ rows: preview.rows })).toThrow(/9999998/);
    const despues = servicio.getSnapshot() as Snapshot;
    expect(despues.accounts.find((account) => account.code === '9999998')).toBeUndefined();
    expect(despues.journals).toHaveLength(0);
  });

  it('importación de asientos bloquea creación cuando el código faltante tiene nombres conflictivos', () => {
    const anio = inicial.settings.workingYear;
    const csv = [
      'N° Asiento,Fecha,Glosa / Descripción,Código Cuenta,Nombre Cuenta,Debe,Haber',
      `1,01/03/${anio},Asiento nuevo,9999997,Nombre uno,500,0`,
      `1,01/03/${anio},Asiento nuevo,1010101,Caja,0,500`,
      `2,02/03/${anio},Otro asiento,9999997,Nombre dos,1000,0`,
      `2,02/03/${anio},Otro asiento,1010101,Caja,0,1000`,
    ].join('\n');

    const preview = servicio.previewJournalImport({ text: csv }) as any;
    expect(preview.valid).toBe(false);
    expect(preview.issues.general).toContain('El código de cuenta 9999997 aparece con nombres distintos en el archivo. Usa un solo nombre para poder crearla.');
    expect(() => servicio.confirmJournalImport({ rows: preview.rows, createMissingAccounts: true })).toThrow(/nombres distintos/);
    const despues = servicio.getSnapshot() as Snapshot;
    expect(despues.accounts.find((account) => account.code === '9999997')).toBeUndefined();
    expect(despues.journals).toHaveLength(0);
  });

  it('marca con imported solo los asientos confirmados con la marca de ContaRJ', () => {
    const anio = inicial.settings.workingYear;
    const csv = [
      'N° Asiento,Fecha,Glosa / Descripción,Código Cuenta,Nombre Cuenta,Debe,Haber',
      `1,01/03/${anio},Asiento genérico,1010101,Caja,1000,0`,
      `1,01/03/${anio},Asiento genérico,3010100,Capital,0,1000`,
      `2,02/03/${anio},Asiento ContaRJ,1010101,Caja,2000,0`,
      `2,02/03/${anio},Asiento ContaRJ,3010100,Capital,0,2000`,
    ].join('\n');
    const preview = servicio.previewJournalImport({ text: csv }) as any;
    expect(preview.valid).toBe(true);

    const confirmado = servicio.confirmJournalImport({ rows: preview.rows, imported: true }) as Snapshot;
    expect(confirmado.journals).toHaveLength(2);
    expect(confirmado.journals.every((journal) => journal.imported)).toBe(true);

    const csv2 = [
      'N° Asiento,Fecha,Glosa / Descripción,Código Cuenta,Nombre Cuenta,Debe,Haber',
      `3,03/03/${anio},Asiento CSV,1010101,Caja,3000,0`,
      `3,03/03/${anio},Asiento CSV,3010100,Capital,0,3000`,
    ].join('\n');
    const preview2 = servicio.previewJournalImport({ text: csv2 }) as any;
    const confirmado2 = servicio.confirmJournalImport({ rows: preview2.rows }) as Snapshot;
    const nuevo = confirmado2.journals.find((journal) => journal.entryNumber === 3);
    expect(nuevo?.imported).toBe(false);
  });

  it('exporta asientos importados de otro año cuando se filtra por fecha de centralización', () => {
    const anio = inicial.settings.workingYear;
    const csv = [
      'N° Asiento,Fecha,Glosa / Descripción,Código Cuenta,Nombre Cuenta,Debe,Haber',
      `1,22/09/${anio},Asiento RJ septiembre,1010101,Caja,1000,0`,
      `1,22/09/${anio},Asiento RJ septiembre,3010100,Capital,0,1000`,
    ].join('\n');
    const preview = servicio.previewJournalImport({ text: csv, imported: true }) as any;
    servicio.confirmJournalImport({ rows: preview.rows, imported: true });
    servicio.setWorkingYear({ year: anio + 1 });

    const sinFiltro = servicio.exportCsv({ kind: 'system-journals', params: {} }) as string;
    expect(sinFiltro).not.toContain('Asiento RJ septiembre');

    const filtrado = servicio.exportCsv({
      kind: 'system-journals',
      params: { date_from: `${anio}-01-01`, date_to: `${anio}-12-31` },
    }) as string;
    expect(filtrado).toContain('Asiento RJ septiembre');
  });

  it('el CSV de asientos del sistema no exporta el atributo imported', () => {
    const anio = inicial.settings.workingYear;
    const csv = [
      'N° Asiento,Fecha,Glosa / Descripción,Código Cuenta,Nombre Cuenta,Debe,Haber',
      `1,01/03/${anio},Asiento ContaRJ,1010101,Caja,1000,0`,
      `1,01/03/${anio},Asiento ContaRJ,3010100,Capital,0,1000`,
    ].join('\n');
    const preview = servicio.previewJournalImport({ text: csv }) as any;
    servicio.confirmJournalImport({ rows: preview.rows, imported: true });

    const libro = servicio.exportCsv({ kind: 'system-journals' }) as string;
    expect(libro.split('\r\n')[0]).toBe('\uFEFFAsiento ID;Fecha;Glosa;Doc V/C ID;Estado;Codigo Cuenta;Componente;Debe;Haber');
    expect(libro).not.toContain('Importado');
    expect(libro).not.toContain('imported');
  });

  it('el kind PDF de asientos usa entryNumber y el CSV conserva el ID interno', () => {
    const anio = inicial.settings.workingYear;
    const entradas = [
      { accountCode: '1010101', debit: 1000, credit: 0 },
      { accountCode: '4010110', debit: 0, credit: 1000 },
    ];
    servicio.createManualJournal({ date: `${anio}-01-15`, description: 'Asiento año uno', entries: entradas });
    servicio.setWorkingYear({ year: anio + 1 });
    const conSegundo = servicio.createManualJournal({
      date: `${anio + 1}-01-15`,
      description: 'Asiento año dos',
      entries: entradas,
    }) as Snapshot;
    const segundo = conSegundo.journals.find((journal) => journal.description === 'Asiento año dos')!;
    expect(segundo.id).not.toBe(segundo.entryNumber);

    const filasCsv = servicio.exportRows({ kind: 'system-journals', params: {} }) as Array<Array<string | number>>;
    expect(filasCsv[1][0]).toBe(segundo.id);
    const filasPdf = servicio.exportRows({ kind: 'system-journals-pdf', params: {} }) as Array<Array<string | number>>;
    expect(filasPdf[1][0]).toBe(segundo.entryNumber);
    expect(filasCsv[1][1]).toBe(`${anio + 1}-01-15`);
    expect(filasPdf[1][1]).toBe(`${anio + 1}-01-15`);
  });

  it('exportJson/importJson conserva el atributo imported', () => {
    const anio = inicial.settings.workingYear;
    const csv = [
      'N° Asiento,Fecha,Glosa / Descripción,Código Cuenta,Nombre Cuenta,Debe,Haber',
      `1,01/03/${anio},Asiento ContaRJ,1010101,Caja,1000,0`,
      `1,01/03/${anio},Asiento ContaRJ,3010100,Capital,0,1000`,
    ].join('\n');
    const preview = servicio.previewJournalImport({ text: csv }) as any;
    servicio.confirmJournalImport({ rows: preview.rows, imported: true });
    const texto = servicio.exportJson() as string;

    servicio.reset();
    const restaurado = servicio.importJson({ text: texto }) as Snapshot;
    expect(restaurado.journals).toHaveLength(1);
    expect(restaurado.journals[0].imported).toBe(true);
  });

  describe('numeración de asientos importados', () => {
    function asientoExistente(anio: number): void {
      servicio.createManualJournal({
        date: `${anio}-01-15`,
        description: 'Asiento existente',
        entries: [
          { accountCode: '1010101', debit: 1000, credit: 0 },
          { accountCode: '4010110', debit: 0, credit: 1000 },
        ],
      });
    }

    function csvAsientos(anio: number, numeros: number[]): string {
      return [
        'N° Asiento,Fecha,Glosa / Descripción,Código Cuenta,Nombre Cuenta,Debe,Haber',
        ...numeros.flatMap((numero) => [
          `${numero},01/03/${anio},Asiento ${numero},1010101,Caja,500,0`,
          `${numero},01/03/${anio},Asiento ${numero},4010110,Ingresos,0,500`,
        ]),
      ].join('\n');
    }

    it('propone el menor número libre y lo guarda tal como se muestra en la grilla', () => {
      const anio = inicial.settings.workingYear;
      asientoExistente(anio);
      asientoExistente(anio);
      const preview = servicio.previewJournalImport({ text: csvAsientos(anio, [1, 2]) }) as any;
      expect(preview.valid).toBe(true);
      expect(preview.rows.map((row: any) => row.nasiento)).toEqual(['3', '3', '4', '4']);
      expect(preview.notices.join(' ')).toContain(`Año ${anio}: se propusieron los asientos N° 3 a 4`);

      const confirmado = servicio.confirmJournalImport({ rows: preview.rows }) as Snapshot;
      const numeros = confirmado.journals.map((journal) => journal.entryNumber).sort((a, b) => a - b);
      expect(numeros).toEqual([1, 2, 3, 4]);
    });

    it('rellena los huecos existentes antes de continuar al final', () => {
      const anio = inicial.settings.workingYear;
      asientoExistente(anio);
      asientoExistente(anio);
      asientoExistente(anio);
      const conHueco = servicio.deleteJournal({ id: (servicio.getSnapshot() as Snapshot).journals.find((journal) => journal.entryNumber === 2)!.id }) as Snapshot;
      expect(conHueco.journals.map((journal) => journal.entryNumber).sort((a, b) => a - b)).toEqual([1, 3]);

      const preview = servicio.previewJournalImport({ text: csvAsientos(anio, [1]) }) as any;
      expect(preview.rows.map((row: any) => row.nasiento)).toEqual(['2', '2']);
      const confirmado = servicio.confirmJournalImport({ rows: preview.rows }) as Snapshot;
      expect(confirmado.journals.map((journal) => journal.entryNumber).sort((a, b) => a - b)).toEqual([1, 2, 3]);
    });

    it('numera de forma independiente por empresa y por año', () => {
      const anio = inicial.settings.workingYear;
      asientoExistente(anio);
      const otra = servicio.createOwner({
        rut: '22222222-2',
        name: 'Otra Empresa',
        startMonth: 1,
        startYear: anio,
      }) as Snapshot;
      const empresa = otra.owners.find((owner) => owner.rut === '22222222-2')!;
      servicio.activateOwner({ id: empresa.id });

      const preview = servicio.previewJournalImport({ text: csvAsientos(anio, [5]) }) as any;
      expect(preview.rows.map((row: any) => row.nasiento)).toEqual(['1', '1']);
    });

    it('omite las filas con Debe y Haber en cero sin marcarlas como error', () => {
      const anio = inicial.settings.workingYear;
      const csv = [
        'N° Asiento,Fecha,Glosa / Descripción,Código Cuenta,Nombre Cuenta,Debe,Haber',
        `1,01/03/${anio},Asiento con línea vacía,1010101,Caja,500,0`,
        `1,01/03/${anio},Asiento con línea vacía,4010110,Ingresos,0,500`,
        `1,01/03/${anio},Asiento con línea vacía,1010101,Caja,0,0`,
      ].join('\n');
      const preview = servicio.previewJournalImport({ text: csv }) as any;
      expect(preview.valid).toBe(true);
      expect(preview.issues).toEqual({});
      expect(preview.rows[2].__ignored).toBe(true);
      expect(preview.totalDebit).toBe(500);

      const confirmado = servicio.confirmJournalImport({ rows: preview.rows }) as Snapshot;
      expect(confirmado.journals).toHaveLength(1);
      expect(confirmado.journalEntries).toHaveLength(2);
    });

    it('rechaza un N° Asiento editado que ya existe en el año', () => {
      const anio = inicial.settings.workingYear;
      asientoExistente(anio);
      const preview = servicio.previewJournalImport({ text: csvAsientos(anio, [1]) }) as any;
      expect(preview.rows.map((row: any) => row.nasiento)).toEqual(['2', '2']);

      preview.rows.forEach((row: any) => {
        row.nasiento = '1';
      });
      const validada = servicio.validateJournalImport({ rows: preview.rows }) as any;
      expect(validada.valid).toBe(false);
      expect(validada.issues.general.join(' ')).toContain(`El asiento N° 1 del año ${anio} ya existe para la empresa activa.`);
      expect(() => servicio.confirmJournalImport({ rows: preview.rows })).toThrow(/ya existe/);
    });

    it('permite repetir el N° 1 en años distintos del mismo archivo', () => {
      const anio = inicial.settings.workingYear;
      servicio.setWorkingYear({ year: anio + 1 });
      const csv = [
        'N° Asiento,Fecha,Glosa / Descripción,Código Cuenta,Nombre Cuenta,Debe,Haber',
        `1,01/03/${anio},Asiento año anterior,1010101,Caja,500,0`,
        `1,01/03/${anio},Asiento año anterior,4010110,Ingresos,0,500`,
        `1,01/03/${anio + 1},Asiento año actual,1010101,Caja,700,0`,
        `1,01/03/${anio + 1},Asiento año actual,4010110,Ingresos,0,700`,
      ].join('\n');
      const preview = servicio.previewJournalImport({ text: csv }) as any;
      expect(preview.groupCount).toBe(2);
      expect(preview.rows[0].__groupLabel).toBe('Asiento N° 1');
      expect(preview.rows[2].__groupLabel).toBe('Asiento N° 1');
    });

    it('marca como error los asientos con contenido idéntico en el importador CSV genérico', () => {
      const anio = inicial.settings.workingYear;
      const csv = [
        'N° Asiento,Fecha,Glosa / Descripción,Código Cuenta,Nombre Cuenta,Debe,Haber',
        `37,01/03/${anio},Pago,1010101,Caja,500,0`,
        `37,01/03/${anio},Pago,4010110,Ingresos,0,500`,
        `38,01/03/${anio},Pago,1010101,Caja,500,0`,
        `38,01/03/${anio},Pago,4010110,Ingresos,0,500`,
      ].join('\n');
      const preview = servicio.previewJournalImport({ text: csv }) as any;
      expect(preview.valid).toBe(false);
      expect(preview.issues.general.join(' ')).toContain('está duplicado en el archivo');
    });

    it('avisa sin error los asientos con contenido idéntico al importar desde ContaRJ', () => {
      const anio = inicial.settings.workingYear;
      const csv = [
        'N° Asiento,Fecha,Glosa / Descripción,Código Cuenta,Nombre Cuenta,Debe,Haber',
        `37,01/03/${anio},Pago,1010101,Caja,500,0`,
        `37,01/03/${anio},Pago,4010110,Ingresos,0,500`,
        `38,01/03/${anio},Pago,1010101,Caja,500,0`,
        `38,01/03/${anio},Pago,4010110,Ingresos,0,500`,
      ].join('\n');
      const preview = servicio.previewJournalImport({ text: csv, imported: true }) as any;
      expect(preview.valid).toBe(true);
      expect(preview.groupCount).toBe(2);
      expect(preview.issues).toEqual({});
      expect(preview.notices.join(' ')).toContain('No es un error: se importará igualmente');

      const confirmado = servicio.confirmJournalImport({ rows: preview.rows, imported: true }) as Snapshot;
      expect(confirmado.journals).toHaveLength(2);
    });

    it('separa asientos con el mismo N° y fechas distintas al importar desde ContaRJ', () => {
      const anio = inicial.settings.workingYear;
      const csv = [
        'N° Asiento,Fecha,Glosa / Descripción,Código Cuenta,Nombre Cuenta,Debe,Haber',
        `56,01/03/${anio},Pago,1010101,Caja,500,0`,
        `56,01/03/${anio},Pago,4010110,Ingresos,0,500`,
        `56,02/03/${anio},Cobro,1010101,Caja,700,0`,
        `56,02/03/${anio},Cobro,4010110,Ingresos,0,700`,
      ].join('\n');
      const preview = servicio.previewJournalImport({ text: csv, imported: true }) as any;
      expect(preview.valid).toBe(true);
      expect(preview.groupCount).toBe(2);
      expect(preview.issues).toEqual({});
      expect(preview.notices.join(' ')).not.toContain('no coinciden');
      expect(preview.notices.join(' ')).toContain('El asiento N° 56 aparece 2 veces');
      expect(preview.rows.map((row: any) => row.nasiento)).toEqual(['1', '1', '2', '2']);

      const confirmado = servicio.confirmJournalImport({ rows: preview.rows, imported: true }) as Snapshot;
      expect(confirmado.journals).toHaveLength(2);
    });

    it('mantiene el error de fechas distintas en el importador CSV genérico', () => {
      const anio = inicial.settings.workingYear;
      const csv = [
        'N° Asiento,Fecha,Glosa / Descripción,Código Cuenta,Nombre Cuenta,Debe,Haber',
        `56,01/03/${anio},Pago,1010101,Caja,500,0`,
        `56,01/03/${anio},Pago,4010110,Ingresos,0,500`,
        `56,02/03/${anio},Cobro,1010101,Caja,700,0`,
        `56,02/03/${anio},Cobro,4010110,Ingresos,0,700`,
      ].join('\n');
      const preview = servicio.previewJournalImport({ text: csv }) as any;
      expect(preview.valid).toBe(false);
      expect(preview.issues.general.join(' ')).toContain('Las fechas del asiento N° 56 no coinciden.');
    });

    it('no conserva el N° original en las filas omitidas por estar en cero', () => {
      const anio = inicial.settings.workingYear;
      const csv = [
        'N° Asiento,Fecha,Glosa / Descripción,Código Cuenta,Nombre Cuenta,Debe,Haber',
        `56,01/03/${anio},Pago,1010101,Caja,500,0`,
        `56,01/03/${anio},Pago,4010110,Ingresos,0,500`,
        `56,01/03/${anio},Pago,1010101,Caja,0,0`,
      ].join('\n');
      const preview = servicio.previewJournalImport({ text: csv }) as any;
      expect(preview.valid).toBe(true);
      expect(preview.rows[2].__ignored).toBe(true);
      expect(preview.rows[2].nasiento).toBe('');
    });
  });
});
