import { Link } from 'react-router-dom';
import { Card, CardBody, PageHeader } from '../../components';
import { useApp } from '../../state/AppContext';

const links = [
  {
    title: 'Libro Diario',
    description: 'Genera el libro diario contable por rango de fechas.',
    href: '/reports/journal-book/context',
  },
  {
    title: 'Balance',
    description: 'Genera el balance tributario de 8 columnas por mes y año.',
    href: '/reports/balance-context',
  },
  {
    title: 'Libro Mayor',
    description: 'Consulta detallada de movimientos, cargos y abonos por cuenta contable.',
    href: '/reports/ledger-context',
  },
  {
    title: 'Libro de Compras y Ventas',
    description: 'Consulta el libro de compras o ventas según el mes y año de registro.',
    href: '/accounting/analytics',
  },
  {
    title: 'Asientos del Sistema',
    description: 'Consulta, filtros y exportación CSV de los asientos contables del sistema.',
    href: '/accounting/system-journals',
  },
  {
    title: 'Auditoría V/C',
    description: 'Auditoría de registros y gestión de eliminación de documentos o asientos.',
    href: '/accounting/reports/audit',
  },
  {
    title: 'Cobros y Pagos',
    description: 'Gestión de saldos pendientes y pagos a proveedores o cobros a clientes.',
    href: '/accounting/payments',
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
        title="Reportes y Análisis"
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
