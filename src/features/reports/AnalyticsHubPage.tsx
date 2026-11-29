import { Link } from 'react-router-dom';
import { Card, CardBody, PageHeader } from '../../components';
import { useApp } from '../../state/AppContext';

const links = [
  {
    title: 'Balance tributario',
    description: 'Prepara el balance tributario de un periodo específico.',
    href: '/reports/balance-context',
  },
  {
    title: 'Libro contable',
    description: 'Consulta el libro contable por periodo y cuenta.',
    href: '/reports/ledger-context',
  },
  {
    title: 'Balance de 8 columnas',
    description: 'Revisa el balance tributario acumulado.',
    href: '/vc-documents/balance-tributario',
  },
  {
    title: 'Asientos del sistema',
    description: 'Inspecciona los asientos generados automáticamente.',
    href: '/accounting/system-journals',
  },
  {
    title: 'Auditoría',
    description: 'Consulta el registro de movimientos y cambios.',
    href: '/accounting/reports/audit',
  },
  {
    title: 'Pagos y cobros',
    description: 'Revisa los saldos pendientes de documentos.',
    href: '/accounting/payments',
  },
  {
    title: 'Analítica contable',
    description: 'Analiza el resultado por cuentas y categorías.',
    href: '/accounting/analytics',
  },
];

export function AnalyticsHubPage() {
  const { snapshot, run, busy, flash } = useApp();

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const handleRefresh = () => {
    void run('getSnapshot')
      .then(() => flash('success', 'Datos actualizados correctamente.'))
      .catch(() => {});
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Centro de análisis"
        subtitle={`Ejercicio ${snapshot.settings.workingYear}`}
        actions={
          <button
            type="button"
            disabled={busy}
            onClick={handleRefresh}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-slate-50 disabled:opacity-60"
          >
            Actualizar datos
          </button>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {links.map((link) => (
          <Link key={link.href} to={link.href} className="block">
            <Card className="h-full transition hover:-translate-y-0.5 hover:shadow-md">
              <CardBody>
                <h2 className="text-sm font-semibold text-slate-900">{link.title}</h2>
                <p className="mt-2 text-xs text-slate-500">{link.description}</p>
                <span className="mt-4 inline-block text-xs font-semibold text-indigo-600">
                  Abrir →
                </span>
              </CardBody>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
