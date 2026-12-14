import { useEffect, useRef, useState } from 'react';
import { api } from '../../api/client';
import type { JournalImportPreview, JournalImportRow, JournalImportValidation } from '../../types/api';

export const JOURNAL_STORAGE_KEY = 'plasticina.journalImportPreview';

export const JOURNAL_REQUIRED_HEADERS = [
  'nasiento',
  'fecha',
  'glosadescripcion',
  'codigocuenta',
  'nombrecuenta',
  'debe',
  'haber',
];

export const EMPTY_JOURNAL_PREVIEW: JournalImportPreview = {
  headers: [],
  rows: [],
  issues: {},
  valid: true,
  groupCount: 0,
  notices: [],
  totalDebit: 0,
  totalCredit: 0,
  missingAccounts: [],
};

export function canonical(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function displayValue(value: JournalImportRow[string]): string {
  if (value === undefined || value === null || Array.isArray(value) || typeof value === 'object' || typeof value === 'boolean') {
    return '';
  }
  return String(value);
}

export function cellValue(row: JournalImportRow, header: string): string {
  const direct = displayValue(row[header]);
  if (direct !== '') return direct;
  const key = canonical(header);
  const value = displayValue(row[key]);
  if (value !== '') return value;
  return '';
}

export function updateCell(row: JournalImportRow, header: string, value: string): JournalImportRow {
  const key = canonical(header);
  const next: JournalImportRow = { ...row, [header]: value };
  next[key] = value;
  return next;
}

export function cleanRows(rows: JournalImportRow[]): Array<Record<string, string | number | null>> {
  return rows.map((row) => {
    const clean: Record<string, string | number | null> = {};
    Object.entries(row).forEach(([key, value]) => {
      if (key.startsWith('__') || value === undefined) return;
      if (typeof value === 'boolean') return;
      if (value !== null && (Array.isArray(value) || typeof value === 'object')) return;
      clean[key] = value as string | number | null;
    });
    return clean;
  });
}

export function rowErrorMessages(row: JournalImportRow | undefined): string[] {
  if (!row) return [];
  const errors = row.__errors;
  return Array.isArray(errors) ? errors.map(String) : [];
}

export function rowErrorFields(row: JournalImportRow | undefined): Record<string, string[]> {
  if (!row) return {};
  const fields = row.__errorFields;
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return {};
  return fields as Record<string, string[]>;
}

export function cellErrorMessages(row: JournalImportRow | undefined, header: string): string[] {
  const fields = rowErrorFields(row);
  const key = canonical(header);
  const messages: string[] = [];
  const found = fields[key];
  if (Array.isArray(found)) {
    found.forEach((message) => {
      if (!messages.includes(message)) messages.push(message);
    });
  }
  if (key === 'codigocuenta' || key === 'nombrecuenta') {
    const account = fields.account;
    if (Array.isArray(account)) {
      account.forEach((message) => {
        if (!messages.includes(message)) messages.push(message);
      });
    }
  }
  return messages;
}

export function isRequiredHeader(header: string): boolean {
  const target = canonical(header);
  return JOURNAL_REQUIRED_HEADERS.some((required) => canonical(required) === target);
}

export function useJournalImportValidation(
  rows: JournalImportRow[],
  initial: JournalImportPreview,
  createMissingAccounts: boolean,
  imported: boolean,
  onError: (message: string) => void,
) {
  const [validation, setValidation] = useState<JournalImportValidation>({
    rows: initial.rows,
    issues: initial.issues,
    valid: initial.valid,
    groupCount: initial.groupCount,
    notices: initial.notices,
    totalDebit: initial.totalDebit,
    totalCredit: initial.totalCredit,
    missingAccounts: initial.missingAccounts ?? [],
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
      setValidation({
        rows: [],
        issues: initial.issues,
        valid: false,
        groupCount: 0,
        notices: initial.notices,
        totalDebit: 0,
        totalCredit: 0,
        missingAccounts: [],
      });
      return;
    }
    setValidating(true);
    const timer = setTimeout(() => {
      api.validateJournalImport({ rows: cleanRows(rows), createMissingAccounts, imported })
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
  }, [rows, initial, tick, createMissingAccounts, imported]);

  return {
    validation,
    validating,
    revalidate: () => setTick((value) => value + 1),
  };
}

export function downloadBlob(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
