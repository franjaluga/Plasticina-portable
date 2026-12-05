import { useNavigate, useSearchParams } from 'react-router-dom';
import { Card, CardBody, CardHeader, Field, PageHeader, Select } from '../../components';
import { currentYear, monthEnd, monthOptions, number, today, yearOptions } from '../../lib/format';
import { activeOwner, incomeStatementNiif } from '../../lib/selectors';
import type { NiifErrKind } from '../../lib/niifErr';
import { useApp } from '../../state/AppContext';

function formatAmount(value: number): string {
  return value ? number(value) : '-';
}

export function NiifIncomeStatementPage() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const owner = activeOwner(snapshot);
  const rawYear = Number(searchParams.get('year'));
  const rawMonth = Number(searchParams.get('month'));
  const rawKind = searchParams.get('kind');
  const year = Number.isInteger(rawYear) && rawYear >= 2000 ? rawYear : snapshot.settings.workingYear || currentYear();
  const month = Number.isInteger(rawMonth) && rawMonth >= 1 && rawMonth <= 12 ? rawMonth : Number(today().slice(5, 7));
  const kind: NiifErrKind = rawKind === 'naturaleza' ? 'naturaleza' : 'funcion';
  const report = incomeStatementNiif(snapshot, year, month, kind);
  const periodEnd = monthEnd(year, month);

  const handleDownload = () => {
    void run('exportCsv', { kind: 'niif-income-statement', params: { year, month, kind } })
      .then((text) => {
        const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `estado-resultados-${kind}-${year}-${String(month).padStart(2, '0')}.csv`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);
        flash('success', 'CSV del estado de resultados generado correctamente.');
      })
      .catch(() => {});
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <PageHeader
        title={kind === 'naturaleza' ? 'Estado de resultados por naturaleza' : 'Estado de resultados por función'}
        subtitle="Modelo NIIF Pyme"
        backHref="/reports/income-statement/context"
        backLabel="Volver"
        actions={
          <button
            type="button"
            disabled={busy}
            onClick={handleDownload}
            className="px-3 py-2 text-xs font-semibold text-white bg-green-600 rounded-lg hover:bg-green-700 disabled:opacity-60"
          >
            Exportar CSV
          </button>
        }
      />

      <Card className="mb-6">
        <CardBody>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <Field label="Tipo" htmlFor="niifErrKind">
              <Select
                name="kind"
                options={[{ value: 'funcion', label: 'Por función' }, { value: 'naturaleza', label: 'Por naturaleza' }]}
                value={kind}
                onValueChange={(value) => setSearchParams({ year: String(year), month: String(month), kind: value })}
              />
            </Field>
            <Field label="Año" htmlFor="niifErrYear">
              <Select
                name="year"
                options={yearOptions(Math.min(year, currentYear() + 1) - 4, currentYear() + 1)}
                value={year}
                onValueChange={(value) => setSearchParams({ year: value, month: String(month), kind })}
              />
            </Field>
            <Field label="Mes" htmlFor="niifErrMonth">
              <Select
                name="month"
                options={monthOptions()}
                value={month}
                onValueChange={(value) => setSearchParams({ year: String(year), month: value, kind })}
              />
            </Field>
            <div className="mb-4 text-xs text-slate-500">
              <p><span className="font-semibold text-slate-700">Empresa:</span> {owner?.name ?? 'Sin Empresa'}</p>
              <p><span className="font-semibold text-slate-700">RUT:</span> {owner?.rut ?? 'N/A'}</p>
              <p><span className="font-semibold text-slate-700">Periodo:</span> 01/{String(month).padStart(2, '0')}/{year} al {periodEnd.slice(8, 10)}/{String(month).padStart(2, '0')}/{year}</p>
            </div>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Estado de resultados" />
        <CardBody>
          <div className="overflow-auto">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {report.lines.map((line) => (
                  <tr key={line.id} className={line.kind === 'total' ? 'border-t-2 border-slate-300' : ''}>
                    <td className={`py-2 pr-4 ${line.kind === 'line' ? 'text-slate-700' : 'font-semibold text-slate-900'}`}>
                      {line.label}
                    </td>
                    <td className={`py-2 text-right font-mono ${line.kind === 'line' ? 'text-slate-900' : 'font-bold text-slate-900'}`}>
                      {formatAmount(line.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      {report.unclassified.length > 0 && (
        <Card className="mt-6">
          <CardHeader title="Cuentas de resultado sin clasificar" />
          <CardBody>
            <p className="mb-3 text-xs text-amber-700">
              Estas cuentas de resultado tienen saldo en el periodo pero no tienen una clasificación asignada para este modelo.
            </p>
            <div className="overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 border-b border-slate-200">Código</th>
                    <th className="px-3 py-2 border-b border-slate-200">Cuenta</th>
                    <th className="px-3 py-2 border-b border-slate-200 text-right">Monto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.unclassified.map((item) => (
                    <tr key={item.code}>
                      <td className="px-3 py-2 font-mono text-slate-700">{item.code}</td>
                      <td className="px-3 py-2 text-slate-800">{item.name}</td>
                      <td className="px-3 py-2 text-right font-mono text-slate-900">{number(item.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button
              type="button"
              onClick={() => navigate('/reports/income-statement/context')}
              className="mt-3 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
            >
              Configurar equivalencias →
            </button>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
