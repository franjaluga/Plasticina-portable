import { useNavigate, useSearchParams } from 'react-router-dom';
import { Card, CardBody, CardHeader, Field, PageHeader, Select } from '../../components';
import { currentYear, monthEnd, monthOptions, number, today, yearOptions } from '../../lib/format';
import { activeOwner, financialPositionNiif } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

function formatAmount(value: number): string {
  return value ? number(value) : '-';
}

export function NiifFinancialPositionPage() {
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
  const maxCompare = Math.max(0, year - minYear);
  const compare = Number.isInteger(rawCompare) ? Math.min(Math.max(rawCompare, 0), maxCompare) : 0;
  const years = Array.from({ length: compare + 1 }, (_, index) => year - index);
  const reports = years.map((reportYear) => financialPositionNiif(snapshot, reportYear, month));

  const setParams = (next: { year?: number; month?: number; compare?: number }) => {
    const nextYear = next.year ?? year;
    const nextMonth = next.month ?? month;
    const nextMinYear = owner
      ? (owner.startMonth <= nextMonth ? owner.startYear : owner.startYear + 1)
      : nextYear;
    const nextMaxCompare = Math.max(0, nextYear - nextMinYear);
    const nextCompare = Math.min(Math.max(next.compare ?? compare, 0), nextMaxCompare);
    setSearchParams({ year: String(nextYear), month: String(nextMonth), compare: String(nextCompare) });
  };

  const handleDownload = () => {
    void run('exportCsv', { kind: 'niif-financial-position', params: { year, month, compare } })
      .then((text) => {
        const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `estado-situacion-financiera-${year}-${String(month).padStart(2, '0')}.csv`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);
        flash('success', 'CSV del estado de situación financiera generado correctamente.');
      })
      .catch(() => {});
  };

  type SectionKey = 'activo_corriente' | 'activo_no_corriente' | 'pasivo_corriente' | 'pasivo_no_corriente' | 'patrimonio';
  const sectionLabel = (key: SectionKey) => {
    if (key === 'activo_corriente') return 'Activos corrientes';
    if (key === 'activo_no_corriente') return 'Activos no corrientes';
    if (key === 'pasivo_corriente') return 'Pasivos corrientes';
    if (key === 'pasivo_no_corriente') return 'Pasivos no corrientes';
    return 'Patrimonio';
  };

  const linesFor = (key: SectionKey) => {
    const ids = new Set<string>();
    const labels = new Map<string, string>();
    reports.forEach((item) => {
      const section = item.sections.find((entry) => entry.key === key);
      section?.lines.forEach((line) => {
        ids.add(line.classificationId);
        labels.set(line.classificationId, line.label);
      });
    });
    return [...ids].map((id) => ({
      classificationId: id,
      label: labels.get(id) ?? id,
      amounts: reports.map((item) => item.sections.find((entry) => entry.key === key)?.lines.find((line) => line.classificationId === id)?.amount ?? 0),
    })).sort((a, b) => a.label.localeCompare(b.label));
  };

  const renderSection = (key: SectionKey) => {
    const lines = linesFor(key);
    const totals = reports.map((item) => item.sections.find((entry) => entry.key === key)?.total ?? 0);
    return (
      <div className="mb-4" key={key}>
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700 border-b border-slate-200 pb-1 mb-2">{sectionLabel(key)}</h3>
        <div className="overflow-auto">
          <table className="w-full text-sm">
            <tbody>
              {lines.length === 0 && (
                <tr>
                  <td className="py-1 text-xs text-slate-400">Sin movimientos</td>
                  {reports.map((_, index) => <td key={index} className="py-1 text-right font-mono text-slate-400">-</td>)}
                </tr>
              )}
              {lines.map((line) => (
                <tr key={line.classificationId}>
                  <td className="py-1 pr-4 text-slate-700">{line.label}</td>
                  {line.amounts.map((amount, index) => (
                    <td key={index} className="py-1 text-right font-mono text-slate-900 whitespace-nowrap">{formatAmount(amount)}</td>
                  ))}
                </tr>
              ))}
              <tr className="border-t border-slate-200 font-semibold">
                <td className="pt-2 pr-4 text-slate-800">Total {sectionLabel(key).toLowerCase()}</td>
                {totals.map((total, index) => (
                  <td key={index} className="pt-2 text-right font-mono text-slate-900 whitespace-nowrap">{number(total)}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const yearHeaders = years.map((reportYear) => `${monthEnd(reportYear, month).slice(8, 10)}/${String(month).padStart(2, '0')}/${reportYear}`);

  const amountRow = (label: string, values: number[], bold = false) => (
    <tr className={bold ? 'border-t-2 border-slate-300 font-bold' : 'border-t border-slate-200 font-semibold'}>
      <td className={`py-2 pr-4 ${bold ? 'text-slate-900' : 'text-slate-800'}`}>{label}</td>
      {values.map((value, index) => (
        <td key={index} className="py-2 text-right font-mono text-slate-900 whitespace-nowrap">{number(value)}</td>
      ))}
    </tr>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Estado de situación financiera"
        subtitle="Modelo NIIF Pyme"
        backHref="/reports/financial-position-niif/context"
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
            <Field label="Año" htmlFor="niifReportYear">
              <Select
                name="year"
                options={yearOptions(Math.min(year, currentYear() + 1) - 4, currentYear() + 1)}
                value={year}
                onValueChange={(value) => setParams({ year: Number(value) })}
              />
            </Field>
            <Field label="Mes" htmlFor="niifReportMonth">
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
              <p><span className="font-semibold text-slate-700">Al:</span> {yearHeaders[0]}</p>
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

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Activos" />
          <CardBody>
            <div className="overflow-auto mb-2">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-slate-500">
                    <th className="text-left font-medium py-1 pr-4">Clasificación</th>
                    {yearHeaders.map((label) => <th key={label} className="text-right font-medium py-1 whitespace-nowrap">{label}</th>)}
                  </tr>
                </thead>
              </table>
            </div>
            {renderSection('activo_corriente')}
            {renderSection('activo_no_corriente')}
            <div className="overflow-auto">
              <table className="w-full text-sm">
                <tbody>
                  {amountRow('TOTAL ACTIVOS', reports.map((item) => item.totalActivos), true)}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Pasivos" />
            <CardBody>
              <div className="overflow-auto mb-2">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-slate-500">
                      <th className="text-left font-medium py-1 pr-4">Clasificación</th>
                      {yearHeaders.map((label) => <th key={label} className="text-right font-medium py-1 whitespace-nowrap">{label}</th>)}
                    </tr>
                  </thead>
                </table>
              </div>
              {renderSection('pasivo_corriente')}
              {renderSection('pasivo_no_corriente')}
              <div className="overflow-auto">
                <table className="w-full text-sm">
                  <tbody>
                    {amountRow('TOTAL PASIVOS', reports.map((item) => item.totalPasivos), true)}
                  </tbody>
                </table>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Patrimonio" />
            <CardBody>
              {renderSection('patrimonio')}
              <div className="overflow-auto">
                <table className="w-full text-sm">
                  <tbody>
                    <tr>
                      <td className="py-1 pr-4 text-slate-700">Resultado del ejercicio</td>
                      {reports.map((item, index) => (
                        <td key={index} className="py-1 text-right font-mono text-slate-900 whitespace-nowrap">{formatAmount(item.resultadoEjercicio)}</td>
                      ))}
                    </tr>
                    {amountRow('Total patrimonio', reports.map((item) => item.totalPatrimonio))}
                    {amountRow('TOTAL PASIVOS Y PATRIMONIO', reports.map((item) => item.totalPasivoPatrimonio), true)}
                  </tbody>
                </table>
              </div>
            </CardBody>
          </Card>
        </div>
      </div>

      {reports.some((item) => item.unclassified.length > 0) && (
        <Card className="mt-6">
          <CardHeader title="Cuentas sin clasificar" />
          <CardBody>
            <p className="mb-3 text-xs text-amber-700">
              Estas cuentas tienen saldo en el periodo pero no tienen una clasificación ESF asignada. Configura sus equivalencias para incluirlas en el estado.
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
                        <th className="px-3 py-2 border-b border-slate-200">Grupo</th>
                        <th className="px-3 py-2 border-b border-slate-200 text-right">Monto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {item.unclassified.map((row) => (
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
    </div>
  );
}
