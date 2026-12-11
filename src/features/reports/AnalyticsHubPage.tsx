import { Link } from 'react-router-dom';
import { Card, CardBody, Icon, PageHeader, StatCard } from '../../components';
import type { IconName } from '../../components';
import { isModuleEnabled, moduleForPath } from '../../lib/modules';
import { activeOwner, paymentsPending, pendingDocuments } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

type HubKpiKey = 'paymentsPending' | 'journals' | 'unbalanced' | 'ajustesCierre';
type HubKpiTone = 'indigo' | 'emerald' | 'amber' | 'red';

interface HubKpi {
  text: string;
  tone: HubKpiTone;
}

interface HubLink {
  title: string;
  description: string;
  href: string;
  icon: IconName;
  badge?: string;
  meta?: string;
  kpiKey?: HubKpiKey;
}

interface HubSection {
  id: string;
  navLabel: string;
  title: string;
  description: string;
  featured?: boolean;
  links: HubLink[];
}

const sections: HubSection[] = [
  {
    id: 'cobros-pagos',
    navLabel: 'Cobros y pagos',
    title: 'Gestión de cobros y pagos',
    description: 'Operación diaria: saldos pendientes de clientes y proveedores.',
    featured: true,
    links: [
      {
        title: 'Cobros y pagos',
        description: 'Gestión de saldos pendientes y pagos a proveedores o cobros a clientes.',
        href: '/accounting/payments',
        icon: 'banknotes',
        meta: 'Clientes y proveedores',
        kpiKey: 'paymentsPending',
      },
    ],
  },
  {
    id: 'libros-control',
    navLabel: 'Libros y control',
    title: 'Libros contables y control',
    description: 'Del registro cronológico a la clasificación por cuenta, y su control.',
    links: [
      {
        title: 'Libro Diario',
        description: 'Genera el libro diario contable por rango de fechas.',
        href: '/reports/journal-book/context',
        icon: 'book-open',
        meta: 'Rango de fechas',
      },
      {
        title: 'Libro Mayor',
        description: 'Consulta detallada de movimientos, cargos y abonos por cuenta contable.',
        href: '/reports/ledger-context',
        icon: 'clipboard-document-list',
        meta: 'Por cuenta · Mes/año',
      },
      {
        title: 'Libro de Compras y Ventas',
        description: 'Consulta el libro de compras o ventas según el mes y año de registro.',
        href: '/accounting/analytics',
        icon: 'arrows-right-left',
        meta: 'Mes/año · Compras o ventas',
      },
      {
        title: 'Asientos del Sistema',
        description: 'Consulta, filtros y exportación CSV de los asientos contables del sistema.',
        href: '/accounting/system-journals',
        icon: 'queue-list',
        meta: 'Consulta · Exportación CSV',
        kpiKey: 'journals',
      },
      {
        title: 'Auditoría Ventas y Compras',
        description: 'Revisión de asientos y documentos V/C, estado de cuadre y detalle de cada asiento.',
        href: '/accounting/reports/audit',
        icon: 'magnifying-glass',
        meta: 'Control de cuadre',
        kpiKey: 'unbalanced',
      },
    ],
  },
  {
    id: 'niif',
    navLabel: 'NIIF Pyme',
    title: 'Modelos NIIF Pyme',
    description: 'Reportes financieros con presentación NIIF para PYMES.',
    links: [
      {
        title: 'Estado de situación financiera',
        description: 'Estado de situación financiera según modelo NIIF Pyme, con clasificación por equivalencias de cuentas.',
        href: '/reports/financial-position-niif/context',
        icon: 'presentation-chart-line',
        badge: 'Prototipo (en desarrollo)',
        meta: 'Periodo de cierre · Equivalencias',
      },
      {
        title: 'Estado de resultados',
        description: 'Estado de resultados por función o por naturaleza según modelo NIIF Pyme, con equivalencias de cuentas.',
        href: '/reports/income-statement/context',
        icon: 'calculator',
        badge: 'Prototipo (en desarrollo)',
        meta: 'Función o naturaleza · Equivalencias',
      },
    ],
  },
  {
    id: 'balance',
    navLabel: 'Balance 8 columnas',
    title: 'Comprobación tributaria',
    description: 'Cuadre de saldos, inventario y resultados del periodo.',
    featured: true,
    links: [
      {
        title: 'Balance de 8 columnas',
        description: 'Balance tributario de 8 columnas: sumas, saldos, inventario y resultados por mes y año.',
        href: '/reports/balance-context',
        icon: 'scale',
        meta: 'Mes/año',
      },
    ],
  },
  {
    id: 'especiales-financieros',
    navLabel: 'Especiales Financieros',
    title: 'Especiales Financieros',
    description: 'Ratios financieros comunes de liquidez, endeudamiento, actividad, rentabilidad y cobertura, con su fuente y comparativo por año.',
    featured: true,
    links: [
      {
        title: 'Ratios financieros',
        description: 'Calcula los ratios desde el estado de situación financiera y el estado de resultados por función, indicando la fuente y el periodo de cada valor.',
        href: '/reports/financial-ratios/context',
        icon: 'chart',
        meta: 'Mes/año · Comparativo por años',
      },
    ],
  },
  {
    id: 'especiales-tributarios',
    navLabel: 'Especiales Tributarios',
    title: 'Especiales Tributarios',
    description: 'Reportes tributarios accesorios, de base percibida (régimen 14 D).',
    featured: true,
    links: [
      {
        title: 'Libro de Caja 14D',
        description: 'Libro de caja con base percibida y control de documentos por mes y año.',
        href: '/reports/cash-book/context',
        icon: 'wallet',
        badge: 'Prototipo (en desarrollo)',
        meta: 'Mes/año · Base percibida',
        kpiKey: 'ajustesCierre',
      },
    ],
  },
];

