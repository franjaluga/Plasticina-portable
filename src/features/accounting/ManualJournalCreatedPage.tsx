import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../../components';
import { useApp } from '../../state/AppContext';

export function ManualJournalCreatedPage() {
  const { snapshot, run, busy, flash } = useApp();
  const [rawId] = useState<string | null>(() => {
    try {
      const raw = sessionStorage.getItem('plasticina.lastManualJournal');
      sessionStorage.removeItem('plasticina.lastManualJournal');
      return raw;
    } catch {
      return null;
    }
  });

  if (!snapshot) return <p className="p-8 text-sm text-slate-500">Cargando…</p>;

  const id = Number(rawId);
  const journal = Number.isInteger(id) && id > 0
    ? (snapshot.journals.find((item) => item.id === id) ?? null)
    : null;

  const refresh = () => {
    flash('info', 'Actualizando datos…');
    void run('getSnapshot').catch(() => {});
  };

  return (
    <div className="mx-auto max-w-3xl px-6 py-8">
      <PageHeader
        title="Asiento contable creado"
        subtitle="Selecciona una opción para continuar"
        actions={
          <button
            type="button"
            disabled={busy}
            onClick={refresh}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            {busy ? 'Actualizando…' : 'Actualizar'}
          </button>
        }
      />

      {journal ? (
        <div className="mb-6 flex items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50 p-5">
          <div>
            <span className="block text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Asiento contable manual creado exitosamente.
            </span>
            <span className="mt-1 block text-xl font-extrabold text-slate-800">
              Asiento N° <span className="font-mono">{journal.entryNumber}</span>
            </span>
          </div>
        </div>
      ) : (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">
          No se pudo localizar el asiento recién creado. Puedes registrar uno nuevo o revisar el listado.
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <Link
          to="/accounting/manual-journals/create"
          className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 text-left transition hover:border-indigo-500 hover:shadow-lg"
        >
          <div>
            <h2 className="mb-1 text-base font-bold text-slate-800 group-hover:text-indigo-600">Crear otro asiento</h2>
            <p className="text-xs text-slate-500">Registra un nuevo comprobante directo para el periodo actual.</p>
          </div>
          <span className="mt-6 text-xs font-semibold text-indigo-600">Continuar →</span>
        </Link>
        <Link
          to={journal ? `/accounting/journals/${journal.id}/detail` : '/accounting/system-journals'}
          className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 text-left transition hover:border-emerald-500 hover:shadow-lg"
        >
          <div>
            <h2 className="mb-1 text-base font-bold text-slate-800 group-hover:text-emerald-600">Ver detalle</h2>
            <p className="text-xs text-slate-500">Revisa el comprobante generado y sus líneas contables.</p>
          </div>
          <span className="mt-6 text-xs font-semibold text-emerald-600">Continuar →</span>
        </Link>
      </div>
    </div>
  );
}
