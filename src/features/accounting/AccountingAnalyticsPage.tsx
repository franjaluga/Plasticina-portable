import { Link } from 'react-router-dom';
import { PageHeader, StatCard } from '../../components';
import { monthName } from '../../lib/format';
import { activeOwner, paymentsPending, systemJournals, taxBalance } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

export function AccountingAnalyticsPage() {
  const { snapshot, run, busy, flash } = useApp();

  if (!snapshot) return <p className="p-8 text-sm text-slate-500">Cargando…</p>;

  const owner = activeOwner(snapshot);
  const year = snapshot.settings.workingYear;
  const month = new Date().getMonth() + 1;
  const cards = [
    {
      label: 'Asientos del sistema',
      value: systemJournals(snapshot).length,
      to: '/accounting/system-journals',
      hint: 'Asientos generados desde documentos de compra y venta.',
    },
    {
      label: 'Asientos manuales',
      value: snapshot.journals.filter((journal) => !journal.vcDocumentId).length,
      to: '/accounting/manual-journals/create',
      hint: 'Comprobantes directos registrados sin documento.',
    },
    {
      label: 'Pagos y cobros',
      value: paymentsPending(snapshot).length,
      to: '/accounting/payments',
      hint: 'Documentos con saldo pendiente de pago o cobro.',
    },
    {
      label: 'Auditoría',
      value: snapshot.journals.length,
      to: '/accounting/audit',
      hint: 'Trazabilidad completa de asientos contables.',
    },
    {
      label: 'Libro mayor',
      value: snapshot.journalEntries.length,
      to: '/accounting/ledger',
      hint: 'Movimientos por cuenta y periodo.',
    },
    {
      label: 'Balance tributario',
      value: taxBalance(snapshot, year, month).length,
      to: '/vc-documents/balance-tributario',
      hint: 'Saldos de cuentas al cierre del periodo.',
    },
  ];

  const refresh = () => {
    flash('info', 'Actualizando datos…');
    void run('getSnapshot').catch(() => {});
  };

  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <PageHeader
        title="Contabilidad"
        subtitle={`Periodo ${monthName(month)} ${year} · Empresa: ${owner?.name ?? 'Sin empresa activa'}`}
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
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => (
          <Link
            key={card.to}
            to={card.to}
            className="block rounded-lg transition hover:-translate-y-0.5 hover:shadow-md"
          >
            <StatCard label={card.label} value={card.value} hint={card.hint} tone="indigo" />
          </Link>
        ))}
      </div>
    </div>
  );
}
