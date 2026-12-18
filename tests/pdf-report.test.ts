import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { buildPdfReport } from '../src/lib/pdfReport';

const requireDesdeAqui = createRequire(import.meta.url);
const { createDatabase } = requireDesdeAqui('../electron/db/connection.cjs') as {
  createDatabase: (ruta?: string) => unknown;
};
const { createService } = requireDesdeAqui('../electron/db/service.cjs') as {
  createService: (db: unknown) => Record<string, (payload?: any) => any>;
};

function textoPdf(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 4096) {
    out += String.fromCharCode(...bytes.subarray(i, i + 4096));
  }
  return out;
}

function streamsPdf(texto: string): string[] {
  return [...texto.matchAll(/stream\n([\s\S]*?)endstream/g)].map((m) => m[1]);
}

function opsStream(stream: string): Array<{ y: number; texto: string }> {
  const ops: Array<{ y: number; texto: string }> = [];
  for (const linea of stream.split('\n')) {
    const y = /1 0 0 1 [\d.]+ ([\d.]+) Tm/.exec(linea)?.[1];
    const texto = /\((.*)\) Tj/.exec(linea)?.[1];
    if (y !== undefined && texto !== undefined) ops.push({ y: Number(y), texto });
  }
  return ops;
}

function baselineDe(stream: string, marcador: string): number {
  const op = opsStream(stream).find((item) => item.texto === marcador);
  if (op === undefined) throw new Error(`No se encontró el texto: ${marcador}`);
  return op.y;
}

