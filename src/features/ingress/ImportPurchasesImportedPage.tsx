import { Link } from 'react-router-dom';
import { Card, CardBody, PageHeader } from '../../components';
import { pendingDocuments } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

export function ImportPurchasesImportedPage() {
  const { snapshot, run, busy, flash } = useApp();

  if (!snapshot) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-slate-500">Cargando…</p>
      </div>
    );
  }

  const pendingCount = pendingDocuments(snapshot).length;

  const refresh = () => {
    void run('getSnapshot')
      .then(() => flash('success', 'Datos actualizados correctamente.'))
      .catch(() => {});
  };

  return (
    <div className="max-w-3xl w-full mx-auto p-8">
      <PageHeader
        title="Importación de compras completada"
        subtitle="Selecciona una opción para continuar"
        backHref="#/ingress/import"
        backLabel="Volver al importador"
        actions={
          <button
            type="button"
            disabled={busy}
            onClick={refresh}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-slate-50"
          >
            Actualizar datos
          </button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Link to="/ingress/import" className="group block rounded-2xl hover:border-indigo-500 hover:shadow-lg transition">
          <Card className="h-full group-hover:border-indigo-500">
            <CardBody className="flex h-full flex-col justify-between">
              <div>
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 text-xl font-bold group-hover:bg-indigo-600 group-hover:text-white transition">
                  +
                </span>
                <h2 className="mt-4 text-base font-bold text-slate-800 group-hover:text-indigo-600">
                  Ingresar más compras
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Carga otro CSV y elige el libro de compras que deseas procesar.
                </p>
              </div>
              <span className="mt-6 inline-block text-xs font-semibold text-indigo-600">
                Continuar →
              </span>
            </CardBody>
          </Card>
        </Link>

        <Link
          to="/vc-documents/pendientes"
          className="group block rounded-2xl hover:border-emerald-500 hover:shadow-lg transition"
        >
          <Card className="h-full group-hover:border-emerald-500">
            <CardBody className="flex h-full flex-col justify-between">
              <div>
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 text-xl font-bold group-hover:bg-emerald-600 group-hover:text-white transition">
                  ✓
                </span>
                <h2 className="mt-4 text-base font-bold text-slate-800 group-hover:text-emerald-600">
                  Documentos pendientes
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Revisa los documentos recién importados y genera los asientos contables. Hay{' '}
                  {pendingCount} pendiente(s).
                </p>
              </div>
              <span className="mt-6 inline-block text-xs font-semibold text-emerald-600">
                Contabilizar →
              </span>
            </CardBody>
          </Card>
        </Link>
      </div>
    </div>
  );
}
