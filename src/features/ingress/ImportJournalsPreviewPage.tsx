import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { EmptyState, PageHeader } from '../../components';
import { money } from '../../lib/format';
import { useApp } from '../../state/AppContext';
import type { JournalImportRow } from '../../types/api';
import {
  EMPTY_JOURNAL_PREVIEW,
  JOURNAL_STORAGE_KEY,
  cellErrorMessages,
  cellValue,
  cleanRows,
  isRequiredHeader,
  rowErrorMessages,
  updateCell,
  useJournalImportValidation,
} from './journalImportSupport';

interface StoredJournalImportPreview {
  ownerId?: number | null;
  imported?: boolean;
  preview: typeof EMPTY_JOURNAL_PREVIEW;
}

function readStored(): StoredJournalImportPreview | null {
  try {
    const raw = sessionStorage.getItem(JOURNAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredJournalImportPreview | null;
    if (!parsed || !parsed.preview) return null;
    if (!Array.isArray(parsed.preview.headers) || !Array.isArray(parsed.preview.rows)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function ImportJournalsPreviewPage() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const [stored] = useState(readStored);
  const [rows, setRows] = useState<JournalImportRow[]>(() => stored?.preview.rows ?? []);
  const [confirmError, setConfirmError] = useState('');
  const [createMissingAccounts, setCreateMissingAccounts] = useState(false);

  const activeOwnerId = snapshot?.settings.activeOwnerId ?? null;
  const ownerMismatch = Boolean(stored && (stored.ownerId ?? null) !== activeOwnerId);
  const initial = stored?.preview ?? EMPTY_JOURNAL_PREVIEW;
  const headers = initial.headers;
  const { validation, validating, revalidate } = useJournalImportValidation(rows, initial, createMissingAccounts, stored?.imported === true, (message) => {
    flash('error', message);
  });

  if (!snapshot) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-slate-500">Cargando…</p>
      </div>
    );
  }

  if (!stored || headers.length === 0) {
    return (
      <div className="max-w-5xl w-full mx-auto p-8">
        <PageHeader title="Revisar asientos" subtitle="No hay una previsualización activa." backHref="#/ingress/import/asientos" />
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <EmptyState
            title="Sin previsualización"
            description="Carga un archivo CSV para revisar los asientos antes de importarlos."
            action={
              <button
                type="button"
                onClick={() => navigate('/ingress/import/asientos')}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Cargar CSV de asientos
              </button>
            }
          />
        </div>
      </div>
    );
  }

  const validRows = validation.rows.filter((row) => !row.__ignored && rowErrorMessages(row).length === 0).length;
  const ignoredCount = validation.rows.filter((row) => Boolean(row.__ignored)).length;
  const issueCount = Object.values(validation.issues).reduce((sum, list) => sum + list.length, 0);
  const canConfirm = !ownerMismatch && !validating && validation.valid && rows.length > 0;
  const notices = validation.notices;

  const setRowCell = (rowIndex: number, header: string, value: string) => {
    setConfirmError('');
    setRows((current) => current.map((row, index) => (index === rowIndex ? updateCell(row, header, value) : row)));
  };

  const removeRow = (rowIndex: number) => {
    setConfirmError('');
    setRows((current) => current.filter((_, index) => index !== rowIndex));
  };

  const handleConfirm = () => {
    if (!canConfirm) return;
    setConfirmError('');
    void run('confirmJournalImport', {
      rows: cleanRows(rows),
      createMissingAccounts,
      imported: stored?.imported === true,
    })
      .then((result) => {
        sessionStorage.setItem(
          'plasticina.journalImportResult',
          JSON.stringify({
            ownerId: activeOwnerId,
            groupCount: validation.groupCount,
            lineCount: rows.length,
            totalDebit: validation.totalDebit,
            totalCredit: validation.totalCredit,
          }),
        );
        sessionStorage.removeItem(JOURNAL_STORAGE_KEY);
        flash('success', 'Asientos importados correctamente.');
        void result;
        navigate('/ingress/import/asientos/importado');
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        setConfirmError(message);
        revalidate();
      });
  };

  return (
    <div className="max-w-[1500px] w-full mx-auto p-8">
      <PageHeader
        title="Revisar asientos"
        subtitle="Corrige las celdas con error antes de confirmar. Nada se guarda hasta que confirmes."
        backHref="#/ingress/import/asientos"
        backLabel="Volver a cargar archivo"
        actions={
          <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 bg-indigo-50 px-2 py-1 rounded">
            Importación de asientos
          </span>
        }
      />

      {ownerMismatch ? (
        <div className="mb-4 p-4 bg-amber-50 border border-amber-300 rounded-xl text-sm text-amber-800">
          Esta previsualización pertenece a otro contribuyente activo. Vuelve a cargar el archivo para el contribuyente actual.
        </div>
      ) : null}

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Filas</p>
          <p className="mt-1 text-2xl font-bold font-mono text-slate-700">{rows.length}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Válidas</p>
          <p className="mt-1 text-2xl font-bold font-mono text-emerald-600">{validRows}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Asientos</p>
          <p className="mt-1 text-2xl font-bold font-mono text-slate-700">{validation.groupCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Debe / Haber</p>
          <p className="mt-1 text-sm font-bold font-mono text-slate-700">{money(validation.totalDebit)}</p>
          <p className="text-sm font-bold font-mono text-slate-700">{money(validation.totalCredit)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Estado</p>
          <p className={`mt-1 text-sm font-bold ${validation.valid ? 'text-emerald-700' : 'text-rose-700'}`}>
            {validating ? 'Validando…' : validation.valid ? 'Listo para confirmar' : `${issueCount} problema(s)`}
          </p>
        </div>
      </div>

      {validation.missingAccounts.length > 0 ? (
        <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-xl">
          <p className="text-xs font-bold text-amber-800">Se crearán las siguientes cuentas conjuntamente con la importación:</p>
          <ul className="mt-2 space-y-1 text-xs text-amber-800 list-disc pl-5">
            {validation.missingAccounts.map((account) => (
              <li key={account.code}>
                <span className="font-mono font-semibold">{account.code}</span> — {account.name} ({account.category})
                <span className="text-amber-700"> · {account.rowCount} fila{account.rowCount === 1 ? '' : 's'}</span>
              </li>
            ))}
          </ul>
          <label className="mt-3 flex items-start gap-2 text-xs text-amber-900">
            <input
              type="checkbox"
              checked={createMissingAccounts}
              onChange={(event) => {
                setConfirmError('');
                setCreateMissingAccounts(event.target.checked);
              }}
              className="mt-0.5"
            />
            <span>Crear estas cuentas al importar</span>
          </label>
          {!createMissingAccounts ? (
            <p className="mt-2 text-[11px] text-amber-700">Marca esta opción para habilitar la importación, o corrige los códigos de cuenta en la grilla.</p>
          ) : null}
        </div>
      ) : null}

      {notices.length > 0 ? (
        <div className="mb-6 p-4 bg-sky-50 border border-sky-200 rounded-xl">
          <p className="text-xs font-bold text-sky-800">Avisos de la previsualización</p>
          <ul className="mt-2 space-y-1 text-xs text-sky-800 list-disc pl-5">
            {notices.map((message, index) => <li key={index}>{message}</li>)}
          </ul>
        </div>
      ) : null}

      {Object.keys(validation.issues).length > 0 ? (
        <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-xl">
          <p className="text-xs font-bold text-amber-800">Problemas detectados</p>
          <ul className="mt-2 space-y-1 text-xs text-amber-800 list-disc pl-5">
            {Object.entries(validation.issues).flatMap(([key, messages]) =>
              messages.map((message, index) => <li key={`${key}-${index}`}>{message}</li>),
            )}
          </ul>
        </div>
      ) : (
        <div className="mb-6 p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-800">
          {validation.missingAccounts.length > 0
            ? 'Las filas son válidas. Al confirmar también se crearán las cuentas faltantes indicadas.'
            : 'Todas las filas son válidas. Puedes confirmar la importación.'}
        </div>
      )}

      {confirmError ? (
        <div className="mb-6 p-4 bg-rose-50 border border-rose-200 rounded-xl text-sm text-rose-800">{confirmError}</div>
      ) : null}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-slate-50/50">
          <div>
            <h3 className="text-sm font-bold text-slate-800">Grilla de previsualización</h3>
            <p className="text-[11px] text-slate-400 mt-0.5">Edita una celda y la validación se actualiza automáticamente.</p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/ingress/import/asientos')}
            className="text-xs font-semibold text-slate-600 hover:text-slate-800"
          >
            Cargar otro archivo
          </button>
        </div>

        <div className="overflow-auto max-h-[62vh]">
          <table className="w-full text-xs min-w-[1100px] border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10">
              <tr>
                <th className="text-left px-3 py-2 font-bold text-slate-500 w-14">#</th>
                <th className="text-left px-3 py-2 font-bold text-slate-500 w-20">Estado</th>
                {headers.map((header) => (
                  <th key={header} className="text-left px-3 py-2 font-bold text-slate-500 whitespace-nowrap">
                    {header}
                    {isRequiredHeader(header) ? <span className="text-rose-500 ml-0.5">*</span> : null}
                  </th>
                ))}
                <th className="text-right px-3 py-2 font-bold text-slate-500 w-20">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row, rowIndex) => {
                const validationRow = validation.rows[rowIndex] ?? row;
                const ignored = Boolean(validationRow.__ignored);
                const errors = ignored ? [] : rowErrorMessages(validationRow);
                const hasError = errors.length > 0;
                return (
                  <tr key={rowIndex} className={ignored ? 'align-top opacity-60' : hasError ? 'bg-rose-50/40 align-top' : 'align-top hover:bg-slate-50/60'}>
                    <td className={`px-3 py-2 font-mono text-slate-400 ${ignored ? 'line-through' : ''}`}>{rowIndex + 1}</td>
                    <td className="px-3 py-2">
                      {ignored ? (
                        <span className="inline-flex items-center rounded bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600" title="Fila con Debe y Haber en cero: no se importa.">Omitida</span>
                      ) : hasError ? (
                        <span className="inline-flex items-center rounded bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700" title={errors.join('\n')}>Error</span>
                      ) : (
                        <span className="inline-flex items-center rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">OK</span>
                      )}
                    </td>
                    {headers.map((header) => {
                      const cellErrors = ignored ? [] : cellErrorMessages(validationRow, header);
                      const invalid = cellErrors.length > 0;
                      return (
                        <td key={header} className="px-2 py-1.5 min-w-[140px]">
                          <input
                            value={cellValue(row, header)}
                            onChange={(event) => setRowCell(rowIndex, header, event.target.value)}
                            className={`w-full rounded border px-2 py-1.5 font-mono text-[11px] outline-none transition-colors ${ignored ? 'line-through text-slate-400 border-slate-200 bg-slate-50' : invalid ? 'border-rose-300 bg-rose-50 text-slate-700 focus:border-rose-400' : 'border-slate-200 bg-white text-slate-700 focus:border-blue-400'}`}
                            title={cellErrors.join('\n') || undefined}
                          />
                          {invalid ? <p className="mt-1 text-[10px] leading-snug text-rose-600">{cellErrors[0]}</p> : null}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2 text-right">
                      <button type="button" onClick={() => removeRow(rowIndex)} className="text-[11px] font-semibold text-slate-400 hover:text-rose-600">
                        Quitar
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {ignoredCount > 0 ? (
          <div className="border-t border-slate-200 px-5 py-3 bg-slate-50">
            <p className="text-[11px] text-slate-500">
              {ignoredCount} fila{ignoredCount === 1 ? '' : 's'} con Debe y Haber en cero se muestra{ignoredCount === 1 ? '' : 'n'} tachada{ignoredCount === 1 ? '' : 's'} y no se importará{ignoredCount === 1 ? '' : 'n'}.
            </p>
          </div>
        ) : null}

        {rows.some((row, index) => {
          const validationRow = validation.rows[index] ?? row;
          return !validationRow.__ignored && rowErrorMessages(validationRow).length > 0;
        }) ? (
          <div className="border-t border-slate-200 px-5 py-4 bg-rose-50/30">
            <p className="text-xs font-bold text-rose-800 mb-2">Detalle por fila</p>
            <ul className="space-y-1 text-[11px] text-rose-700 max-h-40 overflow-auto">
              {rows.map((row, index) => {
                const validationRow = validation.rows[index] ?? row;
                if (validationRow.__ignored) return null;
                const errors = rowErrorMessages(validationRow);
                if (errors.length === 0) return null;
                return <li key={index}><span className="font-mono font-bold">Fila {index + 1}:</span> {errors.join(' · ')}</li>;
              })}
            </ul>
          </div>
        ) : null}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          {validation.valid
            ? (validation.missingAccounts.length > 0
              ? 'La importación creará las cuentas faltantes y confirmará los asientos en una sola transacción.'
              : 'La importación confirmará todos los asientos en una sola transacción.')
            : (validation.missingAccounts.length > 0 && !createMissingAccounts
              ? 'Confirma la creación de las cuentas faltantes o corrige las filas con error.'
              : 'Corrige o quita las filas con error para habilitar la confirmación.')}
        </p>
        <div className="flex gap-2">
          <Link to="/ingress/import/asientos" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50">Cancelar</Link>
          <button type="button" onClick={handleConfirm} disabled={!canConfirm || busy} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
            {busy ? 'Importando…' : validating ? 'Validando…' : `Confirmar importación (${validation.groupCount} asientos)`}
          </button>
        </div>
      </div>
    </div>
  );
}
