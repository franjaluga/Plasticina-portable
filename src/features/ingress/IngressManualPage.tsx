import { Link } from 'react-router-dom';
import { Card, CardBody, PageHeader } from '../../components';
import { APP_VERSION } from '../../config/app';
import { useApp } from '../../state/AppContext';

export function IngressManualPage() {
  const { snapshot } = useApp();

  if (!snapshot) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-slate-500">Cargando…</p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl w-full mx-auto p-8">
      <PageHeader
        title="Ingreso Manual"
        subtitle="Selecciona una opción de registro"
        backHref="#/"
        backLabel="Volver al inicio"
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Link
          to="/vc-documents/create"
          className="group block rounded-2xl hover:border-indigo-500 hover:shadow-lg transition"
        >
          <Card className="h-full group-hover:border-indigo-500">
            <CardBody className="flex h-full flex-col justify-between">
              <div>
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 text-xl font-bold group-hover:bg-indigo-600 group-hover:text-white transition">
                  +
                </span>
                <h2 className="mt-4 text-base font-bold text-slate-800 group-hover:text-indigo-600">
                  Registro V/C
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Ingresa facturas de compra o venta una a una, con revisión de montos e impuestos.
                </p>
              </div>
              <span className="mt-6 inline-block text-xs font-semibold text-indigo-600">
                Ingresar documento →
              </span>
            </CardBody>
          </Card>
        </Link>

        <Link
          to="/accounting/manual-journals/create"
          className="group block rounded-2xl hover:border-amber-500 hover:shadow-lg transition"
        >
          <Card className="h-full group-hover:border-amber-500">
            <CardBody className="flex h-full flex-col justify-between">
              <div>
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-600 text-xl font-bold group-hover:bg-amber-600 group-hover:text-white transition">
                  +
                </span>
                <h2 className="mt-4 text-base font-bold text-slate-800 group-hover:text-amber-600">
                  Asiento Manual
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Crea asientos de partida doble independientes de documentos comerciales.
                </p>
              </div>
              <span className="mt-6 inline-block text-xs font-semibold text-amber-600">
                Crear asiento →
              </span>
            </CardBody>
          </Card>
        </Link>
      </div>

      <div className="mt-8 pt-4 border-t border-slate-200 text-xs text-slate-400">
        Sistema Contable v{APP_VERSION}
      </div>
    </div>
  );
}
