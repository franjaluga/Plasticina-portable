import { Link } from 'react-router-dom';
import { DataTable, PageHeader } from '../../components';
import type { DataTableColumn } from '../../components';
import { date, money } from '../../lib/format';
import { activeOwner } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import type { Journal } from '../../types/api';

export function AuditIndexPage() {
  const { snapshot, run, busy, flash } = useApp();

  if (!snapshot) return <p className="p-8 text-sm text-slate-500">Cargando…</p>;

  const owner = activeOwner(snapshot);
  const workingYear = Number(snapshot.settings.workingYear);
  const rows = snapshot.journals
    .filter((journal) => owner !== null && journal.ownerId === owner.id && journal.year === workingYear)
    .sort((left, right) => left.id - right.id);
  const columns: DataTableColumn<Journal>[] = [
    {
      key: 'entryNumber',
      label: 'N° Asiento',
      render: (row) => (
        <Link
          to={`/accounting/journals/${row.id}/detail`}
          className="font-bold text-indigo-600 hover:underline"
        >
          #{row.entryNumber}
        </Link>
      ),
    },
    { key: 'year', label: 'Año', render: (row) => row.year },
    { key: 'date', label: 'Fecha', render: (row) => date(row.date) },
    {
      key: 'description',
      label: 'Glosa / Descripción',
      render: (row) => <span title={row.description ?? ''}>{row.description || 'Sin glosa'}</span>,
    },
    { key: 'totalDebit', label: 'Debe', className: 'text-right font-mono', render: (row) => money(row.totalDebit) },
    { key: 'totalCredit', label: 'Haber', className: 'text-right font-mono', render: (row) => money(row.totalCredit) },
    {
      key: 'isBalanced',
      label: 'Estado',
      render: (row) => (
        <span
          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
            row.isBalanced ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
          }`}
        >
          {row.isBalanced ? '● Cuadrado' : '● Descuadrado'}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Acciones',
      render: (row) => (
        <Link
          to={`/accounting/journals/${row.id}/detail`}
          className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200"
        >
          Ver detalle
        </Link>
      ),
    },
  ];

  const refresh = () => {
    flash('info', 'Actualizando datos…');
    void run('getSnapshot').catch(() => {});
  };

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <PageHeader
        title="Auditoría de Documentos y Asientos"
        subtitle={`${rows.length} asientos registrados en el ejercicio ${snapshot.settings.workingYear}`}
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
              to="/reports/analytics"
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
            >
              ← Volver
            </Link>
          </>
        }
      />
      <DataTable
        columns={columns}
        rows={rows}
        keyOf={(row) => row.id}
        emptyMessage="No hay asientos contables registrados para este periodo."
      />
    </div>
  );
}
