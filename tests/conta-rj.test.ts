import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const requireDesdeAqui = createRequire(import.meta.url);
const { convertContaRj } = requireDesdeAqui('../electron/db/compat/conta-rj.cjs') as {
  convertContaRj: (input: Buffer) => { text: string; count: number };
};
const { createDatabase } = requireDesdeAqui('../electron/db/connection.cjs') as {
  createDatabase: (ruta?: string) => unknown;
};
const { createService } = requireDesdeAqui('../electron/db/service.cjs') as {
  createService: (db: unknown) => {
    convertContaRj: (payload: { bytes: ArrayBuffer }) => { text: string; count: number };
    previewJournalImport: (payload: { text: string; imported?: boolean }) => {
      headers: string[];
      rows: unknown[];
      valid: boolean;
      notices: string[];
    };
    confirmJournalImport: (payload: {
      rows: unknown[];
      createMissingAccounts?: boolean;
      imported?: boolean;
    }) => { journals: Array<{ imported: boolean }> };
  };
};

const SAMPLE = [
  'COMPROBANTES INGRESADOS EL;01-03-2026',
  '1;ASIENTOS DE DIARIO;000123;Apertura de ejercicio',
  '1;110100;;;Caja;0;1.234.567,00;0',
  '2;410100;;;Ingresos;0;0;1.234.567',
  '',
].join('\r\n');

describe('convertidor ContaRJ', () => {
  it('convierte el libro diario al formato del importador', () => {
    const result = convertContaRj(Buffer.from(SAMPLE, 'utf8'));
    expect(result.count).toBe(2);
    expect(result.text.startsWith('\uFEFFN° Asiento;Fecha;Glosa / Descripción;Código Cuenta;Nombre Cuenta;Debe;Haber')).toBe(true);
    expect(result.text).toContain('000123;01/03/2026;Apertura de ejercicio;110100;Caja;1234567;0');
    expect(result.text).toContain('000123;01/03/2026;Apertura de ejercicio;410100;Ingresos;0;1234567');
  });

  it('detecta archivos con codificación distinta de UTF-8', () => {
    const content = 'COMPROBANTES INGRESADOS EL;01-03-2026\r\n1;ASIENTOS DE DIARIO;7;Año 2026\r\n1;110100;;;Caja;0;10,50;0\r\n';
    const result = convertContaRj(Buffer.from(content, 'latin1'));
    expect(result.count).toBe(1);
    expect(result.text).toContain('Año 2026');
    expect(result.text).toContain(';Caja;10.5;0');
  });

  it('expone la conversión desde el servicio y rechaza archivos sin asientos', () => {
    const servicio = createService(createDatabase(':memory:'));
    const convertido = servicio.convertContaRj({ bytes: new TextEncoder().encode(SAMPLE).buffer });
    expect(convertido.count).toBe(2);

    const preview = servicio.previewJournalImport({ text: convertido.text });
    expect(preview.headers).toEqual(['N° Asiento', 'Fecha', 'Glosa / Descripción', 'Código Cuenta', 'Nombre Cuenta', 'Debe', 'Haber']);
    expect(preview.rows).toHaveLength(2);

    expect(() => servicio.convertContaRj({ bytes: new TextEncoder().encode('sin asientos').buffer }))
      .toThrow(/No se encontraron asientos/);
  });

  it('omite las líneas con Debe y Haber en cero al pasar por la previsualización', () => {
    const anio = new Date().getFullYear();
    const muestra = [
      `COMPROBANTES INGRESADOS EL;01-03-${anio}`,
      '1;ASIENTOS DE DIARIO;000123;Apertura de ejercicio',
      '1;1010101;;;Caja;0;1.000;0',
      '1;1010101;;;Caja;0;0;0',
      '2;4010110;;;Ingresos;0;0;1.000',
      '',
    ].join('\r\n');
    const servicio = createService(createDatabase(':memory:'));
    const convertido = servicio.convertContaRj({ bytes: new TextEncoder().encode(muestra).buffer });
    expect(convertido.count).toBe(3);
    const preview = servicio.previewJournalImport({ text: convertido.text });
    expect(preview.valid).toBe(true);
    expect(preview.rows).toHaveLength(3);
    expect((preview.rows[1] as any).__ignored).toBe(true);
  });

  it('marca como importado el asiento confirmado desde ContaRJ', () => {
    const anio = new Date().getFullYear();
    const muestra = [
      `COMPROBANTES INGRESADOS EL;01-03-${anio}`,
      '1;ASIENTOS DE DIARIO;000123;Apertura de ejercicio',
      '1;110100;;;Caja;0;1.234.567,00;0',
      '2;410100;;;Ingresos;0;0;1.234.567',
      '',
    ].join('\r\n');
    const servicio = createService(createDatabase(':memory:'));
    const convertido = servicio.convertContaRj({ bytes: new TextEncoder().encode(muestra).buffer });
    const preview = servicio.previewJournalImport({ text: convertido.text });

    const confirmado = servicio.confirmJournalImport({
      rows: preview.rows,
      createMissingAccounts: true,
      imported: true,
    });
    expect(confirmado.journals).toHaveLength(1);
    expect(confirmado.journals[0].imported).toBe(true);
  });

  it('avisa sin error los asientos de ContaRJ con contenido idéntico', () => {
    const anio = new Date().getFullYear();
    const muestra = [
      `COMPROBANTES INGRESADOS EL;01-03-${anio}`,
      '1;ASIENTOS DE DIARIO;000037;Pago',
      '1;1010101;;;Caja;0;500;0',
      '2;4010110;;;Ingresos;0;0;500',
      '1;ASIENTOS DE DIARIO;000038;Pago',
      '1;1010101;;;Caja;0;500;0',
      '2;4010110;;;Ingresos;0;0;500',
      '',
    ].join('\r\n');
    const servicio = createService(createDatabase(':memory:'));
    const convertido = servicio.convertContaRj({ bytes: new TextEncoder().encode(muestra).buffer });
    const preview = servicio.previewJournalImport({ text: convertido.text, imported: true });
    expect(preview.valid).toBe(true);
    expect(preview.notices.join(' ')).toContain('No es un error: se importará igualmente');

    const confirmado = servicio.confirmJournalImport({
      rows: preview.rows,
      createMissingAccounts: true,
      imported: true,
    });
    expect(confirmado.journals).toHaveLength(2);
  });
});
