import type { CsvKind, ExportRows, PdfKind } from '../types/api';
import { date, today } from './format';

export type PdfCell = string | number | null | undefined;

export type PdfColumnAlign = 'left' | 'center' | 'right';

const MARGIN = 36;
const BODY_FONT = 7.5;
const HEADER_FONT = 8;
const ROW_H = 11;
const HEADER_H = 15;
const CHAR_W = 0.52;
const BOTTOM_LIMIT = MARGIN + 14;

const CHAR_MAP: Record<string, string> = {
  '\u00A0': ' ',
  '\u2018': '\x91',
  '\u2019': '\x92',
  '\u201C': '\x93',
  '\u201D': '\x94',
  '\u2013': '\x96',
  '\u2014': '\x97',
  '\u2026': '\x85',
  '\u2022': '\x95',
  '\u20AC': '\x80',
  '\u2212': '-',
  '\u2192': '->',
};

function encodeText(text: string): string {
  let out = '';
  for (const ch of text) {
    const mapped = CHAR_MAP[ch];
    if (mapped !== undefined) {
      out += mapped;
    } else {
      const code = ch.codePointAt(0);
      if (code !== undefined && code <= 255) out += ch;
      else out += '?';
    }
  }
  return out.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function cellText(value: PdfCell): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[\r\n\t]+/g, ' ');
}