describe('generación de PDF ultraligera', () => {
  it('produce un PDF válido con tabla xref consistente', () => {
    const bytes = buildPdfReport(
      [['Código', 'Glosa', 'Debe'], ['1010101', 'Caja', 1000]],
      'Libro diario contable',
    );
    const texto = textoPdf(bytes);
    expect(texto.startsWith('%PDF-1.4')).toBe(true);
    expect(texto.trimEnd().endsWith('%%EOF')).toBe(true);

    const inicioXref = texto.lastIndexOf('startxref\n');
    const posXref = Number(texto.slice(inicioXref + 'startxref\n'.length).split('\n')[0]);
    expect(texto.slice(posXref, posXref + 4)).toBe('xref');
    const lineas = texto.slice(posXref).split('\n');
    const total = Number(lineas[1].split(' ')[1]);
    for (let objeto = 1; objeto < total; objeto += 1) {
      const entrada = lineas[2 + objeto];
      const offset = Number(entrada.slice(0, 10));
      expect(texto.slice(offset, offset + `${objeto} 0 obj`.length)).toBe(`${objeto} 0 obj`);
    }
    expect(texto).toContain('(Caja)');
    expect(texto).toContain('(1000)');
    expect(texto).toContain('Libro diario contable');
    expect(texto).toContain('/MediaBox [0 0 842 595]');
  });

  it('codifica acentos en WinAnsi y reemplaza lo no representable', () => {
    const texto = textoPdf(buildPdfReport(
      [['Glosa'], ['Razón social Ñandú'], ['Cargo → pago'], ['Confirmado ✓']],
      'Título',
    ));
    expect(texto).toContain('Raz\xf3n social \xd1and\xfa');
    expect(texto).toContain('Cargo -> pago');
    expect(texto).toContain('Confirmado ?');
  });

  it('escapa paréntesis y barras dentro del texto', () => {
    const texto = textoPdf(buildPdfReport([['Glosa'], ['Cargo (1) \\ pago']], 'Título'));
    expect(texto).toContain('Cargo \\(1\\) \\\\ pago');
  });

  it('pagina exportaciones largas repitiendo el encabezado', () => {
    const filas: Array<Array<string | number>> = [['N°', 'Glosa']];
    for (let i = 1; i <= 130; i += 1) filas.push([i, `Movimiento ${i}`]);
    const texto = textoPdf(buildPdfReport(filas, 'Libro diario'));
    const paginas = texto.match(/\/Type \/Page \/Parent/g) ?? [];
    expect(paginas.length).toBeGreaterThanOrEqual(3);
    expect(texto).toContain(`P\xe1gina 1 de ${paginas.length}`);
    expect(texto.match(/\(Glosa\)/g) ?? []).toHaveLength(paginas.length);
  });

  it('trunca el texto que no cabe en la columna', () => {
    const largo = 'x'.repeat(500);
    const texto = textoPdf(buildPdfReport([['Glosa'], [largo]], 'Título'));
    expect(texto).not.toContain(largo);
    expect(texto).toContain('\x85');
  });

  it('dibuja la fila separadora como línea y tolera filas desparejas', () => {
    const texto = textoPdf(buildPdfReport(
      [['A', 'B'], ['---', '---'], [1], [2, 300, 'extra'], [null, undefined]],
      'Título',
    ));
    expect(texto).toContain(' l S ');
    expect(texto).toContain('(300)');
  });

  it('genera una sola página cuando no hay datos', () => {
    const texto = textoPdf(buildPdfReport([['A', 'B']], 'Título'));
    expect(texto.match(/\/Type \/Page \/Parent/g) ?? []).toHaveLength(1);
    expect(texto).toContain('\\(sin datos\\)');
  });

  it('tampoco trunca números en el modo genérico', () => {
    const texto = textoPdf(buildPdfReport([['Monto'], [987654321098]], 'Título'));
    expect(texto).toContain('(987654321098)');
    expect(texto).not.toContain('\x85');
  });

  it('no trunca un número entregado como texto', () => {
    const texto = textoPdf(buildPdfReport([['Código'], ['123456789012']], 'Título'));
    expect(texto).toContain('(123456789012)');
    expect(texto).not.toContain('\x85');
  });

  it('dibuja los montos de un reporte con preámbulo usando el encabezado real', () => {
    const filas: Array<Array<string | number>> = [
      ['Estado de situación financiera (NIIF Pyme)'],
      ['Empresa', 'ACME SpA'],
      ['RUT', '77.123.456-7'],
      [],
      ['Clasificación', 'Al 31/12/2026', 'Al 31/12/2025'],
      ['Activos corrientes', '', ''],
      ['  Efectivo y equivalentes', 1234567, 765432],
      ['TOTAL ACTIVOS', 1234567, 765432],
    ];
    const texto = textoPdf(buildPdfReport(filas, 'Estado de situación financiera', {
      headerIndex: 4,
      amountColumns: [1, 2],
    }));
    expect(texto).toContain('(Clasificaci\xf3n)');
    expect(texto).toContain('(Empresa \xb7 ACME SpA)');
    expect(texto).toContain('(RUT \xb7 77.123.456-7)');
    expect(texto).toContain('(1.234.567)');
    expect(texto).toContain('(765.432)');
    expect(texto).not.toContain('(Estado de situaci\xf3n financiera \\(NIIF Pyme\\)) Tj');
  });

  it('repite el encabezado real en cada página y el preámbulo solo en la primera', () => {
    const filas: Array<Array<string | number>> = [
      ['Estado de situación financiera (NIIF Pyme)'],
      ['Empresa', 'ACME SpA'],
      ['RUT', '77.123.456-7'],
      [],
      ['Clasificación', 'Al 31/12/2026'],
    ];
    for (let i = 1; i <= 130; i += 1) filas.push([`Concepto ${i}`, i * 1000]);
    const texto = textoPdf(buildPdfReport(filas, 'Estado de situación financiera', {
      headerIndex: 4,
      amountColumns: [1],
    }));
    const streams = streamsPdf(texto);
    expect(streams.length).toBeGreaterThanOrEqual(2);
    for (const stream of streams) expect(stream).toContain('(Clasificaci\xf3n)');
    expect(streams[0]).toContain('(Empresa \xb7 ACME SpA)');
    for (const stream of streams.slice(1)) expect(stream).not.toContain('(Empresa \xb7 ACME SpA)');
  });

  it('formatea Debe y Haber del reporte de asientos del sistema con separadores', () => {
    const filas: Array<Array<string | number>> = [
      ['Asiento ID', 'Fecha', 'Glosa', 'Doc V/C ID', 'Estado', 'Codigo Cuenta', 'Componente', 'Debe', 'Haber'],
      [1, '22/09/2026', 'Apertura', '', 'Cuadrado', '1010101', 'manual', 1234567, 0],
      [1, '22/09/2026', 'Apertura', '', 'Cuadrado', '3010100', 'manual', 0, 1234567],
    ];
    const texto = textoPdf(buildPdfReport(filas, 'Asientos contables del sistema', {
      amountColumns: [7, 8],
    }));
    expect(texto.match(/\(1\.234\.567\)/g) ?? []).toHaveLength(2);
    expect(texto).not.toContain('(1234567)');
    const [stream] = streamsPdf(texto);
    const textosEn = (marcador: string) => {
      const y = baselineDe(stream, marcador);
      return opsStream(stream).filter((op) => op.y === y).map((op) => op.texto);
    };
    expect(textosEn('1010101')).not.toContain('0');
    expect(textosEn('3010100')).not.toContain('0');
  });

  it('formatea los ratios según el formato de cada fila', () => {
    const filas: Array<Array<string | number>> = [
      ['Ratios financieros (Especiales financieros)'],
      ['Empresa', 'ACME SpA'],
      ['RUT', '77.123.456-7'],
      [],
      ['Grupo', 'Ratio', 'Formato', 'Fórmula', '2026 · ESF al 31/12/2026', 'Fuente'],
      ['Liquidez', 'Margen', 'porcentaje', 'Resultado/Ventas', 0.35, 'Fuente x'],
      ['Liquidez', 'Capital de trabajo', 'dinero', 'AC-Pasivo', 1234567, 'Fuente y'],
      ['Gestión', 'Días de cobro', 'dias', 'CxC/Ventas*365', 45.67, 'Fuente z'],
      ['Liquidez', 'Razón corriente', 'veces', 'AC/Pasivo', 1.5, 'Fuente w'],
    ];
    const texto = textoPdf(buildPdfReport(filas, 'Ratios financieros', {
      headerIndex: 4,
      amountColumns: [3, 4],
      ratioFormatColumn: 2,
    }));
    expect(texto).toContain('(35,00%)');
    expect(texto).toContain('($1.234.567)');
    expect(texto).toContain('(45,7)');
    expect(texto).toContain('(1,50)');
    expect(texto).not.toContain('(0.35)');
  });

  it('el PDF del estado de situación financiera incluye los montos de exportRows', () => {
    const servicio = createService(createDatabase(':memory:'));
    const anio = servicio.getSnapshot().settings.workingYear as number;
    servicio.createDocument({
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
    });
    const id = servicio.getSnapshot().documents[0].id as number;
    servicio.postDocument({ id, netAccount: '4010110' });

    const filas = servicio.exportRows({
      kind: 'niif-financial-position',
      params: { month: 12, year: anio },
    }) as Array<Array<string | number>>;
    expect(filas.flat()).toContain(119000);

    const texto = textoPdf(buildPdfReport(filas, 'Estado de situación financiera', {
      headerIndex: 4,
      amountColumns: [1],
    }));
    expect(texto).toContain('(119.000)');
    expect(texto).toContain('(TOTAL ACTIVOS)');
    expect(texto).toContain('(Empresa \xb7 Test)');
  });

  it('achica la fuente antes que truncar un número en un caso degenerado', () => {
    const valor = 123456789012345678;
    const encabezado = Array.from({ length: 10 }, () => 'Monto');
    const fila = Array.from({ length: 10 }, () => valor);
    const texto = textoPdf(buildPdfReport([encabezado, fila], 'Título'));

    expect(texto).toContain(`(${String(valor)})`);
    expect(texto).not.toContain('\x85');
    const coincidencia = new RegExp(`/F1 ([\\d.]+) Tf 1 0 0 1 [\\d.]+ [\\d.]+ Tm \\(${String(valor)}\\)`).exec(texto);
    expect(coincidencia).not.toBeNull();
    expect(Number(coincidencia?.[1])).toBeLessThan(7.5);
  });
});
