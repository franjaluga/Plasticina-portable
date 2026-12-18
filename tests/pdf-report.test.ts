import { describe, expect, it } from 'vitest';
import { buildPdfReport } from '../src/lib/pdfReport';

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

const ENCABEZADO_DIARIO = ['N° Asiento', 'Fecha', 'Glosa / Descripción', 'Código Cuenta', 'Nombre Cuenta', 'Debe', 'Haber'];

function movimiento(
  nro: number,
  codigo: string,
  debe: number,
  haber: number,
  glosa = 'Aporte',
  fecha = '02/01/2026',
): Array<string | number> {
  return [nro, fecha, glosa, codigo, `Cuenta ${codigo}`, debe, haber];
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

  it('agrega el subtotal de cada asiento solo en modo libro diario', () => {
    const filas = [
      ENCABEZADO_DIARIO,
      movimiento(1, '1010101', 1000, 0),
      movimiento(1, '5010100', 2500, 0),
      movimiento(1, '3010100', 0, 3500),
      movimiento(2, '5010200', 700, 0, 'Gasto', '03/01/2026'),
      movimiento(2, '1010101', 0, 700, 'Gasto', '03/01/2026'),
    ];
    const texto = textoPdf(buildPdfReport(filas, 'Libro diario contable', { groupJournals: true }));
    const [stream] = streamsPdf(texto);

    expect(texto).toContain('Subtotal asiento N\xb0 1');
    expect(texto).toContain('Subtotal asiento N\xb0 2');
    expect(texto).toMatch(/\/F2 7\.5 Tf 1 0 0 1 [\d.]+ [\d.]+ Tm \(Subtotal asiento/);
    const ySubtotal = baselineDe(stream, 'Subtotal asiento N\xb0 1');
    const textosSubtotal = opsStream(stream).filter((op) => op.y === ySubtotal).map((op) => op.texto);
    expect(textosSubtotal.filter((item) => item === '3.500')).toHaveLength(2);

    const sinAgrupar = textoPdf(buildPdfReport(filas, 'Libro diario contable'));
    expect(sinAgrupar).not.toContain('Subtotal asiento');
  });

  it('deja un espacio extra entre asientos del libro diario', () => {
    const filas = [
      ENCABEZADO_DIARIO,
      movimiento(1, '1010101', 1000, 0),
      movimiento(1, '3010100', 0, 1000),
      movimiento(2, '5010200', 700, 0, 'Gasto', '03/01/2026'),
      movimiento(2, '1010101', 0, 700, 'Gasto', '03/01/2026'),
    ];
    const texto = textoPdf(buildPdfReport(filas, 'Libro diario contable', { groupJournals: true }));
    const [stream] = streamsPdf(texto);

    const ySubtotal = baselineDe(stream, 'Subtotal asiento N\xb0 1');
    const ySiguiente = baselineDe(stream, '5010200');
    expect(ySubtotal - ySiguiente).toBe(23);
  });

  it('no corta un asiento entre páginas si cabe entero en la siguiente', () => {
    const filas: Array<Array<string | number>> = [ENCABEZADO_DIARIO];
    for (let nro = 1; nro <= 9; nro += 1) {
      filas.push(movimiento(nro, '6000101', 100, 0, `Movimiento ${nro}`));
      filas.push(movimiento(nro, '1010101', 0, 100, `Movimiento ${nro}`));
    }
    for (let i = 1; i <= 6; i += 1) {
      filas.push(movimiento(99, `901000${i}`, i % 2 === 1 ? 100 : 0, i % 2 === 1 ? 0 : 100, 'Asiento grande', '05/01/2026'));
    }
    const texto = textoPdf(buildPdfReport(filas, 'Libro diario contable', { groupJournals: true }));
    const streams = streamsPdf(texto);

    expect(streams.length).toBeGreaterThanOrEqual(2);
    expect(streams[0]).toContain('Subtotal asiento N\xb0 9');
    expect(streams[0]).not.toContain('901000');
    expect(streams[0]).not.toContain('Subtotal asiento N\xb0 99');
    for (let i = 1; i <= 6; i += 1) expect(streams[1]).toContain(`901000${i}`);
    expect(streams[1]).toContain('Subtotal asiento N\xb0 99');
  });

  it('parte un asiento gigante solo cuando no cabe en una página completa', () => {
    const filas: Array<Array<string | number>> = [ENCABEZADO_DIARIO];
    for (let i = 1; i <= 60; i += 1) {
      filas.push(movimiento(7, `80000${String(i).padStart(2, '0')}`, i % 2 === 1 ? 100 : 0, i % 2 === 1 ? 0 : 100, 'Asiento enorme'));
    }
    const texto = textoPdf(buildPdfReport(filas, 'Libro diario contable', { groupJournals: true }));
    const streams = streamsPdf(texto);

    expect(streams.length).toBeGreaterThanOrEqual(2);
    for (const stream of streams) expect(stream).toContain('N\xb0 Asiento');
    expect(streams[0]).not.toContain('Subtotal asiento');
    expect(streams[streams.length - 1]).toContain('8000060');
    expect(streams[streams.length - 1]).toContain('Subtotal asiento N\xb0 7');
  });

  it('conserva en el PDF el orden fecha y número de los asientos', () => {
    const filas = [
      ENCABEZADO_DIARIO,
      movimiento(2, '1010101', 1000, 0, 'Retroactivo B', '05/01/2026'),
      movimiento(2, '3010100', 0, 1000, 'Retroactivo B', '05/01/2026'),
      movimiento(3, '1010101', 2000, 0, 'Retroactivo C', '05/01/2026'),
      movimiento(3, '3010100', 0, 2000, 'Retroactivo C', '05/01/2026'),
      movimiento(1, '1010101', 3000, 0, 'Fecha mayor', '10/01/2026'),
      movimiento(1, '3010100', 0, 3000, 'Fecha mayor', '10/01/2026'),
    ];
    const texto = textoPdf(buildPdfReport(filas, 'Libro diario contable', { groupJournals: true }));

    const pos2 = texto.indexOf('Subtotal asiento N\xb0 2');
    const pos3 = texto.indexOf('Subtotal asiento N\xb0 3');
    const pos1 = texto.indexOf('Subtotal asiento N\xb0 1');
    expect(pos2).toBeGreaterThanOrEqual(0);
    expect(pos3).toBeGreaterThan(pos2);
    expect(pos1).toBeGreaterThan(pos3);
  });

  it('deja vacíos los ceros de Debe y Haber solo en el libro diario', () => {
    const filas = [
      ENCABEZADO_DIARIO,
      movimiento(1, '6010100', 0, 1000, 'Equilibrado'),
      movimiento(1, '3010100', 1000, 0, 'Equilibrado'),
      movimiento(2, '5010100', 0, 500, 'Solo haber', '03/01/2026'),
    ];
    const texto = textoPdf(buildPdfReport(filas, 'Libro diario contable', { groupJournals: true }));
    const [stream] = streamsPdf(texto);
    const textosEn = (marcador: string) => {
      const y = baselineDe(stream, marcador);
      return opsStream(stream).filter((op) => op.y === y).map((op) => op.texto);
    };

    expect(textosEn('6010100')).toContain('1.000');
    expect(textosEn('6010100')).not.toContain('0');
    expect(textosEn('3010100')).toContain('1.000');
    expect(textosEn('3010100')).not.toContain('0');
    expect(textosEn('Subtotal asiento N\xb0 2')).toContain('500');
    expect(textosEn('Subtotal asiento N\xb0 2')).not.toContain('0');

    const generico = textoPdf(buildPdfReport([['Debe', 'Haber'], [0, 1000]], 'Título'));
    expect(generico).toContain('(0)');
    expect(generico).toContain('(1000)');
  });

  it('formatea los montos del libro diario con separadores de miles', () => {
    const filas = [
      ENCABEZADO_DIARIO,
      movimiento(1, '1010101', 1234567, 0),
      movimiento(1, '3010100', 0, 1234567),
    ];
    const texto = textoPdf(buildPdfReport(filas, 'Libro diario contable', { groupJournals: true }));
    expect(texto).toContain('(1.234.567)');
    const [stream] = streamsPdf(texto);
    const ySubtotal = baselineDe(stream, 'Subtotal asiento N\xb0 1');
    const textosSubtotal = opsStream(stream).filter((op) => op.y === ySubtotal).map((op) => op.texto);
    expect(textosSubtotal.filter((item) => item === '1.234.567')).toHaveLength(2);

    const generico = textoPdf(buildPdfReport(filas, 'Libro diario contable'));
    expect(generico).toContain('(1234567)');
    expect(generico).not.toContain('1.234.567');
  });

  it('enmarca cada asiento con línea superior y líneas en el subtotal', () => {
    const filas = [
      ENCABEZADO_DIARIO,
      movimiento(1, '1010101', 1000, 0),
      movimiento(1, '3010100', 0, 1000),
      movimiento(2, '5010100', 700, 0, 'Gasto', '03/01/2026'),
      movimiento(2, '1010101', 0, 700, 'Gasto', '03/01/2026'),
    ];
    const texto = textoPdf(buildPdfReport(filas, 'Libro diario contable', { groupJournals: true }));
    expect(texto).toContain('/MediaBox [0 0 842 595]');
    expect(texto).toContain('0.8 g 0.5 w');
    const [stream] = streamsPdf(texto);
    const lineas = [...stream.matchAll(/36 ([\d.]+) m 806 [\d.]+ l S/g)].map((m) => Number(m[1]));

    expect(lineas).toHaveLength(6);
    for (let i = 1; i < lineas.length; i += 1) expect(lineas[i]).toBeLessThan(lineas[i - 1]);
    expect(lineas[0]).toBeGreaterThan(baselineDe(stream, '1010101'));
    const yUltimoMovimiento = baselineDe(stream, '3010100');
    const ySubtotal = baselineDe(stream, 'Subtotal asiento N\xb0 1');
    expect(lineas[1]).toBeLessThan(yUltimoMovimiento);
    expect(lineas[1]).toBeGreaterThan(ySubtotal);
    expect(lineas[2]).toBeLessThan(ySubtotal);
    expect(lineas[3]).toBeGreaterThan(baselineDe(stream, '5010100'));

    const generico = textoPdf(buildPdfReport(filas, 'Libro diario contable'));
    expect([...generico.matchAll(/36 [\d.]+ m 806 [\d.]+ l S/g)]).toHaveLength(0);
  });

  it('nunca trunca un número aunque aparezca después de la muestra inicial', () => {
    const filas: Array<Array<string | number>> = [ENCABEZADO_DIARIO];
    for (let i = 1; i <= 210; i += 1) {
      filas.push(movimiento(1, '1010101', 100, 0, 'Movimiento chico'));
    }
    filas.push(movimiento(1, '4010200', 987654321098, 0, 'Movimiento chico'));
    const texto = textoPdf(buildPdfReport(filas, 'Libro diario contable', { groupJournals: true }));

    expect(texto).toContain('(987.654.321.098)');
    expect(texto).not.toContain('\x85');
  });

  it('reserva ancho para el subtotal aunque supere a cada movimiento', () => {
    const filas = [
      ENCABEZADO_DIARIO,
      movimiento(1, '1010101', 650000, 0, 'Asiento partido'),
      movimiento(1, '4010200', 650000, 0, 'Asiento partido'),
      movimiento(1, '3010100', 0, 650000, 'Asiento partido'),
      movimiento(1, '2010101', 0, 650000, 'Asiento partido'),
    ];
    const texto = textoPdf(buildPdfReport(filas, 'Libro diario contable', { groupJournals: true }));
    const [stream] = streamsPdf(texto);
    const ySubtotal = baselineDe(stream, 'Subtotal asiento N\xb0 1');
    const textosSubtotal = opsStream(stream).filter((op) => op.y === ySubtotal).map((op) => op.texto);

    expect(textosSubtotal.filter((item) => item === '1.300.000')).toHaveLength(2);
    expect(texto).not.toContain('\x85');
  });

  it('tampoco trunca números en el modo genérico', () => {
    const texto = textoPdf(buildPdfReport([['Monto'], [987654321098]], 'Título'));
    expect(texto).toContain('(987654321098)');
    expect(texto).not.toContain('\x85');
  });

  it('no trunca fechas ni montos extremos en la misma página', () => {
    const filas = [
      ENCABEZADO_DIARIO,
      movimiento(1, '4010200', 987654321098, 0, 'Compra'),
      movimiento(1, '1010101', 0, 987654321098, 'Compra'),
      movimiento(2, '1010101', 1234567, 0, 'Aporte', '06/01/2026'),
      movimiento(2, '3010100', 0, 1234567, 'Aporte', '06/01/2026'),
    ];
    const texto = textoPdf(buildPdfReport(filas, 'Libro diario contable', { groupJournals: true }));

    expect(texto).toContain('(02/01/2026)');
    expect(texto).toContain('(06/01/2026)');
    expect(texto).toContain('(987.654.321.098)');
    expect(texto).not.toContain('\x85');
  });

  it('no trunca un número entregado como texto', () => {
    const texto = textoPdf(buildPdfReport([['Código'], ['123456789012']], 'Título'));
    expect(texto).toContain('(123456789012)');
    expect(texto).not.toContain('\x85');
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
