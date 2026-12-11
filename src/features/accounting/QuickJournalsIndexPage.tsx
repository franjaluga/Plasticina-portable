import { Link } from 'react-router-dom';
import { Card, CardBody, CardHeader, EmptyState, PageHeader } from '../../components';
import { isModuleEnabled } from '../../lib/modules';
import { useApp } from '../../state/AppContext';

export function QuickJournalsIndexPage() {
  const { snapshot } = useApp();

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const ivaEnabled = isModuleEnabled(snapshot.settings, 'quick-journals');

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Asientos Rápidos"
        subtitle="Centralizaciones automáticas a partir de los movimientos registrados"
        backHref="/"
      />
      {!ivaEnabled ? (
        <EmptyState
          title="Sin asientos rápidos configurados"
          description="Activa «Centralización IVA» en Módulos para ver sus asientos rápidos."
          action={
            <Link
              to="/system/config?tab=modulos"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Abrir Configuración
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader title="IVA mensual" />
            <CardBody>
              <p className="text-xs text-slate-500">
                Genera un asiento único por mes con el IVA débito y crédito, aplica el remanente del mes
                anterior reajustado por UTM y determina el pago o nuevo remanente.
              </p>
              <Link
                to="/accounting/quick-journals/iva"
                className="mt-4 inline-block px-3 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700"
              >
                Abrir centralización IVA
              </Link>
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}
