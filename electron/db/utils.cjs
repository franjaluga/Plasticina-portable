'use strict';

const MONTHS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

function assert(condition, message) {
  if (!condition) throw new Error(message || 'Datos inválidos.');
}

function num(value) {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'boolean') return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function round2(value) {
  return Math.round((num(value) + Number.EPSILON) * 100) / 100;
}

function pesosEnteros(value) {
  if (value === null || value === undefined || typeof value === 'boolean') return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const parsed = typeof value === 'string' ? parseAmount(value) : Number(value);
  return Number.isInteger(parsed) ? parsed : null;
}

function redondeoImpuesto(value) {
  return Math.round(num(value));
}

function normalizeUtmInteger(value) {
  const text = String(value === null || value === undefined ? '' : value).trim().replace(',', '.');
  if (!/^\d+(?:\.0+)?$/.test(text)) return null;
  const parsed = Number(text);
  return Number.isSafeInteger(parsed) && parsed > 0 ? String(parsed) : null;
}

function isIntegerValue(value, min, max) {
  if (typeof value === 'boolean') return false;
  if (typeof value === 'number' && !Number.isInteger(value)) return false;
  if (typeof value === 'string' && !/^[+-]?\d+$/.test(value.trim())) return false;
  if (typeof value !== 'number' && typeof value !== 'string') return false;
  const parsed = Number(value);
  if (min !== undefined && parsed < min) return false;
  if (max !== undefined && parsed > max) return false;
  return Number.isFinite(parsed);
}

function isNumericValue(value) {
  if (value === null || value === undefined || typeof value === 'boolean') return false;
  const text = String(value).trim();
  if (text === '') return false;
  return Number.isFinite(Number(text));
}

function pad(value) {
  return String(value).padStart(2, '0');
}

function makeIso(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (month < 1 || month > 12 || day < 1) return null;
  if (day > new Date(year, month, 0).getDate()) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

function parseDate(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (text === '') return null;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  if (match) return makeIso(Number(match[1]), Number(match[2]), Number(match[3]));
  match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:$|[ T])/.exec(text);
  if (match) return makeIso(Number(match[3]), Number(match[2]), Number(match[1]));
  match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2})(?:$|[ T])/.exec(text);
  if (match) return makeIso(2000 + Number(match[3]), Number(match[2]), Number(match[1]));
  const time = Date.parse(text);
  if (!Number.isNaN(time)) {
    const date = new Date(time);
    return makeIso(date.getFullYear(), date.getMonth() + 1, date.getDate());
  }
  return null;
}

function formatDate(value) {
  const iso = parseDate(value);
  if (!iso) return '';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function monthEnd(year, month) {
  let targetYear = year;
  let targetMonth = month;
  if (typeof year === 'string' && targetMonth === undefined) {
    const iso = parseDate(year);
    if (!iso) return null;
    targetYear = Number(iso.slice(0, 4));
    targetMonth = Number(iso.slice(5, 7));
  } else if (year && typeof year === 'object' && targetMonth === undefined) {
    targetYear = year.year;
    targetMonth = year.month;
  }
  targetYear = Number(targetYear);
  targetMonth = Number(targetMonth);
  if (!Number.isInteger(targetYear) || !Number.isInteger(targetMonth)) return null;
  if (targetYear < 2000 || targetMonth < 1 || targetMonth > 12) return null;
  return makeIso(targetYear, targetMonth, new Date(targetYear, targetMonth, 0).getDate());
}

function normalizeText(value) {
  return String(value === null || value === undefined ? '' : value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function canonicalHeader(value) {
  return normalizeText(value).replace(/[^a-z0-9]/g, '');
}

function monthName(month) {
  const value = Number(month);
  return Number.isInteger(value) && value >= 1 && value <= 12 ? MONTHS[value - 1] : '';
}

function decodeText(value) {
  if (value === null || value === undefined) return '';
  if (Buffer.isBuffer(value)) return value.toString('utf8');
  if (typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView(value)) {
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('utf8');
  }
  if (typeof ArrayBuffer !== 'undefined' && value instanceof ArrayBuffer) {
    return Buffer.from(value).toString('utf8');
  }
  return String(value);
}

function detectDelimiter(source) {
  const counts = { ',': 0, ';': 0, '\t': 0, '|': 0 };
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      if (character === '"') {
        if (source[index + 1] === '"') index += 1;
        else quoted = false;
      }
      continue;
    }
    if (character === '"') quoted = true;
    else if (character === '\n' || character === '\r') break;
    else if (Object.prototype.hasOwnProperty.call(counts, character)) counts[character] += 1;
  }
  let best = ',';
  Object.keys(counts).forEach((candidate) => {
    if (counts[candidate] > counts[best]) best = candidate;
  });
  return best;
}

function csvParse(text, delimiter) {
  const source = decodeText(text).replace(/^\uFEFF/, '');
  if (source === '') return [];
  const separator = delimiter ? String(delimiter).charAt(0) : detectDelimiter(source);
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      if (character === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += character;
      }
      continue;
    }
    if (character === '"' && field === '') {
      quoted = true;
    } else if (character === separator) {
      row.push(field);
      field = '';
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && source[index + 1] === '\n') index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += character;
    }
  }
  if (quoted) throw new Error('CSV inválido: comilla sin cerrar.');
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => String(cell).trim() !== ''));
}

function csvEscape(value) {
  let text = String(value === null || value === undefined ? '' : value);
  const looksNumeric = /^\s*-?\d+([.,]\d+)?\s*$/.test(text);
  if (typeof value === 'string' && !looksNumeric && /^\s*[=+\-@]/.test(text)) text = `'${text}`;
  return /[;"\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function parseAmount(value) {
  if (value === null || value === undefined) return 0;
  const text = String(value).trim().replace(/\s/g, '');
  if (text === '') return 0;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(text)) return Number(text.replace(/\./g, '').replace(',', '.'));
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) return Number(text.replace(/,/g, ''));
  if (/^-?\d+,\d+$/.test(text)) return Number(text.replace(',', '.'));
  return Number(text);
}

function normalizeRut(value) {
  return String(value === null || value === undefined ? '' : value).replace(/[\s.]/g, '').toUpperCase();
}

function nullable(value) {
  return value === '' || value === null || value === undefined ? null : value;
}

function requireActiveOwner(repository) {
  const owner = repository.active();
  if (!owner) throw new Error('No hay una empresa activa seleccionada.');
  return owner;
}

module.exports = {
  MONTHS,
  assert,
  num,
  round2,
  pesosEnteros,
  redondeoImpuesto,
  normalizeUtmInteger,
  isIntegerValue,
  isNumericValue,
  makeIso,
  parseDate,
  formatDate,
  today,
  monthEnd,
  normalizeText,
  canonicalHeader,
  monthName,
  csvParse,
  csvEscape,
  normalizeRut,
  parseAmount,
  nullable,
  requireActiveOwner,
};
