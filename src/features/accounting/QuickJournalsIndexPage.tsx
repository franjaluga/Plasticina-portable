import { Link } from 'react-router-dom';
import { Card, CardBody, CardHeader, PageHeader } from '../../components';

export function QuickJournalsIndexPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Asientos Rápidos"
        subtitle="Centralizaciones automáticas a partir de los movimientos registrados"
        backHref="/"
      />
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
        <Card>
          <CardHeader title="UTM por mes" />
          <CardBody>
            <p className="text-xs text-slate-500">
              El reajuste del remanente utiliza las UTM de los meses de declaración. Mantén los valores
              actualizados antes de generar o regenerar asientos.
            </p>
            <Link
              to="/system/config"
              className="mt-4 inline-block px-3 py-2 text-xs font-semibold text-indigo-600 border border-indigo-200 rounded-lg hover:bg-indigo-50"
            >
              Configurar UTM
            </Link>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