const thousandsFormatter = new Intl.NumberFormat('es-CL', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function journalAmountText(value: PdfCell): string {
  return typeof value === 'number' ? thousandsFormatter.format(value) : cellText(value);
}

const fixedFormatters = new Map<number, Intl.NumberFormat>();

function fixedFormatter(decimals: number): Intl.NumberFormat {
  let formatter = fixedFormatters.get(decimals);
  if (!formatter) {
    formatter = new Intl.NumberFormat('es-CL', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    fixedFormatters.set(decimals, formatter);
  }
  return formatter;
}

const RATIO_FORMATS = new Set(['porcentaje', 'dinero', 'dias', 'veces']);

function ratioFormatOf(
  row: ReadonlyArray<PdfCell> | undefined,
  ratioFormatColumn?: number,
): string | null {
  if (ratioFormatColumn === undefined || !row) return null;
  const label = cellText(row[ratioFormatColumn]).trim();
  return RATIO_FORMATS.has(label) ? label : null;
}

function ratioAmountText(value: number, formato: string): string {
  if (formato === 'porcentaje') return `${fixedFormatter(2).format(value * 100)}%`;
  if (formato === 'dinero') return `$${fixedFormatter(0).format(value)}`;
  if (formato === 'dias') return fixedFormatter(1).format(value);
  return fixedFormatter(2).format(value);
}

function displayText(
  value: PdfCell,
  colIndex: number,
  row: ReadonlyArray<PdfCell> | undefined,
  amountColumns?: number[],
  ratioFormatColumn?: number,
): string {
  const esMonto = amountColumns?.includes(colIndex) === true;
  if (!esMonto || typeof value !== 'number') return cellText(value);
  const formato = ratioFormatOf(row, ratioFormatColumn);
  return formato ? ratioAmountText(value, formato) : journalAmountText(value);
}

function esTextoNumerico(texto: string): boolean {
  return /^\s*-?\d[\d.,:%/-]*\s*$/.test(texto);
}

function esCeldaProtegida(value: PdfCell): boolean {
  if (typeof value === 'number') return true;
  return typeof value === 'string' && esTextoNumerico(value);
}

function truncate(text: string, fit: number): string {
  if (text.length <= fit) return text;
  if (fit <= 1) return '…';
  return `${text.slice(0, fit - 1)}…`;
}

function num(value: number): string {
  return String(Math.round(value * 100) / 100);
}

function approxTextWidth(text: string, fontSize: number): number {
  return text.length * fontSize * CHAR_W;
}

function textOp(font: string, size: number, x: number, y: number, text: string): string {
  return `BT /${font} ${num(size)} Tf 1 0 0 1 ${num(x)} ${num(y)} Tm (${encodeText(text)}) Tj ET\n`;
}

function columnWidths(
  rows: ReadonlyArray<ReadonlyArray<PdfCell>>,
  cols: number,
  usableW: number,
  protectedCols: boolean[],
  amountColumns?: number[],
  ratioFormatColumn?: number,
  wrapText = false,
): number[] {
  const widths = Array.from({ length: cols }, () => 0);
  const textCols: Array<{ index: number; natural: number }> = [];
  let protectedTotal = 0;

  for (let i = 0; i < cols; i += 1) {
    if (protectedCols[i]) {
      const headerText = cellText(rows[0]?.[i]);
      let maxPt = wrapText
        ? Math.min(headerText.length, 30) * HEADER_FONT * CHAR_W
        : approxTextWidth(headerText, HEADER_FONT);
      for (let r = 1; r < rows.length; r += 1) {
        const value = rows[r]?.[i];
        if (esCeldaProtegida(value)) {
          const txt = displayText(value, i, rows[r], amountColumns, ratioFormatColumn);
          maxPt = Math.max(maxPt, approxTextWidth(txt, BODY_FONT));
        }
      }
      widths[i] = maxPt + 6;
      protectedTotal += widths[i];
    } else {
      let weight = cellText(rows[0]?.[i]).length;
      const sample = Math.min(rows.length, 201);
      for (let r = 1; r < sample; r += 1) {
        const cellLength = cellText(rows[r]?.[i]).length;
        weight = Math.max(weight, wrapText ? cellLength : Math.min(cellLength, 40));
      }
      const chars = wrapText ? Math.max(6, weight || 6) : Math.max(6, Math.min(42, weight || 6));
      textCols.push({ index: i, natural: Math.max(24, chars * BODY_FONT * 0.58 + 8) });
    }
  }

  const minTextW = 24;
  const minTextTotal = textCols.length * minTextW;
  if (protectedTotal > 0 && protectedTotal + minTextTotal > usableW) {
    const availProtected = Math.max(usableW - minTextTotal, 0);
    const scale = availProtected / protectedTotal;
    for (let i = 0; i < cols; i += 1) {
      if (protectedCols[i]) widths[i] *= scale;
    }
    protectedTotal = availProtected;
  }

  const remaining = Math.max(usableW - protectedTotal, 0);
  const currentNaturalTotal = textCols.reduce((sum, item) => sum + item.natural, 0);
  if (currentNaturalTotal <= remaining || currentNaturalTotal === 0) {
    for (const item of textCols) widths[item.index] = item.natural;
  } else {
    const scale = remaining / currentNaturalTotal;
    for (const item of textCols) widths[item.index] = Math.max(minTextW, item.natural * scale);
  }

  if (wrapText) {
    const sampleRows = Math.min(rows.length, 201);
    const longestWordPt = (index: number, fontSize: number): number => {
      let longest = 0;
      for (let r = 0; r < sampleRows; r += 1) {
        const text = r === 0 ? cellText(rows[0]?.[index]) : displayText(rows[r]?.[index], index, rows[r], amountColumns, ratioFormatColumn);
        text.split(/\s+/).forEach((word) => {
          longest = Math.max(longest, word.length);
        });
      }
      return longest * fontSize * CHAR_W + 6;
    };
    const textMin = new Map<number, number>();
    textCols.forEach((item) => {
      const minPt = longestWordPt(item.index, BODY_FONT);
      textMin.set(item.index, minPt);
      widths[item.index] = Math.max(widths[item.index], minPt);
    });
    const shrinkAboveMins = (indexes: number[], mins: Map<number, number>) => {
      for (let iter = 0; iter < 5; iter += 1) {
        const total = widths.reduce((sum, w) => sum + w, 0);
        const excess = total - usableW;
        if (excess <= 0.5) return;
        const slackTotal = indexes.reduce((sum, i) => sum + Math.max(0, widths[i] - (mins.get(i) ?? 0)), 0);
        if (slackTotal <= 0) return;
        indexes.forEach((i) => {
          const slack = Math.max(0, widths[i] - (mins.get(i) ?? 0));
          widths[i] -= Math.min(slack, excess * (slack / slackTotal));
        });
      }
    };
    const protectedIndexes = widths.map((_w, i) => i).filter((i) => protectedCols[i]);
    const protectedMin = new Map<number, number>();
    protectedIndexes.forEach((i) => {
      protectedMin.set(i, Math.max(longestWordPt(i, BODY_FONT), 24));
    });
    shrinkAboveMins(protectedIndexes, protectedMin);
    shrinkAboveMins(textCols.map((item) => item.index), textMin);
  }

  return widths;
}

function numericColumns(rows: ReadonlyArray<ReadonlyArray<PdfCell>>, cols: number): boolean[] {
  const flags: boolean[] = [];
  for (let i = 0; i < cols; i += 1) {
    let numbers = 0;
    let filled = 0;
    for (let r = 1; r < rows.length; r += 1) {
      const value = rows[r]?.[i];
      if (value === null || value === undefined || value === '') continue;
      filled += 1;
      if (typeof value === 'number') numbers += 1;
    }
    flags.push(filled > 0 && numbers >= filled * 0.8);
  }
  return flags;
}

function protectedColumns(rows: ReadonlyArray<ReadonlyArray<PdfCell>>, cols: number): boolean[] {
  const flags: boolean[] = [];
  for (let i = 0; i < cols; i += 1) {
    let protectedCount = 0;
    let filled = 0;
    for (let r = 1; r < rows.length; r += 1) {
      const value = rows[r]?.[i];
      if (value === null || value === undefined || value === '') continue;
      filled += 1;
      if (esCeldaProtegida(value)) protectedCount += 1;
    }
    flags.push(filled > 0 && protectedCount >= filled * 0.8);
  }
  return flags;
}

interface DisplayBlock {
  rows: Array<{ cells: ReadonlyArray<PdfCell> }>;
}

export function fechaDiaMesAnio(value: PdfCell): string {
  const texto = cellText(value).trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(texto);
  if (iso) return `${iso[3].padStart(2, '0')}-${iso[2].padStart(2, '0')}-${iso[1]}`;
  const conSlashes = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(texto);
  if (conSlashes) return `${conSlashes[1].padStart(2, '0')}-${conSlashes[2].padStart(2, '0')}-${conSlashes[3]}`;
  return texto;
}

export function prepararFilasLibroDiarioPdf(
  rows: ReadonlyArray<ReadonlyArray<PdfCell>>,
): Array<Array<PdfCell>> {
  if (rows.length === 0) return [];
  const filaDetalle = (row: ReadonlyArray<PdfCell>): Array<PdfCell> => [
    fechaDiaMesAnio(row[1]),
    row[3] ?? '',
    row[5] ?? '',
    row[6] ?? '',
    row[7] ?? '',
    row[8] ?? '',
  ];
  const tituloAsiento = (row: ReadonlyArray<PdfCell>): string => {
    const numero = cellText(row[0]).trim();
    const glosa = cellText(row[2]);
    if (numero !== '') return glosa !== '' ? `Asiento N°${numero} - ${glosa}` : `Asiento N°${numero}`;
    return glosa;
  };
  const resultado: Array<Array<PdfCell>> = [
    ['Fecha', 'Doc Ref', 'Cód. Cta.', 'Cuenta contable', 'Debe', 'Haber'],
  ];
  let debe = 0;
  let haber = 0;
  let enGrupo = false;

  const cerrarGrupo = () => {
    if (!enGrupo) return;
    resultado.push(['', '', '', 'Subtotal', debe, haber]);
    debe = 0;
    haber = 0;
    enGrupo = false;
  };

  for (const row of rows.slice(1)) {
    const textos = row.map((cell) => cellText(cell));
    if (textos.length > 0 && textos.every((text) => text.trim() === '---')) {
      cerrarGrupo();
      resultado.push(Array.from({ length: 6 }, () => '---'));
      continue;
    }
    if (!enGrupo) resultado.push([tituloAsiento(row), '', '', '', '', '']);
    resultado.push(filaDetalle(row));
    enGrupo = true;
    debe += Number(row[7]) || 0;
    haber += Number(row[8]) || 0;
  }

  cerrarGrupo();
  return resultado;
}

export interface PdfColumnGroup {
  label: string;
  from: number;
  to: number;
}

export interface BuildPdfOptions {
  orientation?: 'portrait' | 'landscape';
  amountColumns?: number[];
  headerIndex?: number;
  ratioFormatColumn?: number;
  alignRight?: boolean;
  columnAlign?: Array<PdfColumnAlign>;
  groupBySeparator?: boolean;
  blockSpacingRows?: number;
  delimitedRowLabel?: string;
  showGeneratedDate?: boolean;
  spanGroupRows?: boolean;
  groupRowFont?: string;
  showZeroAmounts?: boolean;
  subtitle?: string;
  columnGroups?: Array<PdfColumnGroup>;
  wrapText?: boolean;
  grid?: boolean;
}

function wrapByChars(text: string, maxChars: number): string[] {
  const clean = text.trim();
  if (!clean) return [''];
  const fit = Math.max(1, maxChars);
  if (clean.length <= fit) return [clean];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      if (word.length <= fit) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += fit) lines.push(word.slice(i, i + fit));
        current = '';
      }
      continue;
    }
    const candidate = `${current} ${word}`;
    if (candidate.length <= fit) {
      current = candidate;
    } else {
      lines.push(current);
      if (word.length <= fit) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += fit) lines.push(word.slice(i, i + fit));
        current = '';
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [clean.slice(0, fit)];
}

