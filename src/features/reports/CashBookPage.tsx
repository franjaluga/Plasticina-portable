import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AccountPicker,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  Field,
} from '../../components';
import type { DataTableColumn } from '../../components';
import { currentYear, date, money, monthName } from '../../lib/format';
import {
  DEFAULT_CASH_ACCOUNT_CODES,
  accountsFor,
  activeOwner,
  cashBook,
} from '../../lib/selectors';
import type { CashBookControlRow, CashBookMovement } from '../../lib/selectors';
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

const statusClass: Record<string, string> = {
  Conciliado: 'bg-emerald-100 text-emerald-700',
  Parcial: 'bg-amber-100 text-amber-700',
  Pendiente: 'bg-red-100 text-red-700',
};

export function CashBookPage() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [pendingCode, setPendingCode] = useState('');
  const [baseDrafts, setBaseDrafts] = useState<Record<number, string>>({});
  const [savingEntry, setSavingEntry] = useState<number | null>(null);

  const year = Number(searchParams.get('year')) || snapshot?.settings.workingYear || currentYear();
  const month = Number(searchParams.get('month')) || Number(new Date().toISOString().slice(5, 7));

  const owner = snapshot ? activeOwner(snapshot) : null;
  const configured = useMemo<string[]>(() => {
    if (!snapshot) return DEFAULT_CASH_ACCOUNT_CODES;
    return Array.isArray(snapshot.settings.cashAccountCodes)
      ? snapshot.settings.cashAccountCodes
      : DEFAULT_CASH_ACCOUNT_CODES;
  }, [snapshot]);
  const accounts = useMemo(() => (snapshot ? accountsFor(snapshot) : []), [snapshot]);
  const report = useMemo(
    () => (snapshot ? cashBook(snapshot, year, month) : null),
    [snapshot, year, month],
  );

  if (!snapshot || !report) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const accountName = (code: string) =>
    accounts.find((account) => account.code === code)?.name ?? 'Cuenta no encontrada';

  const saveCodes = (codes: string[]) => {
    void run('setCashAccounts', { codes }).catch(() => {});
  };

  const addAccount = () => {
    const code = pendingCode.trim();
    if (!code) {
      flash('error', 'Selecciona una cuenta para agregar.');
      return;
    }
    if (!accounts.some((account) => account.code === code)) {
      flash('error', `La cuenta ${code} no existe para la empresa activa.`);
      return;
    }
    if (configured.includes(code)) {
      flash('info', 'La cuenta ya está enlazada al Libro de Caja.');
      return;
    }
    saveCodes([...configured, code]);
    setPendingCode('');
  };

  const removeAccount = (code: string) => {
    saveCodes(configured.filter((item) => item !== code));
  };

  const handleDownload = () => {
    void run('exportCsv', { kind: 'cash-book', params: { year, month } })
      .then((text) => {
        downloadCsv(text, `libro-caja-14d-${year}-${String(month).padStart(2, '0')}.csv`);
        flash('success', 'CSV del Libro de Caja generado correctamente.');
      })
      .catch(() => {});
  };

  const goBack = () => navigate('/reports/cash-book/context');
  const csvHref = `/reports/cash-book/export-csv?year=${year}&month=${month}`;
  const undeterminedCount = report.movements.filter((row) => row.taxBaseUndetermined).length;

  const saveTaxBase = (row: CashBookMovement, raw: string) => {
    const text = raw.trim();
    const value = text === '' ? null : Number(text.replace(',', '.'));
    if (value !== null && !Number.isFinite(value)) {
      flash('error', 'Ingresa un monto numérico válido para la base imponible.');
      return;
    }
    setSavingEntry(row.entryId);
    void run('setCashBookTaxBase', { entryId: row.entryId, taxBase: value })
      .then(() => {
        flash('success', 'Base imponible guardada.');
        setBaseDrafts((current) => {
          const next = { ...current };
          delete next[row.entryId];
          return next;
        });
      })
      .catch(() => {})
      .finally(() => setSavingEntry(null));
  };

  const movementColumns: DataTableColumn<CashBookMovement>[] = [
    { key: 'correlative', label: 'N°' },
    {
      key: 'operationType',
      label: 'Tipo',
      render: (row) => (row.operationType === 1 ? '1 · Venta' : '2 · Compra'),
    },
    { key: 'documentTypeName', label: 'Tipo Documento' },
    { key: 'documentNumber', label: 'N° Documento' },
    { key: 'rut', label: 'RUT Emisor' },
    { key: 'date', label: 'Fecha', render: (row) => date(row.date) },
    { key: 'glosa', label: 'Glosa' },
    {
      key: 'flowTotal',
      label: 'Monto Flujo',
      className: 'text-right',
      render: (row) => (
        <span className={row.flowTotal < 0 ? 'text-red-600' : 'text-emerald-600'}>
          {money(row.flowTotal)}
        </span>
      ),
    },
    {
      key: 'taxBase',
      label: 'Base Imponible',
      className: 'text-right',
      render: (row) => {
        if (row.source !== 'asiento') return money(row.taxBase);
        const draft = baseDrafts[row.entryId]
          ?? (row.taxBaseOverride === null ? '' : String(row.taxBaseOverride));
        return (
          <div className="flex items-center justify-end gap-1">
            <input
              type="number"
              step="0.01"
              aria-label={`Base imponible movimiento ${row.correlative}`}
              title={`Cuenta de efectivo ${row.accountCode}`}
              value={draft}
              placeholder="Sin determinar"
              onChange={(event) => {
                const value = event.currentTarget.value;
                setBaseDrafts((current) => ({ ...current, [row.entryId]: value }));
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') saveTaxBase(row, draft);
              }}
              className="w-28 rounded border border-slate-300 px-2 py-1 text-right font-mono text-xs"
            />
            <button
              type="button"
              disabled={busy || savingEntry === row.entryId}
              onClick={() => saveTaxBase(row, draft)}
              aria-label={`Guardar base imponible movimiento ${row.correlative}`}
              title="Guardar base imponible"
              className="rounded bg-indigo-600 px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
            >
              Guardar
            </button>
            {row.taxBaseOverride !== null && (
              <button
                type="button"
                disabled={busy || savingEntry === row.entryId}
                onClick={() => saveTaxBase(row, '')}
                aria-label={`Quitar base imponible movimiento ${row.correlative}`}
                title="Quitar definición y volver a sin determinar"
                className="rounded border border-amber-300 bg-white px-2 py-1 text-[11px] font-semibold text-amber-700 transition hover:bg-amber-50 disabled:opacity-60"
              >
                Quitar
              </button>
            )}
          </div>
        );
      },
    },
  ];

  const controlColumns: DataTableColumn<CashBookControlRow>[] = [
    { key: 'registro', label: 'Registro' },
    { key: 'documentTypeName', label: 'Tipo Documento' },
    { key: 'rut', label: 'RUT' },
    { key: 'entityName', label: 'Razón Social' },
    { key: 'folio', label: 'Folio' },
    { key: 'total', label: 'Total Facturado', className: 'text-right', render: (row) => money(row.total) },
    { key: 'paid', label: 'Cobros/Pagos', className: 'text-right', render: (row) => money(row.paid) },
    { key: 'balance', label: 'Saldo Pendiente', className: 'text-right', render: (row) => money(row.balance) },
    {
      key: 'status',
      label: 'Estado',
      render: (row) => (
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${statusClass[row.status]}`}>
          {row.status}
        </span>
      ),
    },
  ];

  const summaryValues = [
    { label: 'Total Monto Flujo de Ingresos', value: report.totals.inflow, group: false },
    { label: 'Total Monto Flujo de Egresos', value: report.totals.outflow, group: false },
    { label: 'Saldo Flujo de Caja', value: report.totals.flowBalance, group: false },
    { label: 'Ingresos', value: report.totals.taxableInflow, group: true },
    { label: 'Egresos', value: report.totals.taxableOutflow, group: false },
    { label: 'Resultado Neto', value: report.totals.taxableResult, group: false },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-300 pb-4 mb-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">Libro de Caja 14D</h1>
            <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-amber-700">
              Prototipo (en desarrollo)
            </span>
          </div>
          <div className="mt-1 space-y-0.5 text-xs text-slate-600">
            <p><span className="font-bold text-slate-900">Empresa:</span> {owner?.name ?? 'Sin Empresa'}</p>
            <p><span className="font-bold text-slate-900">RUT:</span> {owner?.rut ?? 'N/A'}</p>
            <p><span className="font-bold text-slate-900">Periodo:</span> {monthName(month)} {year}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={csvHref}
            className="inline-flex items-center text-xs font-semibold bg-green-600 text-white px-3 py-2 rounded-lg shadow-sm hover:bg-green-700 transition"
          >
            Exportar CSV
          </Link>
          <button
            type="button"
            disabled={busy}
            onClick={handleDownload}
            className="inline-flex items-center text-xs font-semibold bg-white text-slate-700 border border-slate-300 px-3 py-2 rounded-lg hover:bg-slate-50 transition"
          >
            Descargar CSV
          </button>
          <button
            type="button"
            onClick={goBack}
            className="text-xs font-semibold bg-slate-100 text-slate-700 px-3 py-2 rounded-lg hover:bg-slate-200 transition"
          >
            ← Volver
          </button>
        </div>
      </div>

      <Card className="mb-6">
        <CardHeader title="Cuentas de efectivo" />
        <CardBody>
          <p className="mb-3 text-xs text-slate-500">
            El reporte incluye los pagos y cobros registrados en estas cuentas. La configuración se
            guarda por empresa.
          </p>
          {configured.length === 0 ? (
            <p className="mb-3 text-xs font-semibold text-amber-700">
              No hay cuentas enlazadas. El Libro de Caja no mostrará movimientos hasta agregar al menos una.
            </p>
          ) : (
            <ul className="mb-4 divide-y divide-slate-200 rounded-lg border border-slate-200">
              {configured.map((code) => (
                <li key={code} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                  <span>
                    <span className="font-mono font-semibold text-slate-800">{code}</span>
                    <span className="ml-2 text-slate-600">{accountName(code)}</span>
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => removeAccount(code)}
                    className="rounded-lg border border-red-200 bg-white px-2.5 py-1 font-semibold text-red-600 transition hover:bg-red-50"
                  >
                    Quitar
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Agregar cuenta" className="mb-0 min-w-[16rem] flex-1">
              <AccountPicker
                name="cashAccount"
                value={pendingCode}
                accounts={accounts}
                ownerId={owner?.id}
                required={false}
                placeholder="Código o nombre de cuenta"
                onValueChange={setPendingCode}
                onError={(message) => flash('error', message)}
              />
            </Field>
            <button
              type="button"
              disabled={busy}
              onClick={addAccount}
              className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              Agregar
            </button>
          </div>
        </CardBody>
      </Card>

      <div className="mb-1 flex items-center justify-between">
        <h2 className="text-sm font-bold text-slate-800">Movimientos del periodo</h2>
        <span className="flex items-center gap-2 text-xs text-slate-500">
          {report.movements.length} movimiento(s)
          {undeterminedCount > 0 && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-700">
              {undeterminedCount} sin base determinada
            </span>
          )}
        </span>
      </div>
      <p className="mb-3 text-xs text-slate-500">
        Las filas en ámbar son asientos sin base imponible determinada. Define el monto con signo
        (ingresos positivos, egresos negativos) para el libro 14D; vacío vuelve a dejarlo sin determinar.
      </p>
      <DataTable
        className="mb-6"
        columns={movementColumns}
        rows={report.movements}
        keyOf={(row) => row.correlative}
        rowClassName={(row) => (row.taxBaseUndetermined ? 'bg-amber-50' : '')}
        emptyMessage="No hay cobros ni pagos registrados en las cuentas de efectivo para el periodo."
      />

      <div className="mb-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full table-fixed text-left text-xs">
          <colgroup>
            <col className="w-1/6" />
            <col className="w-1/6" />
            <col className="w-1/6" />
            <col className="w-1/6" />
            <col className="w-1/6" />
            <col className="w-1/6" />
          </colgroup>
          <tbody className="divide-y divide-slate-100">
            <tr className="bg-slate-200">
              <td colSpan={6} className="px-4 py-3 font-bold uppercase tracking-wide text-slate-900">
                Saldos totales y Libro de Caja
              </td>
            </tr>
            <tr className="bg-slate-50">
              <td colSpan={3} className="px-4 py-2 font-semibold text-slate-800">
                Flujo de Ingreso y Egreso
              </td>
              <td colSpan={3} className="border-l border-slate-200 px-4 py-2 font-semibold text-slate-800">
                Montos que afectan a la Base Imponible
              </td>
            </tr>
            <tr className="bg-gray-800 text-[11px] font-bold uppercase tracking-wider text-white">
              <th className="px-4 py-2 text-right">Total Monto Flujo de Ingresos</th>
              <th className="px-4 py-2 text-right">Total Monto Flujo de Egresos</th>
              <th className="px-4 py-2 text-right">Saldo Flujo de Caja</th>
              <th className="border-l border-slate-600 px-4 py-2 text-right">Ingresos</th>
              <th className="px-4 py-2 text-right">Egresos</th>
              <th className="px-4 py-2 text-right">Resultado Neto</th>
            </tr>
            <tr>
              {summaryValues.map((item) => (
                <td
                  key={item.label}
                  className={`px-4 py-3 text-right font-mono font-semibold ${
                    item.group ? 'border-l border-slate-200' : ''
                  } ${item.value < 0 ? 'text-red-600' : 'text-slate-800'}`}
                >
                  {money(item.value)}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <details className="mb-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <summary className="cursor-pointer select-none px-4 py-3 text-sm font-bold text-slate-800">
          Control de documentos ({report.control.length})
        </summary>
        <div className="border-t border-slate-200 p-4">
          <p className="mb-3 text-xs text-slate-500">
            Estado de pago acumulado de los documentos con movimientos en el periodo (todas las cuentas registradas).
          </p>
          <DataTable
            columns={controlColumns}
            rows={report.control}
            keyOf={(row) => `${row.registro}-${row.folio}`}
            emptyMessage="No hay documentos con movimientos en las cuentas de efectivo para el periodo."
          />
        </div>
      </details>
    </div>
  );
}
