import { useNavigate, useSearchParams } from 'react-router-dom';
import { Card, CardBody, CardHeader, Field, PageHeader, Select } from '../../components';
import { FINANCIAL_RATIO_GROUPS } from '../../lib/financialRatios';
import type { FinancialRatioFormat } from '../../lib/financialRatios';
import { currentYear, monthEnd, monthOptions, number, today, yearOptions } from '../../lib/format';
import { exportPdfReport } from '../../lib/pdfReport';
import { activeOwner, financialRatios } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

function formatRatioValue(value: number | null, format: FinancialRatioFormat): string {
  if (value === null) return 'Sin datos';
  if (format === 'porcentaje') return `${number(value * 100, 2)}%`;
  if (format === 'dinero') return `$${number(value, 0)}`;
  if (format === 'dias') return number(value, 1);
  return number(value, 2);
}

function fechaCorta(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

export function FinancialRatiosPage() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const owner = activeOwner(snapshot);
  const rawYear = Number(searchParams.get('year'));
  const rawMonth = Number(searchParams.get('month'));
  const rawCompare = Number(searchParams.get('compare'));
  const year = Number.isInteger(rawYear) && rawYear >= 2000
    ? rawYear
    : snapshot.settings.workingYear || currentYear();
  const month = Number.isInteger(rawMonth) && rawMonth >= 1 && rawMonth <= 12
    ? rawMonth
    : Number(today().slice(5, 7));

  const minYear = owner
    ? (owner.startMonth <= month ? owner.startYear : owner.startYear + 1)
    : year;
  const maxCompare = Math.min(1, Math.max(0, year - minYear));
  const compare = Number.isInteger(rawCompare) ? Math.min(Math.max(rawCompare, 0), maxCompare) : 0;
  const years = Array.from({ length: compare + 1 }, (_, index) => year - index);
  const reports = years.map((reportYear) => financialRatios(snapshot, reportYear, month));

  const setParams = (next: { year?: number; month?: number; compare?: number }) => {
    const nextYear = next.year ?? year;
    const nextMonth = next.month ?? month;
    const nextMinYear = owner
      ? (owner.startMonth <= nextMonth ? owner.startYear : owner.startYear + 1)
      : nextYear;
    const nextMaxCompare = Math.min(1, Math.max(0, nextYear - nextMinYear));
    const nextCompare = Math.min(Math.max(next.compare ?? compare, 0), nextMaxCompare);
    setSearchParams({ year: String(nextYear), month: String(nextMonth), compare: String(nextCompare) });
  };

  const handleDownload = () => {
    void run('exportCsv', { kind: 'financial-ratios', params: { year, month, compare } })
      .then((text) => {
        const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `ratios-financieros-${year}-${String(month).padStart(2, '0')}.csv`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);
        flash('success', 'CSV de ratios financieros generado correctamente.');
      })
      .catch(() => {});
  };

  const handleDownloadPdf = () => {
    void exportPdfReport(run, flash, {
      kind: 'financial-ratios',
      params: { year, month, compare },
      filename: `ratios-financieros-${year}-${String(month).padStart(2, '0')}.pdf`,
      title: 'Ratios financieros',
      successMessage: 'PDF de ratios financieros generado correctamente.',
      headerIndex: 4,
      amountColumns: [3, ...years.map((_, index) => 5 + index)],
      ratioFormatColumn: 2,
    }).catch(() => {});
  };

  const yearHeaders = reports.map((report) => {
    const cierre = fechaCorta(monthEnd(report.year, month));
    return {
      year: report.year,
      label: `${report.year} · ESF al ${cierre} · ERR 01/01/${report.year} al ${cierre}`,
      short: cierre,
    };
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Ratios financieros"
        subtitle="Especiales financieros"
        backHref="/reports/financial-ratios/context"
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
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <Field label="Año" htmlFor="financialRatiosReportYear">
              <Select
                name="year"
                options={yearOptions(Math.min(year, currentYear() + 1) - 4, currentYear() + 1)}
                value={year}
                onValueChange={(value) => setParams({ year: Number(value) })}
              />
            </Field>
            <Field label="Mes" htmlFor="financialRatiosReportMonth">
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
              <p><span className="font-semibold text-slate-700">Cierre:</span> {yearHeaders[0]?.short}</p>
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

      <div className="space-y-6">
        {FINANCIAL_RATIO_GROUPS.map((group) => (
          <Card key={group.id}>
            <CardHeader title={group.label} />
            <CardBody>
              <div className="overflow-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xs text-slate-500 border-b border-slate-200">
                      <th className="text-left font-medium py-2 pr-4">Ratio</th>
                      <th className="text-left font-medium py-2 pr-4">Fórmula</th>
                      <th className="text-left font-medium py-2 pr-4 whitespace-nowrap">Reemplazo {year}</th>
                      {yearHeaders.map((header) => (
                        <th key={header.year} className="text-right font-medium py-2 whitespace-nowrap">{header.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reports[0].ratios.filter((ratio) => ratio.groupId === group.id).map((ratio) => (
                      <tr key={ratio.id}>
                        <td className="py-2 pr-4 text-slate-800">{ratio.label}</td>
                        <td className="py-2 pr-4 text-xs text-slate-500">{ratio.formula}</td>
                        <td className="py-2 pr-4 font-mono text-xs whitespace-nowrap text-slate-600">{ratio.reemplazo}</td>
                        {reports.map((report) => {
                          const current = report.ratios.find((item) => item.id === ratio.id);
                          return (
                            <td key={report.year} className="py-2 text-right font-mono whitespace-nowrap text-slate-900">
                              {formatRatioValue(current?.value ?? null, ratio.format)}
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
        ))}
      </div>

      <Card className="mt-6">
        <CardHeader title="Detalle de cálculo y fuentes" />
        <CardBody>
          <p className="mb-4 text-xs text-slate-500">
            Cada ratio se calculó con los valores de los conceptos indicados, obtenidos del estado de situación
            financiera (ESF) y del estado de resultados por función (ERR) NIIF Pyme de cada año comparado,
            en el mes y año de cierre seleccionados.
          </p>
          <div className="space-y-6">
            {FINANCIAL_RATIO_GROUPS.map((group) => (
              <div key={group.id}>
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700 border-b border-slate-200 pb-1 mb-3">
                  {group.label}
                </h3>
                {reports[0].ratios
                  .filter((ratio) => ratio.groupId === group.id)
                  .map((ratio) => (
                    <div key={ratio.id} className="mb-5 last:mb-0">
                      <h4 className="text-sm font-semibold text-slate-800">
                        {ratio.label}
                        <span className="ml-2 text-xs font-normal text-slate-500">{ratio.formula}</span>
                      </h4>
                      <div className="overflow-auto mt-2">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 text-slate-600">
                            <tr>
                              <th className="px-3 py-2 border-b border-slate-200">Concepto</th>
                              <th className="px-3 py-2 border-b border-slate-200">Fuente del valor</th>
                              {yearHeaders.map((header) => (
                                <th key={header.year} className="px-3 py-2 border-b border-slate-200 text-right">{header.label}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {ratio.inputs.map((input) => (
                              <tr key={input.id}>
                                <td className="px-3 py-2 text-slate-800">{input.label}</td>
                                <td className="px-3 py-2 text-slate-600">
                                  {reports.map((report) => {
                                    const current = report.ratios
                                      .find((item) => item.id === ratio.id)
                                      ?.inputs.find((item) => item.id === input.id);
                                    return current ? (
                                      <span key={report.year} className="block">
                                        {report.year}: {current.source}
                                      </span>
                                    ) : null;
                                  })}
                                </td>
                                {reports.map((report) => {
                                  const current = report.ratios
                                    .find((item) => item.id === ratio.id)
                                    ?.inputs.find((item) => item.id === input.id);
                                  return (
                                    <td key={report.year} className="px-3 py-2 text-right font-mono whitespace-nowrap text-slate-900">
                                      {current ? number(current.amount, 0) : '-'}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                            <tr className="border-t border-slate-200 font-semibold">
                              <td className="px-3 py-2 text-slate-800">{ratio.label}</td>
                              <td className="px-3 py-2 text-slate-500">Valor del ratio en cada año comparado</td>
                              {reports.map((report) => {
                                const current = report.ratios.find((item) => item.id === ratio.id);
                                return (
                                  <td key={report.year} className="px-3 py-2 text-right font-mono whitespace-nowrap text-slate-900">
                                    {formatRatioValue(current?.value ?? null, ratio.format)}
                                  </td>
                                );
                              })}
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
              </div>
            ))}
          </div>
        </CardBody>
      </Card>

      <Card className="mt-6">
        <CardHeader title="Notas metodológicas" />
        <CardBody>
          <ul className="list-disc pl-5 text-xs leading-relaxed text-slate-600 space-y-1">
            <li>Los saldos de balance (ESF) se toman al cierre del mes seleccionado de cada año; no se usan promedios.</li>
            <li>Los flujos del estado de resultados (ERR) son acumulados del 01/01 al cierre del mes seleccionado de cada año.</li>
            <li>Los días de cobro, inventario y pago se calculan con los días transcurridos en ese periodo acumulado, no con 365 fijos.</li>
            <li>La rotación de cuentas por pagar usa el costo de ventas como aproximación, por no existir un dato de compras en el ERR.</li>
            <li>La cobertura de intereses aproxima el EBIT como ganancias antes de impuesto más costos financieros menos ingresos financieros.</li>
            <li>Si un denominador es cero el ratio se muestra «Sin datos»; las cuentas sin clasificar no forman parte de los totales.</li>
          </ul>
        </CardBody>
      </Card>

      {reports.some((item) => item.unclassifiedEsf.length > 0) && (
        <Card className="mt-6">
          <CardHeader title="Cuentas sin clasificar (ESF)" />
          <CardBody>
            <p className="mb-3 text-xs text-amber-700">
              Estas cuentas tienen saldo en el periodo pero no tienen una clasificación ESF asignada; no fueron incluidas en los ratios.
            </p>
            {reports.map((item, index) => item.unclassifiedEsf.length > 0 && (
              <div key={years[index]} className="mb-4 last:mb-0">
                <p className="mb-2 text-xs font-semibold text-slate-700">Periodo {yearHeaders[index]?.label}</p>
                <div className="overflow-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-3 py-2 border-b border-slate-200">Código</th>
                        <th className="px-3 py-2 border-b border-slate-200">Cuenta</th>
                        <th className="px-3 py-2 border-b border-slate-200">Grupo</th>
                        <th className="px-3 py-2 border-b border-slate-200 text-right">Monto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {item.unclassifiedEsf.map((row) => (
                        <tr key={`${years[index]}-${row.code}`}>
                          <td className="px-3 py-2 font-mono text-slate-700">{row.code}</td>
                          <td className="px-3 py-2 text-slate-800">{row.name}</td>
                          <td className="px-3 py-2 text-slate-600">{row.bucket}</td>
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
              onClick={() => navigate('/reports/financial-position-niif/mapping')}
              className="mt-3 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
            >
              Configurar equivalencias →
            </button>
          </CardBody>
        </Card>
      )}

      {reports.some((item) => item.unclassifiedErr.length > 0) && (
        <Card className="mt-6">
          <CardHeader title="Cuentas de resultado sin clasificar (ERR)" />
          <CardBody>
            <p className="mb-3 text-xs text-amber-700">
              Estas cuentas de resultado tienen saldo en el periodo pero no tienen una clasificación asignada para el estado de resultados por función; no fueron incluidas en los ratios.
            </p>
            {reports.map((item, index) => item.unclassifiedErr.length > 0 && (
              <div key={years[index]} className="mb-4 last:mb-0">
                <p className="mb-2 text-xs font-semibold text-slate-700">Periodo {yearHeaders[index]?.label}</p>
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
                      {item.unclassifiedErr.map((row) => (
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
              onClick={() => navigate('/reports/income-statement/mapping?kind=funcion')}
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