export function buildPdfReport(
  rows: ReadonlyArray<ReadonlyArray<PdfCell>>,
  title: string,
  options?: BuildPdfOptions,
): Uint8Array {
  const headerIndex = Math.max(0, Math.min(options?.headerIndex ?? 0, Math.max(0, rows.length - 1)));
  const header = rows[headerIndex] ?? [];
  const cols = Math.max(1, header.length);
  const amountColumns = options?.amountColumns;
  const ratioFormatColumn = options?.ratioFormatColumn;
  const alignRight = options?.alignRight === true;
  const columnAlign = options?.columnAlign;
  const delimitedRowLabel = options?.delimitedRowLabel;
  const showGeneratedDate = options?.showGeneratedDate !== false;
  const showZeroAmounts = options?.showZeroAmounts === true;
  const spanGroupRows = options?.spanGroupRows === true;
  const groupRowFont = options?.groupRowFont ?? 'F2';
  const groupBySeparator = options?.groupBySeparator === true;
  const blockSpacingRows = groupBySeparator
    ? Math.max(0, Math.floor(options?.blockSpacingRows ?? 0))
    : 0;
  const subtitle = options?.subtitle?.trim() ? options.subtitle.trim() : '';
  const columnGroups = options?.columnGroups ?? [];
  const wrapText = options?.wrapText === true;
  const grid = options?.grid === true;
  const portrait = options?.orientation === 'portrait';
  const pageW = portrait ? 595 : 842;
  const pageH = portrait ? 842 : 595;
  const usableW = pageW - MARGIN * 2;

  const preambleSource = rows.slice(0, headerIndex);
  const preambleRows =
    preambleSource.length > 0 && (preambleSource[0]?.length ?? 0) === 1
      ? preambleSource.slice(1)
      : preambleSource;
  const preamble = preambleRows
    .map((row) =>
      row
        .map((cell) => cellText(cell))
        .filter((text) => text.trim() !== '')
        .join(' \xb7 '),
    )
    .filter((text) => text.trim() !== '');

  const dataRows = rows.slice(headerIndex + 1);
  const esFilaSeparadora = (cells: ReadonlyArray<PdfCell>): boolean =>
    cells.length > 0 && cells.map((cell) => cellText(cell)).every((text) => text.trim() === '---');
  const esFilaGrupo = (cells: ReadonlyArray<PdfCell>): boolean => {
    const textos = cells.map((cell) => cellText(cell));
    return textos.length > 0 && textos[0].trim() !== '' && textos.slice(1).every((text) => text.trim() === '');
  };
  const esFilaNota = (cells: ReadonlyArray<PdfCell>): boolean =>
    cells.length === 1 && cellText(cells[0]).trim() !== '';

  let blocks: DisplayBlock[];
  if (groupBySeparator) {
    blocks = [];
    let actual: Array<ReadonlyArray<PdfCell>> = [];
    for (const cells of dataRows) {
      if (esFilaSeparadora(cells)) {
        if (actual.length > 0) blocks.push({ rows: actual.map((celdas) => ({ cells: celdas })) });
        actual = [];
        continue;
      }
      actual.push(cells);
    }
    if (actual.length > 0) blocks.push({ rows: actual.map((celdas) => ({ cells: celdas })) });
  } else {
    blocks = dataRows.map((cells) => ({ rows: [{ cells }] }));
  }

  const filasDeBloques = blocks.flatMap((block) => block.rows.map((row) => row.cells));
  const filasDeContenido = filasDeBloques.filter((cells) => !esFilaNota(cells));
  const widthRows = [
    header,
    ...(spanGroupRows ? filasDeContenido.filter((cells) => !esFilaGrupo(cells)) : filasDeContenido),
  ];

  const numeric = numericColumns(widthRows, cols);
  const protectedCols = protectedColumns(widthRows, cols);
  const widths = columnWidths(widthRows, cols, usableW, protectedCols, amountColumns, ratioFormatColumn, wrapText);
  const minNumericW = 52;

  if (grid) {
    const amountSet = new Set(amountColumns ?? []);
    const amountIndexes = widths.map((_, i) => i).filter((i) => amountSet.has(i));
    const codeIndexes = widths.map((_, i) => i).filter((i) => protectedCols[i] && !amountSet.has(i));
    const textIndexes = widths.map((_, i) => i).filter((i) => !protectedCols[i]);

    for (const i of codeIndexes) widths[i] = Math.max(widths[i], 48);

    if (amountIndexes.length > 0) {
      const uniformAmount = Math.max(minNumericW, ...amountIndexes.map((i) => widths[i]));
      for (const i of amountIndexes) widths[i] = uniformAmount;
    }

    const fixedTotal = [...codeIndexes, ...amountIndexes].reduce((sum, i) => sum + widths[i], 0);
    const remainingText = usableW - fixedTotal;
    const minTextTotal = textIndexes.length * 90;

    if (textIndexes.length > 0) {
      if (remainingText >= minTextTotal) {
        const textNatural = textIndexes.reduce((sum, i) => sum + widths[i], 0);
        if (textNatural > 0 && Math.abs(textNatural - remainingText) > 1) {
          for (const i of textIndexes) widths[i] = remainingText * (widths[i] / textNatural);
        } else if (textNatural === 0) {
          for (const i of textIndexes) widths[i] = remainingText / textIndexes.length;
        }
      } else {
        const needed = minTextTotal - remainingText;
        if (amountIndexes.length > 0 && needed > 0) {
          const reducible = amountIndexes.reduce(
            (sum, i) => sum + Math.max(0, widths[i] - minNumericW),
            0,
          );
          const take = Math.min(needed, reducible);
          if (take > 0 && reducible > 0) {
            for (const i of amountIndexes) {
              widths[i] -= take * (Math.max(0, widths[i] - minNumericW) / reducible);
            }
          }
        }
        const afterFixed = [...codeIndexes, ...amountIndexes].reduce((sum, i) => sum + widths[i], 0);
        const finalRemaining = usableW - afterFixed;
        for (const i of textIndexes) widths[i] = Math.max(40, finalRemaining / textIndexes.length);
      }
    }

    const totalNow = widths.reduce((sum, w) => sum + w, 0);
    if (totalNow > 0 && Math.abs(totalNow - usableW) > 0.5) {
      const scale = usableW / totalNow;
      for (let i = 0; i < cols; i += 1) widths[i] *= scale;
    }
  }

  const starts: number[] = [];
  widths.reduce((acc, w) => {
    starts.push(acc);
    return acc + w;
  }, MARGIN);

  const hasGroups = columnGroups.length > 0;
  const headerLinesByCol: string[][] = header.map((_cell, i) => {
    if (!wrapText || hasGroups) return [''];
    const fit = Math.max(1, Math.floor((widths[i] - 6) / (HEADER_FONT * CHAR_W)));
    return wrapByChars(cellText(header[i]), fit);
  });
  const headerMaxLines = Math.max(1, ...headerLinesByCol.map((lines) => lines.length));
  const headerHeight = HEADER_H * (hasGroups ? 2 : wrapText ? headerMaxLines : 1);

  const pageStreams: string[] = [];
  let stream = '';
  const top = pageH - MARGIN;
  let totalPages = 1;

  const hLine = (y: number, from = MARGIN, to = MARGIN + usableW, width = 0.5, gray = 0.8) => {
    stream += `${num(gray)} g ${num(width)} w ${num(from)} ${num(y)} m ${num(to)} ${num(y)} l S 0 g\n`;
  };
  const vLine = (x: number, y1: number, y2: number, width = 0.5, gray = 0.8) => {
    stream += `${num(gray)} g ${num(width)} w ${num(x)} ${num(Math.min(y1, y2))} m ${num(x)} ${num(Math.max(y1, y2))} l S 0 g\n`;
  };

  const headerBlock = (first: boolean, yTop: number) => {
    let y = yTop;
    if (first) {
      stream += textOp('F2', 13, MARGIN, y - 13, title);
      let cursorY = y - 29;
      if (subtitle) {
        stream += textOp('F1', 8, MARGIN, cursorY, subtitle);
        cursorY -= 16;
      }
      if (showGeneratedDate) {
        stream += textOp('F1', 8, MARGIN, cursorY, `Generado el ${date(today())}`);
        cursorY -= 16;
      }
      const fit = Math.max(1, Math.floor((usableW - 6) / (8 * CHAR_W)));
      const preambleLines = wrapText
        ? preamble.flatMap((line) => wrapByChars(line, fit))
        : preamble.map((line) => truncate(line, fit));
      preambleLines.forEach((line, index) => {
        stream += textOp('F1', 8, MARGIN, cursorY - index * 13, line);
      });
      const infoOffset = (subtitle ? 16 : 0) + (showGeneratedDate ? 16 : 0);
      y -= 21 + infoOffset + preambleLines.length * 13;
    }

    stream += `0.92 g ${num(MARGIN)} ${num(y - headerHeight)} ${num(usableW)} ${headerHeight} re f 0 g\n`;

    if (hasGroups) {
      const groupTop = y;
      const groupBottom = y - HEADER_H;
      const subTop = groupBottom;
      const covered = new Set<number>();

      if (grid) {
        hLine(y, MARGIN, MARGIN + usableW, 0.6, 0.6);
        hLine(y - headerHeight, MARGIN, MARGIN + usableW, 0.6, 0.6);
        for (let i = 0; i <= cols; i += 1) {
          const x = i === cols ? MARGIN + usableW : starts[i];
          const strong = i === 0 || i === cols || i === 2 || i === 4 || i === 6 || i === 8;
          vLine(x, y, y - headerHeight, strong ? 0.6 : 0.35, strong ? 0.65 : 0.85);
        }
      }

      for (const group of columnGroups) {
        const from = Math.max(0, Math.min(cols - 1, group.from));
        const to = Math.max(from, Math.min(cols - 1, group.to));
        for (let i = from; i <= to; i += 1) covered.add(i);
        const x = starts[from];
        const w = starts[to] + widths[to] - starts[from];
        const label = cellText(group.label).trim();
        if (label) {
          const textW = approxTextWidth(label, HEADER_FONT);
          const tx = x + Math.max(3, (w - textW) / 2);
          stream += textOp('F2', HEADER_FONT, tx, groupTop - 11, label);
        }
        hLine(groupBottom, x, x + w, 0.5, 0.7);
      }

      for (let i = 0; i < cols; i += 1) {
        const raw = cellText(header[i]).trim();
        if (!raw) continue;
        const align = columnAlign?.[i] ?? (covered.has(i) ? 'center' : 'left');
        const maxW = widths[i] - 8;
        let size = HEADER_FONT;
        let text = raw;
        if (approxTextWidth(raw, size) > maxW) {
          size = Math.max(5.8, maxW / Math.max(1, raw.length * CHAR_W));
        }
        if (approxTextWidth(raw, size) > maxW) {
          const fit = Math.max(1, Math.floor(maxW / (size * CHAR_W)));
          text = raw.slice(0, fit);
        }
        const textW = approxTextWidth(text, size);
        const centeredY = y - headerHeight + (headerHeight - size) / 2 + 1;
        const baseline = covered.has(i) ? subTop - 11 : centeredY;
        let x = starts[i] + 4;
        if (align === 'right') x = starts[i] + widths[i] - 4 - textW;
        else if (align === 'center') x = starts[i] + (widths[i] - textW) / 2;
        stream += textOp('F2', size, x, baseline, text);
      }
    } else if (wrapText) {
      for (let i = 0; i < cols; i += 1) {
        const lines = headerLinesByCol[i] || [''];
        lines.forEach((line, lineIndex) => {
          if (!line) return;
          let x = starts[i] + 3;
          const textW = approxTextWidth(line, HEADER_FONT);
          if (columnAlign?.[i] === 'right') x = starts[i] + widths[i] - 3 - textW;
          else if (columnAlign?.[i] === 'center') x = starts[i] + (widths[i] - textW) / 2;
          stream += textOp('F2', HEADER_FONT, x, y - 11 - lineIndex * ROW_H, line);
        });
      }
    } else {
      for (let i = 0; i < cols; i += 1) {
        const text = truncate(
          cellText(header[i]),
          Math.max(1, Math.floor((widths[i] - 6) / (HEADER_FONT * CHAR_W))),
        );
        if (!text) continue;
        let x = starts[i] + 3;
        const textW = approxTextWidth(text, HEADER_FONT);
        if (columnAlign?.[i] === 'right') x = starts[i] + widths[i] - 3 - textW;
        else if (columnAlign?.[i] === 'center') x = starts[i] + (widths[i] - 3 - textW) / 2 + 3;
        stream += textOp('F2', HEADER_FONT, x, y - 11, text);
      }
    }

    return y - headerHeight;
  };

  let cursor = headerBlock(true, top);
  const newPage = () => {
    pageStreams.push(stream);
    totalPages += 1;
    stream = '';
    cursor = headerBlock(false, top);
  };

  const maxBlockHeight = top - headerHeight - BOTTOM_LIMIT;

  const measureRow = (row: { cells: ReadonlyArray<PdfCell> }) => {
    const cells = Array.from({ length: cols }, (_, i) => row.cells[i]);
    const texts = cells.map((c, i) => displayText(c, i, row.cells, amountColumns, ratioFormatColumn));
    const formatoRatio = ratioFormatOf(row.cells, ratioFormatColumn);
    const isSeparator = texts.every((t) => t.trim() === '---');
    const isGroup = texts[0].trim() !== '' && texts.slice(1).every((t) => t.trim() === '');
    const isDelimited = delimitedRowLabel !== undefined && texts.some((t) => t.trim() === delimitedRowLabel);
    const isNote = esFilaNota(row.cells);

    if (isSeparator) {
      return {
        height: ROW_H,
        isSeparator,
        isGroup,
        isDelimited,
        isNote,
        cells,
        texts,
        formatoRatio,
        linesByCol: [] as string[][],
        mergedLabel: false,
      };
    }

    if (isNote) {
      const fit = Math.max(1, Math.floor((usableW - 6) / (BODY_FONT * CHAR_W)));
      const lines = wrapText ? wrapByChars(cellText(row.cells[0]), fit) : [truncate(cellText(row.cells[0]), fit)];
      return {
        height: Math.max(ROW_H, lines.length * ROW_H),
        isSeparator,
        isGroup,
        isDelimited,
        isNote,
        cells,
        texts,
        formatoRatio,
        linesByCol: [lines],
        mergedLabel: false,
      };
    }

    const mergedLabel =
      wrapText &&
      !isGroup &&
      cols > 1 &&
      texts[0].trim() !== '' &&
      texts[1].trim() === '' &&
      (texts.slice(2).some((t) => t.trim() !== '') || cells.slice(2).some((c) => typeof c === 'number'));

    const linesByCol: string[][] = [];
    let maxLines = 1;

    for (let i = 0; i < cols; i += 1) {
      if (mergedLabel && i === 1) {
        linesByCol.push(['']);
        continue;
      }
      const colMonto = amountColumns?.includes(i) === true;
      if (colMonto && !formatoRatio && !showZeroAmounts && (cells[i] === 0 || cells[i] === '0')) {
        linesByCol.push(['']);
        continue;
      }
      const protegida = esCeldaProtegida(cells[i]);
      if (protegida) {
        linesByCol.push([texts[i]]);
        continue;
      }
      const width = mergedLabel && i === 0 ? widths[0] + widths[1] - 6 : widths[i] - 6;
      const fit = Math.max(1, Math.floor(width / (BODY_FONT * CHAR_W)));
      const lines = wrapText ? wrapByChars(texts[i], fit) : [truncate(texts[i], fit)];
      linesByCol.push(lines);
      if (lines.length > maxLines) maxLines = lines.length;
    }

    return {
      height: Math.max(ROW_H, maxLines * ROW_H),
      isSeparator,
      isGroup,
      isDelimited,
      isNote,
      cells,
      texts,
      formatoRatio,
      linesByCol,
      mergedLabel,
    };
  };

  const drawMeasuredRow = (m: ReturnType<typeof measureRow>) => {
    const { cells, texts, formatoRatio, isSeparator, isGroup, isDelimited, isNote, linesByCol, height, mergedLabel } = m;
    const topY = cursor;
    const bottomY = cursor - height;
    const baselineTop = cursor - 8;

    if (isSeparator) {
      hLine(baselineTop + 3);
      cursor -= ROW_H;
      return;
    }

    if (isNote) {
      if (grid) {
        stream += `0.97 g ${num(MARGIN)} ${num(bottomY)} ${num(usableW)} ${num(height)} re f 0 g\n`;
        hLine(topY, MARGIN, MARGIN + usableW, 0.5, 0.75);
        hLine(bottomY, MARGIN, MARGIN + usableW, 0.5, 0.75);
        vLine(MARGIN, topY, bottomY, 0.5, 0.75);
        vLine(MARGIN + usableW, topY, bottomY, 0.5, 0.75);
      }
      const lines = linesByCol[0] || [''];
      lines.forEach((line, index) => {
        if (!line) return;
        stream += textOp('F1', BODY_FONT, MARGIN + 3, baselineTop - index * ROW_H, line);
      });
      cursor -= height;
      return;
    }

    if (spanGroupRows && isGroup) {
      const fitSpan = Math.max(1, Math.floor((usableW - 6) / (BODY_FONT * CHAR_W)));
      const textSpan = truncate(texts[0], fitSpan);
      if (textSpan) stream += textOp(groupRowFont, BODY_FONT, starts[0] + 3, baselineTop, textSpan);
      if (grid) {
        hLine(bottomY, MARGIN, MARGIN + usableW, 0.4, 0.82);
      }
      cursor -= height;
      return;
    }

    const isTotalLabel = mergedLabel;
    const isGrandTotal = isTotalLabel && /sumas iguales/i.test(texts[0]);

    if (grid) {
      if (isTotalLabel) {
        stream += `0.95 g ${num(MARGIN)} ${num(bottomY)} ${num(usableW)} ${num(height)} re f 0 g\n`;
      }
      hLine(topY, MARGIN, MARGIN + usableW, isGrandTotal ? 0.8 : 0.4, isTotalLabel ? 0.55 : 0.82);
      hLine(bottomY, MARGIN, MARGIN + usableW, isGrandTotal ? 0.8 : 0.4, isGrandTotal ? 0.45 : 0.82);
      for (let i = 0; i <= cols; i += 1) {
        if (mergedLabel && i === 1) continue;
        const x = i === cols ? MARGIN + usableW : starts[i];
        const strong = i === 0 || i === cols || i === 2 || i === 4 || i === 6 || i === 8;
        vLine(x, topY, bottomY, strong ? 0.6 : 0.35, strong ? 0.65 : 0.85);
      }
    } else if (isDelimited) {
      hLine(baselineTop + 6);
      hLine(bottomY);
    }

    for (let i = 0; i < cols; i += 1) {
      if (mergedLabel && i === 1) continue;
      const colMonto = amountColumns?.includes(i) === true;
      if (colMonto && !formatoRatio && !showZeroAmounts && (cells[i] === 0 || cells[i] === '0')) continue;
      const protegida = esCeldaProtegida(cells[i]);
      const font = isDelimited || (isGroup && i === 0) || isTotalLabel ? 'F2' : 'F1';
      let size = BODY_FONT;
      const rawText = texts[i] ?? '';
      if (protegida) {
        const availPt = Math.max(widths[i] - 6, 1);
        const neededPt = approxTextWidth(rawText, BODY_FONT);
        if (neededPt > availPt) {
          size = Math.max(4.5, availPt / Math.max(1, rawText.length * CHAR_W));
        }
      }
      const lines = protegida ? [rawText] : linesByCol[i] || [''];
      const colW = mergedLabel && i === 0 ? widths[0] + widths[1] : widths[i];
      const colX = starts[i];

      lines.forEach((line, index) => {
        if (!line) return;
        const pad = grid ? 4 : 3;
        let x = colX + pad;
        const align = columnAlign?.[i] ?? (alignRight || numeric[i] ? 'right' : 'left');
        const textW = approxTextWidth(line, size);
        if (!(mergedLabel && i === 0) && align === 'right') x = colX + colW - pad - textW;
        else if (!(mergedLabel && i === 0) && align === 'center') x = colX + (colW - textW) / 2;
        stream += textOp(font, size, x, baselineTop - index * ROW_H, line);
      });
    }

    cursor -= height;
  };

  blocks.forEach((block, blockIndex) => {
    const measuredRows = block.rows.map((row) => measureRow(row));
    const rowsHeight = measuredRows.reduce((sum, item) => sum + item.height, 0);
    const spacingH = blockIndex < blocks.length - 1 ? blockSpacingRows * ROW_H : 0;
    const totalBlockH = rowsHeight + spacingH;

    if (rowsHeight <= maxBlockHeight) {
      if (cursor - totalBlockH < BOTTOM_LIMIT) newPage();
      measuredRows.forEach(drawMeasuredRow);
      cursor -= spacingH;
    } else {
      measuredRows.forEach((mRow) => {
        if (cursor - mRow.height < BOTTOM_LIMIT) newPage();
        drawMeasuredRow(mRow);
      });
      cursor -= spacingH;
    }
  });

  if (blocks.length === 0) {
    stream += textOp('F1', BODY_FONT, MARGIN, cursor - 8, '(sin datos)');
  }
  pageStreams.push(stream);

  const encoder = new TextEncoder();
  const byteLen = (s: string) => encoder.encode(s).length;

  const footer = (index: number) =>
    textOp('F1', BODY_FONT, MARGIN, 24, `Plasticina · Página ${index} de ${totalPages}`);
  const contents = pageStreams.map(
    (body, i) => `${body}0.4 g\n${footer(i + 1)}0 g\n`,
  );

  const pageObject = (page: number) => 6 + page * 2;
  const contentObject = (page: number) => 7 + page * 2;
  const objects: string[] = [];

  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push(
    `<< /Type /Pages /Kids [${contents.map((_, i) => `${pageObject(i)} 0 R`).join(' ')}] /Count ${contents.length} >>`,
  );
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>');

  contents.forEach((body, i) => {
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentObject(i)} 0 R >>`,
    );
    objects.push(`<< /Length ${byteLen(body)} >>\nstream\n${body}endstream`);
  });

  let pdf = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(byteLen(pdf));
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });

  const xrefAt = byteLen(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i += 1) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return bytes;
}

export interface PdfExportRequest {
  kind: PdfKind;
  params?: Record<string, unknown>;
  filename: string;
  title: string;
  successMessage?: string;
  orientation?: 'portrait' | 'landscape';
  amountColumns?: number[];
  headerIndex?: number;
  ratioFormatColumn?: number;
  alignRight?: boolean;
  columnAlign?: Array<PdfColumnAlign>;
  groupBySeparator?: boolean;
  blockSpacingRows?: number;
  delimitedRowLabel?: string;
  showGeneratedDate?: boolean;
  spanGroupRows?: boolean;
  groupRowFont?: string;
  showZeroAmounts?: boolean;
  subtitle?: string;
  columnGroups?: Array<PdfColumnGroup>;
  wrapText?: boolean;
  grid?: boolean;
  transformRows?: (rows: ExportRows) => ReadonlyArray<ReadonlyArray<PdfCell>>;
}

type RunExportRows = (
  method: 'exportRows',
  payload: { kind: CsvKind | PdfKind; params?: Record<string, unknown> },
) => Promise<ExportRows>;

type Flash = (type: string, text: string) => void;

export async function exportPdfReport(
  run: RunExportRows,
  flash: Flash,
  request: PdfExportRequest,
): Promise<void> {
  const filasCrudas = await run('exportRows', { kind: request.kind, params: request.params });
  const rows = request.transformRows ? request.transformRows(filasCrudas) : filasCrudas;
  const bytes = buildPdfReport(rows, request.title, {
    orientation: request.orientation,
    amountColumns: request.amountColumns,
    headerIndex: request.headerIndex,
    ratioFormatColumn: request.ratioFormatColumn,
    alignRight: request.alignRight,
    columnAlign: request.columnAlign,
    groupBySeparator: request.groupBySeparator,
    blockSpacingRows: request.blockSpacingRows,
    delimitedRowLabel: request.delimitedRowLabel,
    showGeneratedDate: request.showGeneratedDate,
    spanGroupRows: request.spanGroupRows,
    groupRowFont: request.groupRowFont,
    showZeroAmounts: request.showZeroAmounts,
    subtitle: request.subtitle,
    columnGroups: request.columnGroups,
    wrapText: request.wrapText,
    grid: request.grid,
  });

  const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const blob = new Blob([arrayBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = request.filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  flash('success', request.successMessage ?? `PDF "${request.filename}" generado correctamente.`);
}