const toneClasses: Record<HubKpiTone, string> = {
  indigo: 'text-indigo-700',
  emerald: 'text-emerald-600',
  amber: 'text-amber-600',
  red: 'text-red-600',
};

function HubCard({ link, featured, kpi }: { link: HubLink; featured?: boolean; kpi?: HubKpi }) {
  const tile = (
    <div className="flex h-12 w-12 flex-none items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 transition group-hover:bg-indigo-600 group-hover:text-on-accent">
      <Icon name={link.icon} className="h-6 w-6" />
    </div>
  );

  const heading = (
    <div className="flex flex-wrap items-center gap-2">
      <h3
        className={
          featured
            ? 'text-base font-bold text-slate-800 transition group-hover:text-indigo-600'
            : 'text-sm font-semibold text-slate-900 transition group-hover:text-indigo-600'
        }
      >
        {link.title}
      </h3>
      {link.badge !== undefined && (
        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700">
          {link.badge}
        </span>
      )}
    </div>
  );

  const meta = (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {link.meta !== undefined && (
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-600">
          {link.meta}
        </span>
      )}
      {kpi !== undefined && (
        <span className={`${featured ? 'text-sm font-bold' : 'text-xs font-semibold'} ${toneClasses[kpi.tone]}`}>{kpi.text}</span>
      )}
    </div>
  );

  return (
    <Link to={link.href} className="group block">
      <Card className="h-full transition hover:border-indigo-500 hover:shadow-lg">
        <CardBody>
          {featured ? (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 items-start gap-4">
                {tile}
                <div className="min-w-0">
                  {heading}
                  <p className="mt-2 text-xs leading-relaxed text-slate-500">{link.description}</p>
                  {meta}
                </div>
              </div>
              <span className="inline-flex flex-none items-center rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-on-accent transition hover:shadow-lg">
                Abrir →
              </span>
            </div>
          ) : (
            <>
              <div className="mb-4">{tile}</div>
              {heading}
              <p className="mt-2 text-xs leading-relaxed text-slate-500">{link.description}</p>
              {meta}
              <span className="mt-4 inline-block text-xs font-semibold text-indigo-600 transition group-hover:text-indigo-600">
                Abrir →
              </span>
            </>
          )}
        </CardBody>
      </Card>
    </Link>
  );
}

