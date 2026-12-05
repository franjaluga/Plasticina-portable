import { Link } from 'react-router-dom';
import { Card, CardBody, PageHeader } from '../../components';
import { useApp } from '../../state/AppContext';

interface HubLink {
  title: string;
  description: string;
  href: string;
  badge?: string;
}

const links: HubLink[] = [
  {
    title: 'Libro Diario',
    description: 'Genera el libro diario contable por rango de fechas.',
    href: '/reports/journal-book/context',
  },
  {
    title: 'Libro de Caja 14D',
    description: 'Libro de caja con base percibida y control de documentos por mes y año.',
    href: '/reports/cash-book/context',
    badge: 'Prototipo (en desarrollo)',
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

const niifLinks: HubLink[] = [
  {
    title: 'Estado de situación financiera',
    description: 'Estado de situación financiera según modelo NIIF Pyme, con clasificación por equivalencias de cuentas.',
    href: '/reports/financial-position-niif/context',
    badge: 'Prototipo (en desarrollo)',
  },
  {
    title: 'Estado de resultados',
    description: 'Estado de resultados por función o por naturaleza según modelo NIIF Pyme, con equivalencias de cuentas.',
    href: '/reports/income-statement/context',
    badge: 'Prototipo (en desarrollo)',
  },
];

export function AnalyticsHubPage() {
  const { snapshot } = useApp();

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Reportes y Análisis"
        subtitle={`Ejercicio ${snapshot.settings.workingYear}`}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {links.map((link) => (
          <Link key={link.href} to={link.href} className="block">
            <Card className="h-full transition hover:-translate-y-0.5 hover:shadow-md">
              <CardBody>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold text-slate-900">{link.title}</h2>
                  {link.badge !== undefined && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700">
                      {link.badge}
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs text-slate-500">{link.description}</p>
                <span className="mt-4 inline-block text-xs font-semibold text-indigo-600">
                  Abrir →
                </span>
              </CardBody>
            </Card>
          </Link>
        ))}
      </div>

      <section className="mt-10">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-slate-900">Modelos NIIF Pyme</h2>
          <p className="mt-1 text-xs text-slate-500">Reportes financieros con presentación NIIF para PYMES.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {niifLinks.map((link) => (
            <Link key={link.href} to={link.href} className="block">
              <Card className="h-full transition hover:-translate-y-0.5 hover:shadow-md">
                <CardBody>
                  <h3 className="text-sm font-semibold text-slate-900">{link.title}</h3>
                  <p className="mt-2 text-xs text-slate-500">{link.description}</p>
                  <span className="mt-4 inline-block text-xs font-semibold text-indigo-600">
                    Abrir →
                  </span>
                </CardBody>
              </Card>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
