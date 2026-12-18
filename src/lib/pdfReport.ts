import type { CsvKind, ExportRows, PdfKind } from '../types/api';
import { date, today } from './format';

export type PdfCell = string | number | null | undefined;

const MARGIN = 36;
const BODY_FONT = 7.5;
const HEADER_FONT = 8;
const ROW_H = 11;
const HEADER_H = 15;
const CHAR_W = 0.52;
const BOTTOM_LIMIT = MARGIN + 14;
const JOURNAL_GAP = 6;
const JOURNAL_LINE_PAD = 3;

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
    if (mapped !== undefined) out += mapped;
    else if (ch.codePointAt(0)! <= 255) out += ch;
    else out += '?';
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

function displayText(value: PdfCell, colIndex: number, grouped: boolean, amountColumns?: number[]): string {
  const esMonto = (grouped && (colIndex === 5 || colIndex === 6)) || amountColumns?.includes(colIndex) === true;
  return esMonto ? journalAmountText(value) : cellText(value);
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

function textOp(font: string, size: number, x: number, y: number, text: string): string {
  return `BT /${font} ${num(size)} Tf 1 0 0 1 ${num(x)} ${num(y)} Tm (${encodeText(text)}) Tj ET\n`;
}

function columnWidths(
  rows: ReadonlyArray<ReadonlyArray<PdfCell>>,
  cols: number,
  grouped: boolean,
  usableW: number,
  protectedCols: boolean[],
  amountColumns?: number[],
): number[] {
  const widths = Array.from({ length: cols }, () => 0);
  const textWeights: Array<{ index: number; weight: number }> = [];
  let protectedTotal = 0;
  for (let i = 0; i < cols; i += 1) {
    if (protectedCols[i]) {
      let maxPt = cellText(rows[0]?.[i]).length * HEADER_FONT * 0.56;
      for (let r = 1; r < rows.length; r += 1) {
        const value = rows[r]?.[i];
        if (esCeldaProtegida(value)) {
          maxPt = Math.max(maxPt, displayText(value, i, grouped, amountColumns).length * BODY_FONT * 0.56);
        }
      }
      widths[i] = maxPt + 6;
      protectedTotal += widths[i];
    } else {
      let weight = cellText(rows[0]?.[i]).length;
      const sample = Math.min(rows.length, 201);
      for (let r = 1; r < sample; r += 1) {
        weight = Math.max(weight, Math.min(cellText(rows[r]?.[i]).length, 40));
      }
      textWeights.push({ index: i, weight: Math.max(6, Math.min(42, weight || 6)) });
    }
  }
  const minTextW = 24;
  if (protectedTotal > 0 && usableW - protectedTotal < textWeights.length * minTextW) {
    const availProtected = Math.max(usableW - textWeights.length * minTextW, 0);
    const scale = availProtected / protectedTotal;
    for (let i = 0; i < cols; i += 1) {
      if (protectedCols[i]) widths[i] *= scale;
    }
    protectedTotal = availProtected;
  }
  const remaining = Math.max(usableW - protectedTotal, 0);
  const totalWeight = textWeights.reduce((sum, item) => sum + item.weight, 0) || 1;
  for (const item of textWeights) {
    widths[item.index] = (item.weight / totalWeight) * remaining;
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

interface DisplayRow {
  cells: ReadonlyArray<PdfCell>;
  bold?: boolean;
}

interface DisplayBlock {
  rows: DisplayRow[];
}

function journalBlocks(dataRows: ReadonlyArray<ReadonlyArray<PdfCell>>): DisplayBlock[] {
  const blocks: DisplayBlock[] = [];
  let current: Array<ReadonlyArray<PdfCell>> = [];
  let key = '';
  let debe = 0;
  let haber = 0;
  const flush = () => {
    if (current.length === 0) return;
    const numero = cellText(current[0][0]);
    blocks.push({
      rows: [
        ...current.map((cells) => ({ cells })),
        { cells: ['', '', `Subtotal asiento N° ${numero}`, '', '', debe, haber], bold: true },
      ],
    });
    current = [];
    key = '';
    debe = 0;
    haber = 0;
  };
  for (const row of dataRows) {
    const rowKey = [0, 1, 2].map((i) => cellText(row[i])).join('\u0001');
    if (current.length > 0 && rowKey !== key) flush();
    key = rowKey;
    current.push(row);
    debe += Number(row[5]) || 0;
    haber += Number(row[6]) || 0;
  }
  flush();
  return blocks;
}

export interface BuildPdfOptions {
  groupJournals?: boolean;
  orientation?: 'portrait' | 'landscape';
  amountColumns?: number[];
}

export function buildPdfReport(
  rows: ReadonlyArray<ReadonlyArray<PdfCell>>,
  title: string,
  options?: BuildPdfOptions,
): Uint8Array {
  const header = rows[0] ?? [];
  const cols = Math.max(1, header.length);
  const grouped = options?.groupJournals ?? false;
  const amountColumns = options?.amountColumns;
  const portrait = options?.orientation === 'portrait';
  const pageW = portrait ? 595 : 842;
  const pageH = portrait ? 842 : 595;
  const usableW = pageW - MARGIN * 2;
  const dataRows = rows.slice(1);
  const blocks: DisplayBlock[] = grouped
    ? journalBlocks(dataRows)
    : dataRows.map((cells) => ({ rows: [{ cells }] }));
  const widthRows = [header, ...blocks.flatMap((block) => block.rows.map((row) => row.cells))];
  const numeric = numericColumns(widthRows, cols);
  const protectedCols = protectedColumns(widthRows, cols);
  const widths = columnWidths(widthRows, cols, grouped, usableW, protectedCols, amountColumns);
  const starts: number[] = [];
  widths.reduce((acc, w) => {
    starts.push(acc);
    return acc + w;
  }, MARGIN);

  const pageStreams: string[] = [];
  let stream = '';
  const top = pageH - MARGIN;
  let totalPages = 1;

  const headerBlock = (first: boolean, yTop: number) => {
    let y = yTop;
    if (first) {
      stream += textOp('F2', 13, MARGIN, y - 13, title);
      stream += textOp('F1', 8, MARGIN, y - 29, `Generado el ${date(today())}`);
      y -= 37;
    }
    stream += `0.92 g ${num(MARGIN)} ${num(y - HEADER_H)} ${num(usableW)} ${HEADER_H} re f 0 g\n`;
    for (let i = 0; i < cols; i += 1) {
      const text = truncate(cellText(header[i]), Math.max(1, Math.floor((widths[i] - 6) / (HEADER_FONT * CHAR_W))));
      if (text) stream += textOp('F2', HEADER_FONT, starts[i] + 3, y - 11, text);
    }
    return y - HEADER_H;
  };

  let cursor = headerBlock(true, top);
  const newPage = () => {
    pageStreams.push(stream);
    totalPages += 1;
    stream = '';
    cursor = headerBlock(false, top);
  };
  const maxBlockRows = Math.floor(
    (top - HEADER_H - BOTTOM_LIMIT - (grouped ? JOURNAL_LINE_PAD * 3 : 0)) / ROW_H,
  );
  const hLine = (y: number) => {
    stream += `0.8 g 0.5 w ${num(MARGIN)} ${num(y)} m ${num(MARGIN + usableW)} ${num(y)} l S 0 g\n`;
  };

  const drawRow = (row: DisplayRow) => {
    const cells = Array.from({ length: cols }, (_, i) => row.cells[i]);
    const texts = cells.map((c, i) => displayText(c, i, grouped, amountColumns));
    const isSeparator = texts.every((t) => t.trim() === '---');
    const isGroup = texts[0].trim() !== '' && texts.slice(1).every((t) => t.trim() === '');
    const baseline = cursor - 8;
    if (isSeparator) {
      hLine(baseline + 3);
    } else {
      for (let i = 0; i < cols; i += 1) {
        const colMonto = (grouped && (i === 5 || i === 6)) || amountColumns?.includes(i) === true;
        if (colMonto && (cells[i] === 0 || cells[i] === '0')) continue;
        const fit = Math.max(1, Math.floor((widths[i] - 6) / (BODY_FONT * CHAR_W)));
        const protegida = esCeldaProtegida(cells[i]);
        const text = protegida ? texts[i] : truncate(texts[i], fit);
        if (!text) continue;
        const font = row.bold || (isGroup && i === 0) ? 'F2' : 'F1';
        let size = BODY_FONT;
        if (protegida) {
          const availPt = Math.max(widths[i] - 6, 1);
          const neededPt = text.length * BODY_FONT * 0.56;
          if (neededPt > availPt) size = Math.max(4.5, availPt / (text.length * 0.56));
        }
        let x = starts[i] + 3;
        if (numeric[i]) x = starts[i] + widths[i] - 3 - text.length * size * 0.56;
        stream += textOp(font, size, x, baseline, text);
      }
    }
    cursor -= ROW_H;
  };

  blocks.forEach((block, blockIndex) => {
    const blockH = block.rows.length * ROW_H + (grouped ? JOURNAL_LINE_PAD * 3 : 0);
    const drawBlockRow = (row: DisplayRow, rowIndex: number) => {
      const esSubtotal = grouped && rowIndex === block.rows.length - 1;
      if (esSubtotal) {
        cursor -= JOURNAL_LINE_PAD;
        hLine(cursor + JOURNAL_LINE_PAD / 2);
      }
      drawRow(row);
      if (esSubtotal) {
        cursor -= JOURNAL_LINE_PAD;
        hLine(cursor + JOURNAL_LINE_PAD / 2);
      }
    };
    if (block.rows.length <= maxBlockRows) {
      if (cursor - blockH < BOTTOM_LIMIT) newPage();
      if (grouped) {
        cursor -= JOURNAL_LINE_PAD;
        hLine(cursor + JOURNAL_LINE_PAD / 2);
      }
      block.rows.forEach(drawBlockRow);
    } else {
      if (grouped) {
        if (cursor - ROW_H - JOURNAL_LINE_PAD < BOTTOM_LIMIT) newPage();
        cursor -= JOURNAL_LINE_PAD;
        hLine(cursor + JOURNAL_LINE_PAD / 2);
      }
      block.rows.forEach((row, rowIndex) => {
        const extra = grouped && rowIndex === block.rows.length - 1 ? JOURNAL_LINE_PAD : 0;
        if (cursor - ROW_H - extra < BOTTOM_LIMIT) newPage();
        drawBlockRow(row, rowIndex);
      });
    }
    if (grouped && blockIndex < blocks.length - 1) {
      if (cursor - JOURNAL_GAP < BOTTOM_LIMIT) newPage();
      else cursor -= JOURNAL_GAP;
    }
  });
  if (blocks.length === 0) {
    stream += textOp('F1', BODY_FONT, MARGIN, cursor - 8, '(sin datos)');
  }
  pageStreams.push(stream);

  const footer = (index: number) =>
    textOp('F1', BODY_FONT, MARGIN, 24, `Plasticina · Página ${index} de ${totalPages}`);
  const contents = pageStreams.map(
    (body, i) => `${body}0.4 g\n${footer(i + 1)}0 g\n`,
  );

  const pageObject = (page: number) => 5 + page * 2;
  const contentObject = (page: number) => 6 + page * 2;
  const objects: string[] = [];
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push(
    `<< /Type /Pages /Kids [${contents.map((_, i) => `${pageObject(i)} 0 R`).join(' ')}] /Count ${contents.length} >>`,
  );
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  contents.forEach((body, i) => {
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObject(i)} 0 R >>`,
    );
    objects.push(`<< /Length ${body.length} >>\nstream\n${body}endstream`);
  });

  let pdf = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = pdf.length;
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
  groupJournals?: boolean;
  orientation?: 'portrait' | 'landscape';
  amountColumns?: number[];
}

type RunExportRows = (
  method: 'exportRows',
  payload: { kind: CsvKind; params?: Record<string, unknown> },
) => Promise<ExportRows>;

type Flash = (type: string, text: string) => void;

export async function exportPdfReport(
  run: RunExportRows,
  flash: Flash,
  request: PdfExportRequest,
): Promise<void> {
  const rows = await run('exportRows', { kind: request.kind, params: request.params });
  const bytes = buildPdfReport(rows, request.title, {
    groupJournals: request.groupJournals,
    orientation: request.orientation,
    amountColumns: request.amountColumns,
  });
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = request.filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  flash('success', request.successMessage ?? 'PDF generado correctamente.');
}
