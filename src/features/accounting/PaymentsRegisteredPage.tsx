import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DataTable, PageHeader, inputClass } from '../../components';
import type { DataTableColumn } from '../../components';
import { date, money } from '../../lib/format';
import { activeOwner } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import type { Journal } from '../../types/api';

export function PaymentsRegisteredPage() {
  const { snapshot, run, busy, flash } = useApp();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  if (!snapshot) return <p className="p-8 text-sm text-slate-500">Cargando…</p>;

  const owner = activeOwner(snapshot);
  const paymentJournals = snapshot.journals
    .filter((journal) => journal.refDocPayed !== null && owner !== null && journal.ownerId === owner.id)
    .sort((left, right) => right.id - left.id);

  const total = paymentJournals.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * pageSize;
  const pageRows = paymentJournals.slice(pageStart, pageStart + pageSize);
  const firstVisible = total === 0 ? 0 : pageStart + 1;
  const lastVisible = Math.min(pageStart + pageSize, total);
  const navButtonClass = (disabled: boolean) =>
    `rounded-lg border px-2.5 py-1.5 font-semibold shadow-sm ${
      disabled
        ? 'cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400'
        : 'border-gray-300 bg-white text-slate-700 hover:bg-slate-50'
    }`;

  const columns: DataTableColumn<Journal>[] = [
    {
      key: 'entryNumber',
      label: 'N° Asiento',
      render: (journal) => (
        <Link to={`/accounting/journals/${journal.id}/detail`} className="font-bold text-indigo-600 hover:underline">
          {journal.entryNumber}
        </Link>
      ),
    },
    { key: 'date', label: 'Fecha', render: (journal) => date(journal.date) },
    {
      key: 'document',
      label: 'Documento Pagado',
      render: (journal) => {
        const document = snapshot.documents.find((item) => item.id === journal.refDocPayed);
        return document ? `Folio ${document.folio}` : '-';
      },
    },
    {
      key: 'description',
      label: 'Glosa / Descripción',
      render: (journal) => journal.description || 'Asiento de pago',
    },
    { key: 'totalDebit', label: 'Debe', className: 'text-right font-mono', render: (journal) => money(journal.totalDebit) },
    { key: 'totalCredit', label: 'Haber', className: 'text-right font-mono', render: (journal) => money(journal.totalCredit) },
  ];

  const refresh = () => {
    flash('info', 'Actualizando datos…');
    void run('getSnapshot').catch(() => {});
  };

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <PageHeader
        title="Cobros y pagos registrados"
        subtitle={`Empresa: ${owner?.name ?? 'Sin empresa activa'}`}
        actions={
          <>
            <button
              type="button"
              disabled={busy}
              onClick={refresh}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
            >
              {busy ? 'Actualizando…' : 'Actualizar'}
            </button>
            <Link
              to="/accounting/payments"
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
            >
              ← Volver
            </Link>
          </>
        }
      />

      <DataTable
        columns={columns}
        rows={pageRows}
        keyOf={(journal) => journal.id}
        emptyMessage="Todavía no se han registrado pagos o cobros."
      />

      {total > 0 && (
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3 text-slate-600">
            <span aria-live="polite">
              Mostrando <strong>{firstVisible}</strong>–<strong>{lastVisible}</strong> de <strong>{total}</strong>{' '}
              {total === 1 ? 'registro' : 'registros'}
            </span>
            <label className="flex items-center gap-2 text-slate-500">
              <span>Filas</span>
              <select
                aria-label="Filas por página"
                className={`${inputClass} w-20`}
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.currentTarget.value));
                  setPage(1);
                }}
              >
                {[25, 50, 100].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage(1)}
              className={navButtonClass(safePage <= 1)}
            >
              Primera
            </button>
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage(Math.max(1, safePage - 1))}
              className={navButtonClass(safePage <= 1)}
            >
              Anterior
            </button>
            <span className="px-2 font-semibold text-slate-600">
              Página {safePage} de {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage(Math.min(totalPages, safePage + 1))}
              className={navButtonClass(safePage >= totalPages)}
            >
              Siguiente
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage(totalPages)}
              className={navButtonClass(safePage >= totalPages)}
            >
              Última
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