export function AnalyticsHubPage() {
  const { snapshot } = useApp();

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const owner = activeOwner(snapshot);
  const year = snapshot.settings.workingYear;
  const documentsEnabled = isModuleEnabled(snapshot.settings, 'documents');
  const paymentsEnabled = isModuleEnabled(snapshot.settings, 'payments');
  const visibleSections = sections
    .map((section) => ({
      ...section,
      links: section.links.filter((link) => {
        const moduleId = moduleForPath(link.href);
        return moduleId === null || isModuleEnabled(snapshot.settings, moduleId);
      }),
    }))
    .filter((section) => section.links.length > 0);
  const sinContabilizar = pendingDocuments(snapshot).filter(
    (document) => (!owner || document.ownerId === owner.id) && document.yearRegister <= year,
  ).length;
  const saldosPendientes = paymentsPending(snapshot).filter((row) => row.yearRegister <= year).length;
  const asientosStock = owner
    ? snapshot.journals.filter((journal) => journal.ownerId === owner.id && journal.year <= year)
    : [];
  const descuadrados = asientosStock.filter((journal) => !journal.isBalanced).length;
  const asientosEjercicio = asientosStock.filter((journal) => journal.year === year).length;
  const ajustesCierre = owner
    ? snapshot.closingAdjustments.filter((item) => item.ownerId === owner.id && item.year === year).length
    : 0;

  const kpiByKey: Record<HubKpiKey, HubKpi> = {
    paymentsPending:
      saldosPendientes === 0
        ? { text: 'Sin saldos pendientes', tone: 'emerald' }
        : { text: `${saldosPendientes} con saldo pendiente`, tone: 'amber' },
    journals: {
      text: `${asientosEjercicio} ${asientosEjercicio === 1 ? 'asiento registrado' : 'asientos registrados'} en el Ejercicio ${year}`,
      tone: 'indigo',
    },
    unbalanced:
      descuadrados === 0
        ? { text: 'Sin asientos descuadrados', tone: 'emerald' }
        : { text: `${descuadrados} ${descuadrados === 1 ? 'descuadrado' : 'descuadrados'}`, tone: 'red' },
    ajustesCierre: {
      text: `${ajustesCierre} ${ajustesCierre === 1 ? 'ajuste al cierre' : 'ajustes al cierre'}`,
      tone: ajustesCierre > 0 ? 'indigo' : 'emerald',
    },
  };

  const irASeccion = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Reportes y Análisis"
        subtitle={owner ? `${owner.name} · Ejercicio ${year}` : `Ejercicio ${year}`}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {documentsEnabled && (
          <StatCard
            label="Sin contabilizar"
            value={sinContabilizar}
            hint={`${sinContabilizar === 1 ? 'Pendiente' : 'Pendientes'} hasta contabilizar · Ejercicio ${year}`}
            icon={<Icon name="clock" className="h-5 w-5" />}
            tone={sinContabilizar > 0 ? 'amber' : 'emerald'}
          />
        )}
        {paymentsEnabled && (
          <StatCard
            label="Saldos pendientes"
            value={saldosPendientes}
            hint="Permanecen hasta cobrarse o pagarse"
            icon={<Icon name="banknotes" className="h-5 w-5" />}
            tone={saldosPendientes > 0 ? 'amber' : 'emerald'}
          />
        )}
        <StatCard
          label="Asientos descuadrados"
          value={descuadrados}
          hint={`${asientosEjercicio} ${asientosEjercicio === 1 ? 'asiento' : 'asientos'} en el Ejercicio ${year}`}
          icon={<Icon name="warning" className="h-5 w-5" />}
          tone={descuadrados > 0 ? 'red' : 'emerald'}
        />
      </div>

      {visibleSections.length === 0 ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
          <h2 className="text-base font-bold text-amber-900">No hay reportes habilitados</h2>
          <p className="mt-2 text-xs text-amber-800">
            Activa al menos un módulo de reportes en Configuración para verlo aquí.
          </p>
          <Link
            to="/system/config?tab=modulos"
            className="mt-4 inline-block rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
          >
            Abrir Configuración
          </Link>
        </div>
      ) : (
        <>
          <nav
            aria-label="Secciones de reportes"
            className="sticky top-0 z-20 mb-6 flex gap-2 overflow-x-auto whitespace-nowrap rounded-xl border border-slate-200 bg-white p-2 shadow-sm"
          >
            {visibleSections.map((section) => (
              <button
                key={section.id}
                type="button"
                onClick={() => irASeccion(section.id)}
                className="inline-flex flex-none items-center rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-indigo-600 hover:text-white"
              >
                {section.navLabel}
              </button>
            ))}
          </nav>

          {visibleSections.map((section, index) => (
            <section
              key={section.id}
              id={section.id}
              aria-labelledby={`${section.id}-titulo`}
              style={{ scrollMarginTop: 56 }}
              className={index === 0 ? undefined : 'mt-8'}
            >
              <div className="mb-4 border-l-4 border-indigo-500 px-3">
                <h2 id={`${section.id}-titulo`} className="text-lg font-bold text-slate-800">
                  {section.title}
                </h2>
                <p className="mt-1 text-xs text-slate-500">{section.description}</p>
              </div>

              {section.featured ? (
                <div className="grid gap-4">
                  {section.links.map((link) => (
                    <HubCard
                      key={link.href}
                      link={link}
                      featured
                      kpi={link.kpiKey !== undefined ? kpiByKey[link.kpiKey] : undefined}
                    />
                  ))}
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {section.links.map((link) => (
                    <HubCard key={link.href} link={link} kpi={link.kpiKey !== undefined ? kpiByKey[link.kpiKey] : undefined} />
                  ))}
                </div>
              )}
            </section>
          ))}
        </>
      )}
    </div>
  );
}
