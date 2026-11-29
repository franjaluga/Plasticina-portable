import { Link, useNavigate, useParams } from 'react-router-dom';
import { ConfirmButton, DataTable, PageHeader } from '../../components';
import type { DataTableColumn } from '../../components';
import { date, money } from '../../lib/format';
import { documentTypeName, journalDetail } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import type { JournalEntry } from '../../types/api';

export function JournalDetailPage() {
  const { snapshot, run, busy, flash } = useApp();
  const { id: idParam } = useParams();
  const navigate = useNavigate();

  if (!snapshot) return <p className="p-8 text-sm text-slate-500">Cargando…</p>;

  const id = Number(idParam);
  const detail = Number.isInteger(id) ? journalDetail(snapshot, id) : null;

  const refresh = () => {
    flash('info', 'Actualizando datos…');
    void run('getSnapshot').catch(() => {});
  };

  if (!detail) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-8">
        <PageHeader title="Comprobante de Asiento Contable" />
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800">
          Asiento no encontrado.
          <div className="mt-4">
            <Link to="/accounting/system-journals" className="font-semibold text-indigo-600 hover:underline">
              ← Volver al listado
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { journal, document, entity, entries, totalDebit, totalCredit } = detail;
  const columns: DataTableColumn<JournalEntry>[] = [
    { key: 'accountCode', label: 'Código Cuenta', className: 'font-mono font-semibold' },
    {
      key: 'accountName',
      label: 'Nombre de la Cuenta',
      render: (entry) => snapshot.accounts.find((account) => account.code === entry.accountCode)?.name ?? 'Cuenta Sin Nombre',
    },
    {
      key: 'componentName',
      label: 'Componente',
      render: (entry) => (
        <span className="rounded bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
          {entry.componentName}
        </span>
      ),
    },
    {
      key: 'debit',
      label: 'Debe',
      className: 'text-right font-mono',
      render: (entry) => (entry.debit ? money(entry.debit) : '-'),
    },
    {
      key: 'credit',
      label: 'Haber',
      className: 'text-right font-mono',
      render: (entry) => (entry.credit ? money(entry.credit) : '-'),
    },
  ];

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <PageHeader
        title="Comprobante de Asiento Contable"
        subtitle={`Asiento N°: ${journal.entryNumber} · Año: ${journal.year}`}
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
              to="/accounting/system-journals"
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
            >
              ← Volver al Listado
            </Link>
            <ConfirmButton
              disabled={busy}
              message="¿Está seguro de eliminar este asiento y su documento asociado?"
              onConfirm={() => {
                void run('deleteJournal', {
                  id: journal.id,
                  withDocument: Boolean(journal.vcDocumentId),
                }).catch(() => {});
                navigate('/accounting/system-journals');
              }}
            >
              Eliminar Asiento
            </ConfirmButton>
          </>
        }
      />

      <div className="mb-6 rounded-xl border border-gray-200 bg-white p-5 text-xs shadow-sm">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Fecha del Asiento</span>
            <span className="text-sm font-medium text-slate-800">{date(journal.date)}</span>
          </div>
          <div>
            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Tipo de Origen</span>
            <span className="font-medium text-slate-800">
              {journal.vcDocumentId
                ? `Documento V/C (ID: ${journal.vcDocumentId})`
                : journal.refDocPayed !== null
                  ? 'Asiento de Pago'
                  : 'Asiento Manual / Pago'}
            </span>
          </div>
          <div>
            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Estado</span>
            <span
              className={`inline-flex rounded-full px-2.5 py-0.5 font-semibold ${
                journal.isBalanced ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
              }`}
            >
              ● {journal.isBalanced ? 'Cuadrado' : 'Descuadrado'}
            </span>
          </div>
        </div>
        {journal.description && (
          <div className="mt-3 inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-indigo-900">
            <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-700">
              Glosa
            </span>
            <span>{journal.description}</span>
          </div>
        )}
        <div className="mt-3 grid grid-cols-1 gap-4 border-t border-gray-100 pt-3 sm:grid-cols-2">
          <div>
            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Documento Asociado</span>
            <span className="font-medium text-slate-800">
              {document
                ? `Folio ${document.folio} · ${documentTypeName(snapshot, document.documentTypeId)}`
                : 'Sin documento asociado'}
            </span>
          </div>
          <div>
            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Entidad Asociada</span>
            <span className="font-medium text-slate-800">
              {entity ? `${entity.name} (RUT: ${entity.rut})` : 'Sin entidad asociada'}
            </span>
          </div>
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={entries}
        keyOf={(entry) => entry.id}
        emptyMessage="Este asiento no tiene líneas registradas."
      />
      <div className="mt-4 flex justify-end gap-8 rounded-lg border border-gray-200 bg-slate-50 px-4 py-3 text-xs font-bold text-indigo-600">
        <span>Totales:</span>
        <span className="font-mono">Debe {money(totalDebit)}</span>
        <span className="font-mono">Haber {money(totalCredit)}</span>
      </div>
    </div>
  );
}
