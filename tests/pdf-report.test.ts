import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { buildPdfReport, prepararFilasLibroDiarioPdf } from '../src/lib/pdfReport';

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

function opsStream(stream: string): Array<{ font: string; x: number; y: number; texto: string }> {
  const ops: Array<{ font: string; x: number; y: number; texto: string }> = [];
  for (const linea of stream.split('\n')) {
    const posicion = /BT \/(\w+) [\d.]+ Tf 1 0 0 1 ([\d.]+) ([\d.]+) Tm/.exec(linea);
    const texto = /\((.*)\) Tj/.exec(linea)?.[1];
    if (posicion !== null && texto !== undefined) {
      ops.push({ font: posicion[1], x: Number(posicion[2]), y: Number(posicion[3]), texto });
    }
  }
  return ops;
}

function lineasH(stream: string): number[] {
  return [...stream.matchAll(/0\.8 g 0\.5 w [\d.]+ (\d+(?:\.\d+)?) m [\d.]+ \1 l S/g)].map((m) => Number(m[1]));
}

function xDe(stream: string, marcador: string): number {
  const op = opsStream(stream).find((item) => item.texto === marcador);
  if (op === undefined) throw new Error(`No se encontró el texto: ${marcador}`);
  return op.x;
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

  it('el PDF del libro diario quita Estado y agrega subtotal tras cada asiento', () => {
    const filas: Array<Array<string | number>> = [
      ['Asiento ID', 'Fecha', 'Glosa', 'Doc V/C ID', 'Estado', 'Codigo Cuenta', 'Componente', 'Debe', 'Haber'],
      [1, '2026-09-22', 'Apertura', '', 'Cuadrado', '1010101', 'Caja', 1000000, 0],
      [1, '2026-09-22', 'Apertura', '', 'Cuadrado', '3010100', 'Capital', 0, 1000000],
      ['---', '---', '---', '---', '---', '---', '---', '---', '---'],
      [2, '23/09/2026', 'Gasto', 7, 'Cuadrado', '4010110', 'Gasto', 250000, 0],
      [2, '23/09/2026', 'Gasto', 7, 'Cuadrado', '1010101', 'Caja', 0, 250000],
    ];
    const preparadas = prepararFilasLibroDiarioPdf(filas);
    expect(preparadas[0]).toEqual(['Fecha', 'Doc Ref', 'Cód. Cta.', 'Cuenta contable', 'Debe', 'Haber']);
    expect(preparadas.flat()).not.toContain('Asiento ID');
    expect(preparadas.flat()).not.toContain('Glosa');
    expect(preparadas.flat()).not.toContain('Doc V/C ID');
    expect(preparadas.flat()).not.toContain('Codigo Cuenta');
    expect(preparadas.flat()).not.toContain('Componente');
    expect(preparadas.flat()).not.toContain('Estado');
    expect(preparadas.flat()).not.toContain('Cuadrado');
    expect(preparadas[1]).toEqual(['Asiento N°1 - Apertura', '', '', '', '', '']);
    expect(preparadas[2]).toEqual(['22-09-2026', '', '1010101', 'Caja', 1000000, 0]);
    expect(preparadas[6]).toEqual(['Asiento N°2 - Gasto', '', '', '', '', '']);
    expect(preparadas[7][0]).toBe('23-09-2026');
    expect(preparadas.filter((fila) => fila[3] === 'Subtotal')).toEqual([
      ['', '', '', 'Subtotal', 1000000, 1000000],
      ['', '', '', 'Subtotal', 250000, 250000],
    ]);
    const indicesSubtotal = preparadas.flatMap((fila, indice) => (fila[3] === 'Subtotal' ? [indice] : []));
    expect(preparadas[indicesSubtotal[0] + 1]).toEqual(Array(6).fill('---'));
    expect(indicesSubtotal[1]).toBe(preparadas.length - 1);

    const texto = textoPdf(buildPdfReport(preparadas, 'Libro diario 22-09-2026 - 23-09-2026', {
      amountColumns: [4, 5],
      alignRight: true,
      spanGroupRows: true,
      groupRowFont: 'F3',
    }));
    expect(texto).toContain('(Asiento N°1 - Apertura)');
    expect(texto).toContain('(Subtotal)');
    expect(texto).toContain('(1.000.000)');
    expect(texto).toContain('(250.000)');
    expect(texto).not.toContain('Cuadrado');
  });

  it('alignRight mueve el cuerpo a la derecha sin mover los encabezados', () => {
    const filas: Array<Array<string | number>> = [
      ['Glosa', 'Monto'],
      ['Movimiento', 1000],
    ];
    const normal = textoPdf(buildPdfReport(filas, 'Título'));
    const aLaDerecha = textoPdf(buildPdfReport(filas, 'Título', { alignRight: true }));
    const [streamNormal] = streamsPdf(normal);
    const [streamDerecha] = streamsPdf(aLaDerecha);
    expect(xDe(streamDerecha, 'Movimiento')).toBeGreaterThan(xDe(streamNormal, 'Movimiento'));
    expect(xDe(streamDerecha, 'Glosa')).toBe(xDe(streamNormal, 'Glosa'));
  });

  it('columnAlign centra y ordena cuerpo y encabezados por columna', () => {
    const filas: Array<Array<string | number>> = [
      ['Nro', 'Glosa', 'Monto'],
      [123456, 'Movimiento', 1000],
      [987654321, 'Otro', 2000],
    ];
    const normal = textoPdf(buildPdfReport(filas, 'Título'));
    const alineado = textoPdf(buildPdfReport(filas, 'Título', {
      columnAlign: ['center', 'left', 'right'],
    }));
    const [streamNormal] = streamsPdf(normal);
    const [streamAlineado] = streamsPdf(alineado);
    expect(xDe(streamAlineado, 'Nro')).toBeGreaterThan(xDe(streamNormal, 'Nro'));
    expect(xDe(streamAlineado, '123456')).toBeLessThan(xDe(streamNormal, '123456'));
    expect(xDe(streamAlineado, 'Movimiento')).toBe(xDe(streamNormal, 'Movimiento'));
    expect(xDe(streamAlineado, 'Glosa')).toBe(xDe(streamNormal, 'Glosa'));
  });

  it('el subtotal del libro diario va en negrilla delimitado arriba y abajo', () => {
    const filas: Array<Array<string | number>> = [
      ['Asiento ID', 'Fecha', 'Glosa', 'Doc V/C ID', 'Estado', 'Codigo Cuenta', 'Componente', 'Debe', 'Haber'],
      [1, '2026-09-22', 'Apertura', '', 'Cuadrado', '1010101', 'Caja', 1000000, 0],
      [1, '2026-09-22', 'Apertura', '', 'Cuadrado', '3010100', 'Capital', 0, 1000000],
      ['---', '---', '---', '---', '---', '---', '---', '---', '---'],
      [2, '2026-09-23', 'Gasto', 7, 'Cuadrado', '4010110', 'Gasto', 250000, 0],
      [2, '2026-09-23', 'Gasto', 7, 'Cuadrado', '1010101', 'Caja', 0, 250000],
    ];
    const preparadas = prepararFilasLibroDiarioPdf(filas);
    const texto = textoPdf(buildPdfReport(preparadas, 'Libro diario 22-09-2026 - 23-09-2026', {
      amountColumns: [4, 5],
      columnAlign: ['center', 'center', 'center', 'left', 'right', 'right'],
      groupBySeparator: true,
      blockSpacingRows: 1,
      delimitedRowLabel: 'Subtotal',
      orientation: 'portrait',
      showGeneratedDate: false,
      spanGroupRows: true,
      groupRowFont: 'F3',
    }));
    expect(texto).toContain('/MediaBox [0 0 595 842]');
    expect(texto).toContain('(Libro diario 22-09-2026 - 23-09-2026)');
    expect(texto).toContain('(22-09-2026)');
    const [stream] = streamsPdf(texto);
    const ops = opsStream(stream);
    const inicial = ops.find((op) => op.texto === 'Asiento N°1 - Apertura');
    if (inicial === undefined) throw new Error('No se encontró la fila inicial');
    expect(inicial.font).toBe('F3');
    expect(inicial.x).toBe(39);
    const subtotal = ops.find((op) => op.texto === 'Subtotal');
    if (subtotal === undefined) throw new Error('No se encontró la fila Subtotal');
    expect(subtotal.font).toBe('F2');
    const montosSubtotal = ops.filter((op) => op.texto === '1.000.000' && op.y === subtotal.y);
    expect(montosSubtotal).toHaveLength(2);
    expect(montosSubtotal.every((op) => op.font === 'F2')).toBe(true);
    const lineas = lineasH(stream);
    expect(lineas).toHaveLength(4);
    expect(lineas.some((y) => y > subtotal.y && y <= subtotal.y + 8)).toBe(true);
    expect(lineas.some((y) => y < subtotal.y && y >= subtotal.y - 3)).toBe(true);
  });

  it('ningún asiento del libro diario queda cortado entre páginas y hay espacio entre ellos', () => {
    const filas: Array<Array<string | number>> = [
      ['Fecha', 'Doc Ref', 'Cód. Cta.', 'Cuenta contable', 'Debe', 'Haber'],
    ];
    for (let n = 1; n <= 30; n += 1) {
      if (n > 1) filas.push(Array(6).fill('---'));
      filas.push([`Asiento N°${n} - Inicio ${n}`, '', '', '', '', '']);
      filas.push(['22-09-2026', '', '1010101', 'Caja', 100, 0]);
      filas.push(['22-09-2026', '', '3010100', 'Capital', 0, 100]);
      filas.push(['', '', '', 'Subtotal', 100, 100]);
    }
    const texto = textoPdf(buildPdfReport(filas, 'Libro diario 22-09-2026 - 23-09-2026', {
      amountColumns: [4, 5],
      columnAlign: ['center', 'center', 'center', 'left', 'right', 'right'],
      groupBySeparator: true,
      blockSpacingRows: 1,
      delimitedRowLabel: 'Subtotal',
      orientation: 'portrait',
      showGeneratedDate: false,
      spanGroupRows: true,
      groupRowFont: 'F3',
    }));
    const streams = streamsPdf(texto);
    expect(streams.length).toBeGreaterThanOrEqual(2);
    const paginas = streams.map((stream) => opsStream(stream));
    for (let n = 1; n <= 30; n += 1) {
      const pagina = paginas.findIndex((ops) => ops.some((op) => op.texto.startsWith(`Asiento N°${n} - Inicio`)));
      expect(pagina).toBeGreaterThanOrEqual(0);
      const inicio = paginas[pagina].find((op) => op.texto.startsWith(`Asiento N°${n} - Inicio`))!;
      const subtotal = paginas[pagina].find((op) => op.texto === 'Subtotal' && op.y === inicio.y - 33);
      expect(subtotal).toBeDefined();
      if (n < 30) {
        const paginaSiguiente = paginas.findIndex((ops) =>
          ops.some((op) => op.texto.startsWith(`Asiento N°${n + 1} - Inicio`)),
        );
        if (paginaSiguiente === pagina) {
          const inicioSiguiente = paginas[pagina].find((op) =>
            op.texto.startsWith(`Asiento N°${n + 1} - Inicio`),
          )!;
          expect(inicioSiguiente.y).toBe(inicio.y - 33 - 22);
        }
      }
    }
  });

  it('showGeneratedDate false quita la línea de generación y adelanta el encabezado', () => {
    const filas: Array<Array<string | number>> = [
      ['Glosa', 'Monto'],
      ['Movimiento', 1000],
    ];
    const normal = textoPdf(buildPdfReport(filas, 'Título'));
    const sinGenerado = textoPdf(buildPdfReport(filas, 'Título', { showGeneratedDate: false }));
    expect(normal).toContain('Generado el');
    expect(sinGenerado).not.toContain('Generado el');
    const [streamNormal] = streamsPdf(normal);
    const [streamSinGenerado] = streamsPdf(sinGenerado);
    const encabezadoNormal = opsStream(streamNormal).find((op) => op.texto === 'Glosa')!;
    const encabezadoSinGenerado = opsStream(streamSinGenerado).find((op) => op.texto === 'Glosa')!;
    expect(encabezadoSinGenerado.y).toBe(encabezadoNormal.y + 16);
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

  it('el PDF de ratios no abrevia ni trunca ningún elemento', () => {
    const filas: Array<Array<string | number>> = [
      ['Ratios financieros (Especiales financieros)'],
      ['Empresa', 'ACME SpA'],
      ['RUT', '77.123.456-7'],
      [],
      ['Grupo', 'Ratio', 'Formato', 'Fórmula', 'Reemplazo 2027',
        '2027 · ESF al 31/12/2027 · ERR 01/01/2027 al 31/12/2027',
        '2026 · ESF al 31/12/2026 · ERR 01/01/2026 al 31/12/2026'],
      ['Liquidez', 'Razón corriente', 'veces', 'Activos corrientes ÷ Pasivos corrientes', '$1.600.000 ÷ $800.000', 2, 2.5],
      ['Liquidez', 'Capital de trabajo neto', 'dinero', 'Activos corrientes − Pasivos corrientes', '$987.654.321 − $1.234.567', 986419754, 900000000],
      ['Cobertura', 'Cobertura de intereses', 'veces', '(Ganancias antes de impuesto + Costos financieros − Ingresos financieros) ÷ Costos financieros', '($987.654.321 + $12.345.678 − $1.234.567) ÷ $12.345.678', 80.9, 75],
    ];
    const texto = textoPdf(buildPdfReport(filas, 'Ratios financieros', {
      headerIndex: 4,
      amountColumns: [3, 5, 6],
      ratioFormatColumn: 2,
      orientation: 'landscape',
      wrapText: true,
    }));

    expect(texto).not.toContain('\x85');
    expect(texto).not.toContain('…');
    const unido = streamsPdf(texto)
      .flatMap((stream) => opsStream(stream).map((op) => op.texto))
      .join(' ')
      .replace(/\\([()\\])/g, '$1')
      .replace(/\s+/g, ' ');
    expect(unido).toContain('2027 · ESF al 31/12/2027 · ERR 01/01/2027 al 31/12/2027');
    expect(unido).toContain('2026 · ESF al 31/12/2026 · ERR 01/01/2026 al 31/12/2026');
    expect(unido).toContain('(Ganancias antes de impuesto + Costos financieros - Ingresos financieros) ÷ Costos financieros');
    expect(unido).toContain('($987.654.321 + $12.345.678 - $1.234.567) ÷ $12.345.678');
    expect(unido).toContain('$986.419.754');
    expect(unido).toContain('2,00');
    expect(unido).not.toContain('Liqui dez');
    expect(unido).not.toContain('Form ato');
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
