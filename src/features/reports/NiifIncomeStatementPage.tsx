import { useNavigate, useSearchParams } from 'react-router-dom';
import { Card, CardBody, CardHeader, Field, PageHeader, Select } from '../../components';
import { currentYear, monthEnd, monthName, monthOptions, number, today, yearOptions } from '../../lib/format';
import { exportPdfReport } from '../../lib/pdfReport';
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
  const rawCompare = Number(searchParams.get('compare'));
  const year = Number.isInteger(rawYear) && rawYear >= 2000 ? rawYear : snapshot.settings.workingYear || currentYear();
  const month = Number.isInteger(rawMonth) && rawMonth >= 1 && rawMonth <= 12 ? rawMonth : Number(today().slice(5, 7));
  const kind: NiifErrKind = rawKind === 'naturaleza' ? 'naturaleza' : 'funcion';
  const minYear = owner ? (owner.startMonth <= month ? owner.startYear : owner.startYear + 1) : year;
  const maxCompare = Math.max(0, year - minYear);
  const compare = Number.isInteger(rawCompare) ? Math.min(Math.max(rawCompare, 0), maxCompare) : 0;
  const years = Array.from({ length: compare + 1 }, (_, index) => year - index);
  const reports = years.map((reportYear) => incomeStatementNiif(snapshot, reportYear, month, kind));
  const report = reports[0];

  const setParams = (next: { year?: number; month?: number; kind?: NiifErrKind; compare?: number }) => {
    const nextYear = next.year ?? year;
    const nextMonth = next.month ?? month;
    const nextKind = next.kind ?? kind;
    const nextMinYear = owner ? (owner.startMonth <= nextMonth ? owner.startYear : owner.startYear + 1) : nextYear;
    const nextMaxCompare = Math.max(0, nextYear - nextMinYear);
    const nextCompare = Math.min(Math.max(next.compare ?? compare, 0), nextMaxCompare);
    setSearchParams({ year: String(nextYear), month: String(nextMonth), kind: nextKind, compare: String(nextCompare) });
  };

  const handleDownload = () => {
    void run('exportCsv', { kind: 'niif-income-statement', params: { year, month, kind, compare } })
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

  const handleDownloadPdf = () => {
    const baseTitle = kind === 'naturaleza' ? 'Estado de resultados por naturaleza' : 'Estado de resultados por función';
    void exportPdfReport(run, flash, {
      kind: 'niif-income-statement',
      params: { year, month, kind, compare },
      filename: `estado-resultados-${kind}-${year}-${String(month).padStart(2, '0')}.pdf`,
      title: `${baseTitle} a ${monthName(month)} ${year}`,
      showGeneratedDate: false,
      showZeroAmounts: true,
      successMessage: 'PDF del estado de resultados generado correctamente.',
      headerIndex: 4,
      amountColumns: years.map((_, index) => index + 1),
    }).catch(() => {});
  };

  const yearHeaders = years.map((reportYear) => {
    const end = monthEnd(reportYear, month);
    return `01/${String(month).padStart(2, '0')}/${reportYear} al ${end.slice(8, 10)}/${String(month).padStart(2, '0')}/${reportYear}`;
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <PageHeader
        title={kind === 'naturaleza' ? 'Estado de resultados por naturaleza' : 'Estado de resultados por función'}
        subtitle="Modelo NIIF Pyme"
        backHref="/reports/income-statement/context"
        backLabel="Volver"
        actions={
          <>
            <button
              type="button"
              disabled={busy}
              onClick={handleDownload}
              className="px-3 py-2 text-xs font-semibold text-white bg-green-600 rounded-lg hover:bg-green-700 disabled:opacity-60"
            >
              Exportar CSV
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDownloadPdf}
              className="px-3 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg disabled:opacity-60"
            >
              Exportar PDF
            </button>
          </>
        }
      />

      <Card className="mb-6">
        <CardBody>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
            <Field label="Tipo" htmlFor="niifErrKind">
              <Select
                name="kind"
                options={[{ value: 'funcion', label: 'Por función' }, { value: 'naturaleza', label: 'Por naturaleza' }]}
                value={kind}
                onValueChange={(value) => setParams({ kind: value === 'naturaleza' ? 'naturaleza' : 'funcion' })}
              />
            </Field>
            <Field label="Año" htmlFor="niifErrYear">
              <Select
                name="year"
                options={yearOptions(Math.min(year, currentYear() + 1) - 4, currentYear() + 1)}
                value={year}
                onValueChange={(value) => setParams({ year: Number(value) })}
              />
            </Field>
            <Field label="Mes" htmlFor="niifErrMonth">
              <Select
                name="month"
                options={monthOptions()}
                value={month}
                onValueChange={(value) => setParams({ month: Number(value) })}
              />
            </Field>
            <div className="mb-4 text-xs text-slate-500">
              <p><span className="font-semibold text-slate-700">Empresa:</span> {owner?.name ?? 'Sin Empresa'}</p>
              <p><span className="font-semibold text-slate-700">RUT:</span> {owner?.rut ?? 'N/A'}</p>
              <p><span className="font-semibold text-slate-700">Periodo:</span> {yearHeaders[0]}</p>
            </div>
            <div className="mb-4 flex flex-wrap gap-2 justify-start sm:justify-end">
              <button
                type="button"
                disabled={compare >= maxCompare}
                onClick={() => setParams({ compare: compare + 1 })}
                className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
              >
                Agregar año anterior
              </button>
              {compare > 0 && (
                <button
                  type="button"
                  onClick={() => setParams({ compare: compare - 1 })}
                  className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-slate-50"
                >
                  Quitar comparativo
                </button>
              )}
            </div>
          </div>
          {owner && compare >= maxCompare && maxCompare === 0 && (
            <p className="mt-2 text-xs text-slate-500">No hay años anteriores disponibles antes del inicio de actividades.</p>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Estado de resultados" />
        <CardBody>
          <div className="overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-slate-500 border-b border-slate-200">
                  <th className="text-left font-medium py-2 pr-4">Concepto</th>
                  {yearHeaders.map((label) => (
                    <th key={label} className="text-right font-medium py-2 whitespace-nowrap">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.lines.map((line, lineIndex) => (
                  <tr key={line.id} className={line.kind === 'total' ? 'border-t-2 border-slate-300' : ''}>
                    <td className={`py-2 pr-4 ${line.kind === 'line' ? 'text-slate-700' : 'font-semibold text-slate-900'}`}>
                      {line.label}
                    </td>
                    {reports.map((item, index) => {
                      const amount = item.lines[lineIndex]?.amount ?? 0;
                      return (
                        <td key={years[index]} className={`py-2 text-right font-mono whitespace-nowrap ${line.kind === 'line' ? 'text-slate-900' : 'font-bold text-slate-900'}`}>
                          {formatAmount(amount)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      {reports.some((item) => item.unclassified.length > 0) && (
        <Card className="mt-6">
          <CardHeader title="Cuentas de resultado sin clasificar" />
          <CardBody>
            <p className="mb-3 text-xs text-amber-700">
              Estas cuentas de resultado tienen saldo en el periodo pero no tienen una clasificación asignada para este modelo.
            </p>
            {reports.map((item, index) => item.unclassified.length > 0 && (
              <div key={years[index]} className="mb-4 last:mb-0">
                <p className="mb-2 text-xs font-semibold text-slate-700">Periodo {yearHeaders[index]}</p>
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
                      {item.unclassified.map((row) => (
                        <tr key={`${years[index]}-${row.code}`}>
                          <td className="px-3 py-2 font-mono text-slate-700">{row.code}</td>
                          <td className="px-3 py-2 text-slate-800">{row.name}</td>
                          <td className="px-3 py-2 text-right font-mono text-slate-900">{number(row.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() => navigate(`/reports/income-statement/mapping?kind=${kind}`)}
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
