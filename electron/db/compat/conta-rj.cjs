'use strict';

const { TextDecoder } = require('node:util');

const HEADERS = ['N° Asiento', 'Fecha', 'Glosa / Descripción', 'Código Cuenta', 'Nombre Cuenta', 'Debe', 'Haber'];

function toBuffer(input) {
  if (Buffer.isBuffer(input)) return input;
  const tag = Object.prototype.toString.call(input);
  if (tag === '[object ArrayBuffer]' || tag === '[object SharedArrayBuffer]') {
    return Buffer.from(new Uint8Array(input));
  }
  if (ArrayBuffer.isView(input)) return Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (Array.isArray(input)) return Buffer.from(input);
  if (typeof input === 'string') return Buffer.from(input, 'utf8');
  return Buffer.alloc(0);
}

function decode(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    void 0;
  }
  try {
    return new TextDecoder('windows-1252', { fatal: true }).decode(bytes);
  } catch {
    void 0;
  }
  return bytes.toString('latin1');
}

function parseAmount(value) {
  let normalized = String(value === undefined || value === null ? '' : value)
    .trim()
    .replace(/\./g, '')
    .replace(/ /g, '');
  if (!normalized) return '0';
  if (normalized.includes(',')) normalized = normalized.replace(/,/g, '.');
  const amount = Number(normalized);
  if (!Number.isFinite(amount)) return normalized || '0';
  return Number.isInteger(amount) ? String(Math.trunc(amount)) : String(amount);
}

function csvField(value) {
  const text = String(value === undefined || value === null ? '' : value);
  if (!/[;"\r\n]/.test(text)) return text;
  return `"${text.replace(/"/g, '""')}"`;
}

function convertContaRj(input) {
  const text = decode(toBuffer(input));
  const rows = [];
  let date = '';
  let entry = '';
  let description = '';

  text.split(/\r\n|[\n\r]/).forEach((line) => {
    if (!line.trim()) return;
    const parts = line.split(';');
    const first = (parts[0] || '').trim();
    const second = parts.length > 1 ? parts[1].trim() : '';

    if (first.startsWith('COMPROBANTES INGRESADOS EL')) {
      date = (parts.length > 1 ? parts[1].trim() : '').replace(/-/g, '/');
      return;
    }

    if (second === 'ASIENTOS DE DIARIO' && /^[0-9]+$/.test(first)) {
      entry = parts.length > 2 ? parts[2].trim() : '';
      description = parts.length > 3 ? parts[3].trim() : '';
      return;
    }

    if (/^[0-9]+$/.test(first) && /^[0-9]/.test(second.slice(0, 1))) {
      rows.push([
        entry,
        date,
        description,
        second,
        parts.length > 4 ? parts[4].trim() : '',
        parseAmount(parts.length > 6 ? parts[6] : '0'),
        parseAmount(parts.length > 7 ? parts[7] : '0'),
      ]);
    }
  });

  const lines = [HEADERS, ...rows].map((row) => row.map(csvField).join(';'));
  return {
    text: `\uFEFF${lines.join('\r\n')}\r\n`,
    count: rows.length,
  };
}

module.exports = { convertContaRj };
