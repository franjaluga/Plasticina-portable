import { Link, useSearchParams } from 'react-router-dom';
import {
  Card,
  CardBody,
  CardHeader,
  DataTable,
  Field,
  PageHeader,
  Select,
} from '../../components';
import type { DataTableColumn } from '../../components';
import { currentYear, monthOptions, number, today, yearOptions } from '../../lib/format';
import { activeOwner, taxBalance } from '../../lib/selectors';
import type { TaxBalanceRow } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

function downloadCsv(text: string, filename: string) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function TaxBalancePage() {
  const { snapshot, run, busy, flash } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const owner = activeOwner(snapshot);
  const rawYear = Number(searchParams.get('year'));
  const rawMonth = Number(searchParams.get('month'));
  const year = Number.isInteger(rawYear) && rawYear >= 2000
    ? rawYear
    : snapshot.settings.workingYear || currentYear();
  const month = Number.isInteger(rawMonth) && rawMonth >= 1 && rawMonth <= 12
    ? rawMonth
    : Number(today().slice(5, 7));
  const rows = taxBalance(snapshot, year, month);
  const totals = rows.reduce(
    (sum, row) => ({
      debit: sum.debit + row.debit,
      credit: sum.credit + row.credit,
      asset: sum.asset + row.asset,
      liability: sum.liability + row.liability,
      profit: sum.profit + row.profit,
      loss: sum.loss + row.loss,
    }),
    { debit: 0, credit: 0, asset: 0, liability: 0, profit: 0, loss: 0 },
  );
  const csvHref = `/vc-documents/balance-tributario/export-csv?year=${year}&month=${month}`;

  const handleDownload = () => {
    void run('exportCsv', { kind: 'tax-balance', params: { year, month } })
      .then((text) => {
        downloadCsv(text, `balance-tributario-${year}-${month}.csv`);
        flash('success', 'CSV del balance tributario generado correctamente.');
      })
      .catch(() => {});
  };

  const columns: DataTableColumn<TaxBalanceRow>[] = [
    { key: 'code', label: 'Código' },
    { key: 'name', label: 'Cuenta' },
    { key: 'category', label: 'Categoría' },
    { key: 'debit', label: 'Débito', className: 'text-right', render: (row) => number(row.debit, 2) },
    { key: 'credit', label: 'Crédito', className: 'text-right', render: (row) => number(row.credit, 2) },
    { key: 'balance', label: 'Saldo', className: 'text-right', render: (row) => number(row.balance, 2) },
    { key: 'asset', label: 'Activo', className: 'text-right', render: (row) => number(row.asset, 2) },
    { key: 'liability', label: 'Pasivo', className: 'text-right', render: (row) => number(row.liability, 2) },
    { key: 'profit', label: 'Ganancia', className: 'text-right', render: (row) => number(row.profit, 2) },
    { key: 'loss', label: 'Pérdida', className: 'text-right', render: (row) => number(row.loss, 2) },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Balance tributario"
        subtitle={owner
          ? `${owner.name} · RUT ${owner.rut} · Inicio ${owner.startMonth}/${owner.startYear}`
          : 'Sin empresa activa'}
        actions={
          <Link
            to={csvHref}
            className="px-3 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700"
          >
            Exportar CSV
          </Link>
        }
      />

      <Card className="mb-4">
        <CardHeader title="Periodo" />
        <CardBody>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Año" htmlFor="balanceYear">
              <Select
                name="year"
                options={yearOptions(Math.min(year, currentYear() + 1) - 4, currentYear() + 1)}
                value={year}
                onValueChange={(value) => setSearchParams({ year: value, month: String(month) })}
              />
            </Field>
            <Field label="Mes" htmlFor="balanceMonth">
              <Select
                name="month"
                options={monthOptions()}
                value={month}
                onValueChange={(value) => setSearchParams({ year: String(year), month: value })}
              />
            </Field>
            <div className="self-end">
              <button
                type="button"
                disabled={busy}
                onClick={handleDownload}
                className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-slate-50 disabled:opacity-60"
              >
                Descargar CSV
              </button>
            </div>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Saldos por cuenta contable" />
        <CardBody>
          <DataTable
            columns={columns}
            rows={rows}
            keyOf={(row) => row.code}
            emptyMessage="No hay movimientos contables para el periodo seleccionado."
          />
          {rows.length > 0 && (
            <table className="mt-3 w-full font-mono text-xs font-semibold text-slate-800">
              <tfoot className="border-t border-slate-200 bg-slate-50">
                <tr>
                  <td className="px-4 py-3 font-bold text-indigo-600">Totales</td>
                  <td className="px-4 py-3 text-right">{number(totals.debit, 2)}</td>
                  <td className="px-4 py-3 text-right">{number(totals.credit, 2)}</td>
                  <td className="px-4 py-3 text-right">{number(totals.asset, 2)}</td>
                  <td className="px-4 py-3 text-right">{number(totals.liability, 2)}</td>
                  <td className="px-4 py-3 text-right">{number(totals.profit, 2)}</td>
                  <td className="px-4 py-3 text-right">{number(totals.loss, 2)}</td>
                </tr>
              </tfoot>
            </table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
