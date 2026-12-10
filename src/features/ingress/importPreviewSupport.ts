import { useEffect, useRef, useState } from 'react';
import { api } from '../../api/client';
import type { ImportKind, ImportPreview, ImportRow, ImportValidation } from '../../types/api';

export const FIELD_ALIASES: Record<string, string[]> = {
  tipodoc: ['documentTypeId'],
  nombredocumento: ['documentTypeName'],
  rutproveedor: ['rut'],
  rutcliente: ['rut'],
  rutreceptor: ['rut'],
  rut: ['rut'],
  razonsocial: ['entityName'],
  entityname: ['entityName'],
  nombre: ['entityName'],
  folio: ['folio'],
  nro: ['folio'],
  numero: ['folio'],
  fechadocto: ['date'],
  fecha: ['date'],
  date: ['date'],
  montototal: ['total'],
  total: ['total'],
  montoneto: ['net'],
  neto: ['net'],
  net: ['net'],
  montoexento: ['exempt'],
  exento: ['exempt'],
  exempt: ['exempt'],
  montoiva: ['vatRec'],
  montorecuperable: ['vatRec'],
  vatrec: ['vatRec'],
  montoivanorecuperable: ['vatNoRec'],
  vatnorec: ['vatNoRec'],
  valorotroimpuesto: ['plusOthTax'],
  codigootroimpuesto: ['taxCode'],
  codotroimpuesto: ['taxCode'],
  codimp: ['taxCode'],
  codigoimpuesto: ['taxCode'],
  tasaotroimpuesto: ['taxRate'],
  tasaotroimp: ['taxRate'],
  tasa: ['taxRate'],
  tipocompra: ['purchaseType'],
  ivaretenidototal: ['minusOthTax'],
  rutref: ['rutRef'],
  foliodoctoreferencia: ['folioRef'],
  folioref: ['folioRef'],
  tipodocreferencia: ['tdRef'],
  tdref: ['tdRef'],
  fecharecepcion: ['dateCentralize'],
  datecentralize: ['dateCentralize'],
  mesregistro: ['monthRegister'],
  anoregistro: ['yearRegister'],
};

export const REQUIRED_HEADERS: Record<ImportKind, string[]> = {
  purchases: ['Tipo Doc', 'RUT Proveedor', 'Razon Social', 'Folio', 'Fecha Docto', 'Monto Total'],
  'sales-invoice': [
    'Tipo Doc',
    'Rut cliente',
    'Razon Social',
    'Folio',
    'Fecha Docto',
    'Monto Exento',
    'Monto Neto',
    'Monto IVA',
    'Monto total',
  ],
  'sales-boleta': [
    'Tipo Doc',
    'RUT Receptor',
    'Folio',
    'Fecha Docto',
    'Monto Exento',
    'Monto Neto',
    'Monto IVA',
    'Monto Total',
  ],
};

export const EMPTY_PREVIEW: ImportPreview = {
  headers: [],
  rows: [],
  issues: {},
  valid: true,
};

export function canonical(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function displayValue(value: ImportRow[string]): string {
  if (value === undefined || value === null || Array.isArray(value) || typeof value === 'object') {
    return '';
  }
  return String(value);
}

export function cellValue(row: ImportRow, header: string): string {
  const direct = displayValue(row[header]);
  if (direct !== '') return direct;
  const key = canonical(header);
  for (const candidate of [key, ...(FIELD_ALIASES[key] ?? [])]) {
    const value = displayValue(row[candidate]);
    if (value !== '') return value;
  }
  return '';
}

export function updateCell(row: ImportRow, header: string, value: string): ImportRow {
  const key = canonical(header);
  const next: ImportRow = { ...row, [header]: value };
  for (const target of [key, ...(FIELD_ALIASES[key] ?? [])]) next[target] = value;
  return next;
}

export function cleanRows(rows: ImportRow[]): Array<Record<string, string | number | null>> {
  return rows.map((row) => {
    const clean: Record<string, string | number | null> = {};
    Object.entries(row).forEach(([key, value]) => {
      if (key.startsWith('__') || value === undefined) return;
      if (value !== null && (Array.isArray(value) || typeof value === 'object')) return;
      clean[key] = value;
    });
    return clean;
  });
}

export function rowErrorMessages(row: ImportRow | undefined): string[] {
  if (!row) return [];
  const errors = row.__errors;
  return Array.isArray(errors) ? errors.map(String) : [];
}

export function rowErrorFields(row: ImportRow | undefined): Record<string, string[]> {
  if (!row) return {};
  const fields = row.__errorFields;
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return {};
  return fields as Record<string, string[]>;
}

export function cellErrorMessages(row: ImportRow | undefined, header: string): string[] {
  const fields = rowErrorFields(row);
  const key = canonical(header);
  const keys = [key, ...(FIELD_ALIASES[key] ?? [])];
  if (key === 'mesregistro' || key === 'anoregistro') keys.push('period');
  const messages: string[] = [];
  keys.forEach((field) => {
    const found = fields[field];
    if (!Array.isArray(found)) return;
    found.forEach((message) => {
      if (!messages.includes(message)) messages.push(message);
    });
  });
  return messages;
}

export function isRequiredHeader(kind: ImportKind, header: string): boolean {
  const target = canonical(header);
  return REQUIRED_HEADERS[kind].some((required) => canonical(required) === target);
}

export function useImportValidation(
  kind: ImportKind,
  rows: ImportRow[],
  month: number,
  year: number,
  initial: ImportPreview,
  onError: (message: string) => void,
) {
  const [validation, setValidation] = useState<ImportValidation>({
    rows: initial.rows,
    issues: initial.issues,
    valid: initial.valid,
    groupCount: initial.groupCount,
    notices: initial.notices,
  });
  const [validating, setValidating] = useState(false);
  const [tick, setTick] = useState(0);
  const sequence = useRef(0);
  const initialSkip = useRef(true);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    if (initialSkip.current) {
      initialSkip.current = false;
      return;
    }
    const id = ++sequence.current;
    if (rows.length === 0) {
      setValidating(false);
      setValidation({ rows: [], issues: initial.issues, valid: false, groupCount: 0, notices: initial.notices });
      return;
    }
    setValidating(true);
    const timer = setTimeout(() => {
      api.validateImport({ kind, rows: cleanRows(rows), month, year })
        .then((result) => {
          if (sequence.current !== id) return;
          setValidation(result);
          setValidating(false);
        })
        .catch((error) => {
          if (sequence.current !== id) return;
          setValidating(false);
          onErrorRef.current(error instanceof Error ? error.message : String(error));
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [kind, rows, month, year, initial, tick]);

  return {
    validation,
    validating,
    revalidate: () => setTick((value) => value + 1),
  };
}
