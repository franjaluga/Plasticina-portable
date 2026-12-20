import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Field, Select } from '../../components';
import { currentYear, monthEnd, monthOptions, number, today, yearOptions } from '../../lib/format';
import { exportPdfReport } from '../../lib/pdfReport';
import { activeOwner, taxBalance } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

type BalanceRow = ReturnType<typeof taxBalance>[number];

interface BalanceFigures {
  sumSd: number;
  sumSc: number;
  sumBd: number;
  sumBc: number;
  sumAct: number;
  sumPas: number;
  sumPer: number;
  sumGan: number;
  resPerdida: number;
  resGanancia: number;
  resActivo: number;
  resPasivo: number;
  totalInvActivo: number;
  totalInvPasivo: number;
  totalResPerdida: number;
  totalResGanancia: number;
}

function format0(value: number): string {
  return number(value);
}

function format0OrDash(value: number): string {
  return value ? number(value) : '-';
}

function balanceFigures(rows: BalanceRow[]): BalanceFigures {
  const figures: BalanceFigures = {
    sumSd: 0,
    sumSc: 0,
    sumBd: 0,
    sumBc: 0,
    sumAct: 0,
    sumPas: 0,
    sumPer: 0,
    sumGan: 0,
    resPerdida: 0,
    resGanancia: 0,
    resActivo: 0,
    resPasivo: 0,
    totalInvActivo: 0,
    totalInvPasivo: 0,
    totalResPerdida: 0,
    totalResGanancia: 0,
  };

  rows.forEach((row) => {
    const difference = row.debit - row.credit;
    figures.sumSd += row.debit;
    figures.sumSc += row.credit;
    figures.sumBd += difference > 0 ? difference : 0;
    figures.sumBc += difference < 0 ? Math.abs(difference) : 0;
    figures.sumAct += row.asset;
    figures.sumPas += row.liability;
    figures.sumPer += row.loss;
    figures.sumGan += row.profit;
  });

  const difference = Math.abs(figures.sumGan - figures.sumPer);
  if (figures.sumGan > figures.sumPer) {
    figures.resPerdida = difference;
    figures.resPasivo = difference;
  } else if (figures.sumPer > figures.sumGan) {
    figures.resGanancia = difference;
    figures.resActivo = difference;
  }

  figures.totalInvActivo = figures.sumAct + figures.resActivo;
  figures.totalInvPasivo = figures.sumPas + figures.resPasivo;
  figures.totalResPerdida = figures.sumPer + figures.resPerdida;
  figures.totalResGanancia = figures.sumGan + figures.resGanancia;
  return figures;
}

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
  const navigate = useNavigate();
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
  const rawWithArt100 = searchParams.get('withArt100');
  const withArt100 = rawWithArt100 !== '0' && rawWithArt100 !== 'false';
  const rows = taxBalance(snapshot, year, month);
  const figures = balanceFigures(rows);
  const periodEnd = monthEnd(year, month);
  const csvHref = `/vc-documents/balance-tributario/export-csv?year=${year}&month=${month}&withArt100=${withArt100 ? '1' : '0'}`;

  const handleDownload = () => {
    void run('exportCsv', { kind: 'tax-balance', params: { year, month, withArt100 } })
      .then((text) => {
        downloadCsv(text, `balance-tributario-${year}-${month}.csv`);
        flash('success', 'CSV del balance tributario generado correctamente.');
      })
      .catch(() => {});
  };

  const handleDownloadPdf = () => {
    const periodo = `01/01/${year} al ${periodEnd.slice(8, 10)}/${String(month).padStart(2, '0')}/${year}`;
    void exportPdfReport(run, flash, {
      kind: 'tax-balance',
      params: { year, month, withArt100 },
      filename: `balance-tributario-${year}-${month}.pdf`,
      title: 'Balance tributario de 8 columnas',
      subtitle: `Periodo comercial: ${periodo}`,
      showGeneratedDate: false,
      successMessage: 'PDF del balance tributario generado correctamente.',
      headerIndex: 2,
      amountColumns: [2, 3, 4, 5, 6, 7, 8, 9],
      columnGroups: [
        { label: 'Sumas', from: 2, to: 3 },
        { label: 'Saldos', from: 4, to: 5 },
        { label: 'Inventario', from: 6, to: 7 },
        { label: 'Resultados', from: 8, to: 9 },
      ],
      columnAlign: ['left', 'left', 'right', 'right', 'right', 'right', 'right', 'right', 'right', 'right'],
      wrapText: true,
      showZeroAmounts: true,
      grid: true,
      transformRows: (rows) => {
        const filtered = rows.filter((row, index) => !(index === 2 && String(row[0]) === 'Periodo Comercial'));
        return filtered.map((row, index) => {
          if (index === 2) {
            return ['Código', 'Cuenta Contable', 'Débito', 'Crédito', 'Deudor', 'Acreedor', 'Activo', 'Pasivo', 'Pérdida', 'Ganancia'];
          }
          return row;
        });
      },
    }).catch(() => {});
  };

  const goBack = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate('/reports/balance-context');
  };

  return (
    <div className="bg-white text-slate-900 font-sans p-8 max-w-6xl mx-auto">
      <div className="flex justify-between items-start border-b border-slate-300 pb-4 mb-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Balance Tributario de 8 Columnas</h1>
          <div className="text-xs text-slate-600 mt-1 space-y-0.5">
            <p><span className="font-bold text-slate-900">Empresa:</span> {owner?.name ?? 'Sin Empresa'}</p>
            <p><span className="font-bold text-slate-900">RUT:</span> {owner?.rut ?? 'N/A'}</p>
            <p>
              <span className="font-bold text-slate-900">Periodo Comercial:</span>{' '}
              01/01/{year} al {periodEnd.slice(8, 10)}/{String(month).padStart(2, '0')}/{year}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to={csvHref}
            className="inline-flex items-center text-xs font-semibold bg-green-600 text-white px-3 py-2 rounded-lg shadow-sm hover:bg-green-700 transition"
          >
            Exportar CSV
          </Link>
          <button
            type="button"
            disabled={busy}
            onClick={handleDownloadPdf}
            className="inline-flex items-center text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white border border-transparent px-3 py-2 rounded-lg transition disabled:opacity-60"
          >
            Exportar PDF
          </button>
          <button
            type="button"
            onClick={goBack}
            className="text-xs font-semibold bg-slate-100 text-slate-700 px-3 py-1.5 rounded-lg hover:bg-slate-200 transition"
          >
            ← Volver
          </button>
        </div>
      </div>

      <div className="mb-6 p-4 bg-slate-50 border border-slate-200 rounded-xl">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <Field label="Año" htmlFor="balanceYear">
            <Select
              name="year"
              options={yearOptions(Math.min(year, currentYear() + 1) - 4, currentYear() + 1)}
              value={year}
              onValueChange={(value) => setSearchParams({ year: value, month: String(month), withArt100: withArt100 ? '1' : '0' })}
            />
          </Field>
          <Field label="Mes" htmlFor="balanceMonth">
            <Select
              name="month"
              options={monthOptions()}
              value={month}
              onValueChange={(value) => setSearchParams({ year: String(year), month: value, withArt100: withArt100 ? '1' : '0' })}
            />
          </Field>
          <div className="mb-4 flex justify-end">
            <button
              type="button"
              disabled={busy}
              onClick={handleDownload}
              className="text-xs font-semibold bg-slate-100 text-slate-700 px-3 py-1.5 rounded-lg hover:bg-slate-200 transition"
            >
              Descargar CSV
            </button>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs border border-slate-200">
          <thead>
            <tr className="border-b border-slate-300 text-[10px] text-slate-600 uppercase text-center bg-slate-50">
              <th rowSpan={2} className="py-2 px-2 text-left border-r border-slate-200">Código</th>
              <th rowSpan={2} className="py-2 px-4 text-left border-r border-slate-200">Cuenta Contable</th>
              <th colSpan={2} className="py-1 px-2 border-b border-r border-slate-200">Sumas</th>
              <th colSpan={2} className="py-1 px-2 border-b border-r border-slate-200">Saldos</th>
              <th colSpan={2} className="py-1 px-2 border-b border-r border-slate-200">Inventario</th>
              <th colSpan={2} className="py-1 px-2 border-b border-slate-200">Resultados</th>
            </tr>
            <tr className="border-b border-slate-300 text-[10px] text-slate-500 uppercase text-right bg-slate-50">
              <th className="py-1 px-2 border-r border-slate-200">Débito</th>
              <th className="py-1 px-2 border-r border-slate-200">Crédito</th>
              <th className="py-1 px-2 border-r border-slate-200">Deudor</th>
              <th className="py-1 px-2 border-r border-slate-200">Acreedor</th>
              <th className="py-1 px-2 border-r border-slate-200">Activo</th>
              <th className="py-1 px-2 border-r border-slate-200">Pasivo</th>
              <th className="py-1 px-2 border-r border-slate-200">Pérdida</th>
              <th className="py-1 px-2">Ganancia</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-xs">
            {rows.length > 0 ? rows.map((row) => (
              <tr key={row.code} className="font-mono">
                <td className="py-1.5 px-2 font-bold text-slate-700 font-sans border-r border-slate-200">{row.code}</td>
                <td className="py-1.5 px-4 font-sans text-slate-800 border-r border-slate-200">{row.name}</td>
                <td className="py-1.5 px-2 text-right border-r border-slate-200">{format0OrDash(row.debit)}</td>
                <td className="py-1.5 px-2 text-right border-r border-slate-200">{format0OrDash(row.credit)}</td>
                <td className="py-1.5 px-2 text-right border-r border-slate-200">{format0OrDash(Math.max(row.debit - row.credit, 0))}</td>
                <td className="py-1.5 px-2 text-right border-r border-slate-200">{format0OrDash(Math.max(row.credit - row.debit, 0))}</td>
                <td className="py-1.5 px-2 text-right border-r border-slate-200">{format0OrDash(row.asset)}</td>
                <td className="py-1.5 px-2 text-right border-r border-slate-200">{format0OrDash(row.liability)}</td>
                <td className="py-1.5 px-2 text-right border-r border-slate-200">{format0OrDash(row.loss)}</td>
                <td className="py-1.5 px-2 text-right">{format0OrDash(row.profit)}</td>
              </tr>
            )) : (
              <tr>
                <td colSpan={10} className="text-center py-10 text-slate-400 font-sans">
                  No hay registros contables en los asientos para generar el balance de este periodo.
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="border-t-2 border-slate-300 font-bold font-mono text-slate-900 bg-white text-xs">
              <tr className="border-b border-slate-200">
                <td colSpan={2} className="py-2 px-4 text-left font-sans uppercase text-[10px] border-r border-slate-200">Sumas</td>
                <td className="py-2 px-2 text-right border-r border-slate-200">{format0(figures.sumSd)}</td>
                <td className="py-2 px-2 text-right border-r border-slate-200">{format0(figures.sumSc)}</td>
                <td className="py-2 px-2 text-right border-r border-slate-200">{format0(figures.sumBd)}</td>
                <td className="py-2 px-2 text-right border-r border-slate-200">{format0(figures.sumBc)}</td>
                <td className="py-2 px-2 text-right border-r border-slate-200">{format0(figures.sumAct)}</td>
                <td className="py-2 px-2 text-right border-r border-slate-200">{format0(figures.sumPas)}</td>
                <td className="py-2 px-2 text-right border-r border-slate-200">{format0(figures.sumPer)}</td>
                <td className="py-2 px-2 text-right">{format0(figures.sumGan)}</td>
              </tr>
              <tr className="border-b border-slate-200">
                <td colSpan={2} className="py-2 px-4 text-left font-sans uppercase text-[10px] border-r border-slate-200">
                  Resultado del Ejercicio ({figures.sumGan > figures.sumPer ? 'Utilidad' : 'Pérdida'})
                </td>
                <td colSpan={4} className="border-r border-slate-200" />
                <td className="py-2 px-2 text-right border-r border-slate-200">{format0OrDash(figures.resActivo)}</td>
                <td className="py-2 px-2 text-right border-r border-slate-200">{format0OrDash(figures.resPasivo)}</td>
                <td className="py-2 px-2 text-right border-r border-slate-200">{format0OrDash(figures.resPerdida)}</td>
                <td className="py-2 px-2 text-right">{format0OrDash(figures.resGanancia)}</td>
              </tr>
              <tr className="border-t border-slate-300">
                <td colSpan={2} className="py-2.5 px-4 text-left font-sans uppercase text-[10px] border-r border-slate-300">Sumas Iguales</td>
                <td className="py-2.5 px-2 text-right border-r border-slate-300">{format0(figures.sumSd)}</td>
                <td className="py-2.5 px-2 text-right border-r border-slate-300">{format0(figures.sumSc)}</td>
                <td className="py-2.5 px-2 text-right border-r border-slate-300">{format0(figures.sumBd)}</td>
                <td className="py-2.5 px-2 text-right border-r border-slate-300">{format0(figures.sumBc)}</td>
                <td className="py-2.5 px-2 text-right border-r border-slate-300 font-extrabold">{format0(figures.totalInvActivo)}</td>
                <td className="py-2.5 px-2 text-right border-r border-slate-300 font-extrabold">{format0(figures.totalInvPasivo)}</td>
                <td className="py-2.5 px-2 text-right border-r border-slate-300 font-extrabold">{format0(figures.totalResPerdida)}</td>
                <td className="py-2.5 px-2 text-right font-extrabold">{format0(figures.totalResGanancia)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {withArt100 && (
        <p className="mt-4 text-xs text-slate-600">
          Art. 100 del Código Tributario, los antecedentes fueron presentados ante mí como fidedignos.
        </p>
      )}
    </div>
  );
}
