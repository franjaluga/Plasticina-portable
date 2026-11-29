import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { EmptyState, PageHeader } from '../../components';
import { useApp } from '../../state/AppContext';
import type { ImportPreview } from '../../types/api';

type ImportRow = Record<string, string | number | null | string[]>;
type ImportKind = 'sales-invoice' | 'sales-boleta';

interface StoredImportPreview {
  kind: 'purchases' | ImportKind;
  month: number;
  year: number;
  preview: ImportPreview;
}

const STORAGE_KEY = 'plasticina.importPreview';
const START_ROUTE = '/ingress/import/ventas';
const IMPORTED_ROUTE = '/ingress/import/ventas/importado';

const FIELD_ALIASES: Record<string, string[]> = {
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

function canonical(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function cellValue(row: ImportRow, header: string): string {
  const direct = row[header];
  if (direct !== undefined && direct !== null && !Array.isArray(direct)) return String(direct);
  const key = canonical(header);
  for (const candidate of [key, ...(FIELD_ALIASES[key] ?? [])]) {
    const value = row[candidate];
    if (value !== undefined && value !== null && !Array.isArray(value)) return String(value);
  }
  return '';
}

function updateCell(row: ImportRow, header: string, value: string): ImportRow {
  const key = canonical(header);
  const next: ImportRow = { ...row, [header]: value };
  for (const target of [key, ...(FIELD_ALIASES[key] ?? [])]) next[target] = value;
  return next;
}

function cleanRows(rows: ImportRow[]): Array<Record<string, string | number | null>> {
  return rows.map((row) => {
    const clean: Record<string, string | number | null> = {};
    Object.entries(row).forEach(([key, value]) => {
      if (key.startsWith('__') || Array.isArray(value)) return;
      clean[key] = value;
    });
    return clean;
  });
}

function readStored(): StoredImportPreview | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredImportPreview | null;
    if (!parsed || !parsed.preview) return null;
    if (parsed.kind !== 'sales-invoice' && parsed.kind !== 'sales-boleta') return null;
    if (!Array.isArray(parsed.preview.headers) || !Array.isArray(parsed.preview.rows)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function ImportSalesPreviewPage() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const [stored] = useState(readStored);
  const [rows, setRows] = useState<ImportRow[]>(() => stored?.preview.rows ?? []);

  if (!snapshot) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-slate-500">Cargando…</p>
      </div>
    );
  }

  if (!stored) {
    return (
      <div className="max-w-2xl w-full mx-auto p-8">
        <EmptyState
          title="No hay una revisión pendiente"
          description="Carga un CSV de ventas para verlo en la grilla editable."
          action={
            <Link
              to={START_ROUTE}
              className="text-xs font-semibold bg-emerald-600 text-white px-5 py-2.5 rounded-lg hover:bg-emerald-700"
            >
              Ir a importar ventas
            </Link>
          }
        />
      </div>
    );
  }

  const { preview } = stored;
  const month = Number(stored.month) || new Date().getMonth() + 1;
  const year = Number(stored.year) || snapshot.settings.workingYear;
  const headers = preview.headers;
  const issueMessages = Object.values(preview.issues ?? {})
    .flat()
    .map(String);
  const formatLabel = stored.kind === 'sales-boleta' ? 'Ventas boletas' : 'Ventas facturas';
  const saleFormat = stored.kind === 'sales-boleta' ? 'boleta' : 'factura';
  const backHref = `#${START_ROUTE}?month_register=${month}&year_register=${year}&sale_format=${saleFormat}`;

  const changeCell = (index: number, header: string, value: string) => {
    setRows((current) =>
      current.map((row, position) => (position === index ? updateCell(row, header, value) : row)),
    );
  };

  const addRow = () => {
    setRows((current) => [...current, Object.fromEntries(headers.map((header) => [header, '']))]);
  };

  const removeRow = (index: number) => {
    setRows((current) => current.filter((_row, position) => position !== index));
  };

  const cancel = () => {
    sessionStorage.removeItem(STORAGE_KEY);
    flash('info', 'Revisión de ventas cancelada.');
    navigate(`${START_ROUTE}?month_register=${month}&year_register=${year}&sale_format=${saleFormat}`);
  };

  const confirm = () => {
    void run('confirmImport', { kind: stored.kind, rows: cleanRows(rows), month, year })
      .then(() => {
        sessionStorage.removeItem(STORAGE_KEY);
        flash('success', 'Ventas importadas correctamente.');
        navigate(IMPORTED_ROUTE);
      })
      .catch(() => {});
  };

  return (
    <div className="max-w-[95%] mx-auto p-8">
      <PageHeader
        title="Revisar ventas importadas"
        subtitle={`${formatLabel} · ${headers.length} columnas · ${rows.length} fila${rows.length === 1 ? '' : 's'} · edita cualquier celda antes de procesar.`}
        backHref={backHref}
        backLabel="Cargar otro CSV"
        actions={
          <Link
            to="/ingress/import"
            className="text-xs font-semibold bg-white text-slate-600 border border-slate-200 px-4 py-2 rounded-lg hover:bg-slate-50"
          >
            Volver al importador
          </Link>
        }
      />

      <div className="mb-4 inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5">
        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
          Libro de ventas seleccionado
        </span>
        <span className="font-mono text-xs font-bold text-emerald-800">
          {String(month).padStart(2, '0')}/{year}
        </span>
        <span className="text-[10px] font-semibold text-emerald-700">{formatLabel}</span>
      </div>

      {issueMessages.length > 0 && (
        <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-lg">
          <p className="text-xs font-bold text-rose-700">Observaciones del archivo</p>
          <ul className="mt-1 list-inside list-disc space-y-1 text-xs text-rose-700">
            {issueMessages.map((message, index) => (
              <li key={index}>{message}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mb-3 text-xs font-semibold text-slate-700">
        Estado:{' '}
        <span className={preview.valid ? 'text-emerald-700' : 'text-rose-600'}>
          {preview.valid
            ? 'Sin errores: puedes procesar el archivo.'
            : 'Revisa las observaciones antes de procesar el archivo.'}
        </span>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={addRow}
            className="text-xs font-semibold bg-white text-emerald-700 border border-emerald-300 px-3 py-2 rounded-lg hover:bg-emerald-50"
          >
            + Agregar fila
          </button>
          <button
            type="button"
            onClick={cancel}
            className="text-xs font-semibold bg-white text-rose-600 border border-rose-200 px-3 py-2 rounded-lg hover:bg-rose-50"
          >
            Cancelar revisión
          </button>
        </div>
        <button
          type="button"
          onClick={confirm}
          disabled={busy || rows.length === 0}
          className="text-xs font-semibold bg-emerald-600 text-white px-5 py-2 rounded-lg hover:bg-emerald-700"
        >
          Procesar {rows.length} documento{rows.length === 1 ? '' : 's'}
        </button>
      </div>

      <div className="sheet-wrap">
        <table className="sheet-table">
          <thead>
            <tr>
              <th className="sheet-th sheet-corner">N°</th>
              {headers.map((header, column) => (
                <th key={`${header}-${column}`} className="sheet-th">
                  <span className="font-semibold">{header}</span>
                  <span className="sheet-th-index">{column}</span>
                </th>
              ))}
              <th className="sheet-th">Observaciones</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => {
              const rowErrors = Array.isArray(row.__errors) ? row.__errors : [];
              return (
                <tr
                  key={rowIndex}
                  className={`sheet-row${rowErrors.length > 0 ? ' row-invalid' : ''}`}
                >
                  <td className="sheet-row-head">
                    <div className="flex items-center justify-between gap-1">
                      <span className="sheet-row-number font-mono text-[11px] font-bold text-slate-500">
                        {rowIndex + 1}
                      </span>
                      <button
                        type="button"
                        className="sheet-remove"
                        title="Eliminar fila"
                        aria-label={`Eliminar fila ${rowIndex + 1}`}
                        onClick={() => removeRow(rowIndex)}
                      >
                        ×
                      </button>
                    </div>
                    <span
                      className={`sheet-badge ${rowErrors.length > 0 ? 'invalid' : 'valid'}`}
                      title={rowErrors.join('\n') || 'Fila lista para importar'}
                    >
                      {rowErrors.length > 0
                        ? `${rowErrors.length} error${rowErrors.length === 1 ? '' : 'es'}`
                        : 'Lista'}
                    </span>
                  </td>
                  {headers.map((header, column) => (
                    <td key={`${header}-${column}`}>
                      <input
                        type="text"
                        name={header}
                        data-cell={header}
                        data-row={rowIndex}
                        className="sheet-input"
                        value={cellValue(row, header)}
                        onChange={(event) => changeCell(rowIndex, header, event.currentTarget.value)}
                      />
                    </td>
                  ))}
                  <td className="px-2 py-2 text-xs text-rose-600">
                    {rowErrors.join(' · ')}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-[11px] text-slate-400">
        Usa Tab para avanzar entre celdas. El libro de ventas se mantiene fijo.
      </p>
    </div>
  );
}
