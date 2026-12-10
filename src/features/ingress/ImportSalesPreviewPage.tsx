import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { EmptyState, PageHeader } from '../../components';
import { useApp } from '../../state/AppContext';
import type { ImportKind, ImportPreview, ImportRow } from '../../types/api';
import {
  EMPTY_PREVIEW,
  cellErrorMessages,
  cellValue,
  cleanRows,
  isRequiredHeader,
  rowErrorMessages,
  updateCell,
  useImportValidation,
} from './importPreviewSupport';

interface StoredImportPreview {
  kind: 'purchases' | ImportKind;
  month: number;
  year: number;
  ownerId?: number | null;
  preview: ImportPreview;
}

const STORAGE_KEY = 'plasticina.importPreview';
const START_ROUTE = '/ingress/import/ventas';
const IMPORTED_ROUTE = '/ingress/import/ventas/importado';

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
  const [confirmError, setConfirmError] = useState('');
  const fallbackMonth = new Date().getMonth() + 1;
  const fallbackYear = snapshot?.settings.workingYear ?? new Date().getFullYear();
  const month = stored ? Number(stored.month) || fallbackMonth : fallbackMonth;
  const year = stored ? Number(stored.year) || fallbackYear : fallbackYear;
  const { validation, validating, revalidate } = useImportValidation(
    stored?.kind ?? 'sales-invoice',
    rows,
    month,
    year,
    stored?.preview ?? EMPTY_PREVIEW,
    (message) => flash('error', message),
  );

  if (!snapshot) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-slate-500">Cargando…</p>
      </div>
    );
  }

  if (stored && stored.ownerId !== undefined && stored.ownerId !== null && snapshot.settings.activeOwnerId !== null && stored.ownerId !== snapshot.settings.activeOwnerId) {
    return (
      <div className="max-w-2xl w-full mx-auto p-8">
        <EmptyState
          title="La revisión pertenece a otra empresa"
          description="Esta revisión se generó para una empresa distinta a la activa. Vuelve a cargar el CSV con la empresa correcta."
          action={
            <Link to={START_ROUTE} className="text-xs font-semibold bg-emerald-600 text-white px-5 py-2.5 rounded-lg hover:bg-emerald-700">
              Ir a importar ventas
            </Link>
          }
        />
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
  const headers = preview.headers;
  const issueMessages = Object.values(validation.issues ?? {})
    .flat()
    .map(String);
  const formatLabel = stored.kind === 'sales-boleta' ? 'Ventas boletas' : 'Ventas facturas';
  const saleFormat = stored.kind === 'sales-boleta' ? 'boleta' : 'factura';
  const backHref = `#${START_ROUTE}?month_register=${month}&year_register=${year}&sale_format=${saleFormat}`;
  const invalidRows = rows.reduce(
    (count, _row, index) => count + (rowErrorMessages(validation.rows[index]).length > 0 ? 1 : 0),
    0,
  );
  const validRows = Math.max(rows.length - invalidRows, 0);
  const documentCount = validation.groupCount ?? rows.length;
  const continuationRows = validation.rows.reduce(
    (count, row) => count + (row?.__continuation ? 1 : 0),
    0,
  );
  const notices = validation.notices ?? [];
  const canProcess = validation.valid && rows.length > 0;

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
    if (validating || !validation.valid || rows.length === 0) {
      setConfirmError('Corrige los errores marcados en la grilla antes de importar.');
      return;
    }
    setConfirmError('');
    void run('confirmImport', { kind: stored.kind, rows: cleanRows(rows), month, year })
      .then(() => {
        sessionStorage.removeItem(STORAGE_KEY);
        flash('success', 'Ventas importadas correctamente.');
        navigate(IMPORTED_ROUTE);
      })
      .catch((error) => {
        setConfirmError(error instanceof Error ? error.message : String(error));
        revalidate();
      });
  };

  return (
    <div className="max-w-[95%] mx-auto p-8">
      <PageHeader
        title="Revisar ventas importadas"
        subtitle={`${formatLabel} · ${headers.length} columnas · ${documentCount} documento${documentCount === 1 ? '' : 's'} · ${rows.length} fila${rows.length === 1 ? '' : 's'}${continuationRows > 0 ? ` (${continuationRows} de impuesto adicional)` : ''} · edita cualquier celda antes de procesar.`}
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

      {confirmError && (
        <div role="alert" className="mb-4 p-3 bg-rose-50 border border-rose-300 rounded-lg">
          <p className="text-xs font-bold text-rose-700">No se pudo importar</p>
          <p className="mt-1 text-xs text-rose-700">{confirmError}</p>
        </div>
      )}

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

      {notices.length > 0 && (
        <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg">
          <p className="text-xs font-bold text-amber-800">Ajustes por impuestos agrupados</p>
          <ul className="mt-1 list-inside list-disc space-y-1 text-xs text-amber-800">
            {notices.map((message, index) => (
              <li key={index}>{message}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mb-3 text-xs font-semibold text-slate-700">
        Estado:{' '}
        <span className={canProcess && !validating ? 'text-emerald-700' : 'text-rose-600'}>
          {validating
            ? 'Validando la grilla…'
            : rows.length === 0
              ? 'Agrega al menos una fila para procesar el archivo.'
              : validation.valid
                ? 'Sin errores: puedes procesar el archivo.'
                : 'Revisa las celdas marcadas antes de procesar el archivo.'}
        </span>
        <span className="ml-2 font-normal text-slate-500">
          {documentCount} documento{documentCount === 1 ? '' : 's'} ·{' '}
          {validRows} fila{validRows === 1 ? '' : 's'} lista{validRows === 1 ? '' : 's'} ·{' '}
          {invalidRows} con error{invalidRows === 1 ? '' : 'es'}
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
          disabled={busy || validating || rows.length === 0 || !validation.valid}
          title={!validation.valid ? 'Corrige los errores marcados en la grilla antes de importar.' : undefined}
          className="text-xs font-semibold bg-emerald-600 text-white px-5 py-2 rounded-lg hover:bg-emerald-700"
        >
          Procesar {documentCount} documento{documentCount === 1 ? '' : 's'}
        </button>
      </div>

      <div className="sheet-wrap">
        <table className="sheet-table">
          <thead>
            <tr>
              <th className="sheet-th sheet-corner">N°</th>
              {headers.map((header, column) => (
                <th key={`${header}-${column}`} className="sheet-th">
                  <span className="font-semibold">
                    {header}
                    {isRequiredHeader(stored.kind, header) && <span className="text-rose-500"> *</span>}
                  </span>
                  <span className="sheet-th-index">{column}</span>
                </th>
              ))}
              <th className="sheet-th">Observaciones</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => {
              const validationRow = validation.rows[rowIndex];
              const rowErrors = rowErrorMessages(validationRow);
              const continuation = Boolean(validationRow?.__continuation);
              const suggestedAccount = String(validationRow?.__suggestedAccount ?? '');
              const taxCode = String(validationRow?.__taxCode ?? '');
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
                        : continuation
                          ? 'Impuesto adicional'
                          : 'Lista'}
                    </span>
                  </td>
                  {headers.map((header, column) => {
                    const cellErrors = cellErrorMessages(validationRow, header);
                    return (
                      <td key={`${header}-${column}`}>
                        <input
                          type="text"
                          name={header}
                          data-cell={header}
                          data-row={rowIndex}
                          className={`sheet-input${cellErrors.length > 0 ? ' is-invalid' : ''}`}
                          aria-invalid={cellErrors.length > 0}
                          title={cellErrors.join('\n') || undefined}
                          value={cellValue(row, header)}
                          onChange={(event) => changeCell(rowIndex, header, event.currentTarget.value)}
                        />
                      </td>
                    );
                  })}
                  <td className="px-2 py-2 text-xs text-rose-600">
                    {rowErrors.length > 0 && <div>{rowErrors.join(' · ')}</div>}
                    {continuation && <div className="text-slate-500">Se agrupará en el documento principal.</div>}
                    {taxCode && (
                      <div className="text-slate-500">
                        {suggestedAccount
                          ? `Cuenta sugerida: ${suggestedAccount}`
                          : 'Sin patrón de impuestos configurado.'}
                      </div>
                    )}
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
