import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { DataTable, Field, PageHeader, Select, inputClass } from '../../components';
import type { DataTableColumn, SelectOption } from '../../components';
import { date, monthBounds, number, today } from '../../lib/format';
import { accountsFor, ledgerRows } from '../../lib/selectors';
import type { LedgerRow } from '../../lib/selectors';
import { exportPdfReport } from '../../lib/pdfReport';
import { useApp } from '../../state/AppContext';

export function LedgerPage() {
  const { snapshot, run, busy, flash } = useApp();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryAccountCode = searchParams.get('accountCode') ?? '';
  const queryDateFrom = searchParams.get('date_from') ?? searchParams.get('dateFrom') ?? '';
  const queryDateTo = searchParams.get('date_to') ?? searchParams.get('dateTo') ?? '';
  const queryYear = searchParams.get('year');
  const queryMonth = searchParams.get('month');
  const legacyBounds = queryYear && queryMonth
    ? monthBounds(`${queryYear}-${queryMonth.padStart(2, '0')}-01`)
    : null;
  const defaultBounds = monthBounds(today());
  const urlDateFrom = queryDateFrom || legacyBounds?.from || defaultBounds.from;
  const urlDateTo = queryDateTo || legacyBounds?.to || defaultBounds.to;

  const [form, setForm] = useState({
    dateFrom: urlDateFrom,
    dateTo: urlDateTo,
    accountCode: queryAccountCode,
  });

  useEffect(() => {
    setForm({ dateFrom: urlDateFrom, dateTo: urlDateTo, accountCode: queryAccountCode });
  }, [urlDateFrom, urlDateTo, queryAccountCode]);

  if (!snapshot) return <p className="p-8 text-sm text-slate-500">Cargando…</p>;

  const rows = ledgerRows(snapshot, form.dateFrom, form.dateTo, form.accountCode || undefined);
  const accountOptions: SelectOption[] = [
    { value: '', label: '-- Todas las cuentas --' },
    ...accountsFor(snapshot).map((account) => ({
      value: account.code,
      label: `${account.code} - ${account.name}`,
    })),
  ];
  const totalDebit = rows.reduce((sum, row) => sum + row.debit, 0);
  const totalCredit = rows.reduce((sum, row) => sum + row.credit, 0);
  const balance = rows.length > 0 ? rows[rows.length - 1].balance : 0;

  const columns: DataTableColumn<LedgerRow>[] = [
    {
      key: 'entryNumber',
      label: 'N° Asiento',
      render: (row) => (
        <Link to={`/accounting/journals/${row.journalId}/detail`} className="font-bold text-indigo-600 hover:underline">
          {row.entryNumber}
        </Link>
      ),
    },
    { key: 'date', label: 'Fecha', render: (row) => date(row.date) },
    { key: 'accountCode', label: 'Cuenta', className: 'font-mono font-semibold' },
    { key: 'accountName', label: 'Nombre Cuenta' },
    { key: 'description', label: 'Glosa', render: (row) => row.description || 'Sin glosa' },
    { key: 'debit', label: 'Debe', className: 'text-right font-mono', render: (row) => number(row.debit, 0) },
    { key: 'credit', label: 'Haber', className: 'text-right font-mono', render: (row) => number(row.credit, 0) },
    { key: 'balance', label: 'Saldo', className: 'text-right font-mono font-bold', render: (row) => number(row.balance, 0) },
  ];

  const rangoValido = () => {
    if (!form.dateFrom || !form.dateTo) {
      flash('error', 'Debes seleccionar fecha de inicio y término.');
      return false;
    }
    if (form.dateFrom > form.dateTo) {
      flash('error', 'La fecha de inicio no puede ser mayor que la fecha de término.');
      return false;
    }
    return true;
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!rangoValido()) return;
    const params = new URLSearchParams({
      date_from: form.dateFrom,
      date_to: form.dateTo,
    });
    if (form.accountCode) params.set('accountCode', form.accountCode);
    flash('info', 'Filtros aplicados al libro mayor.');
    navigate(`/accounting/ledger?${params.toString()}`);
  };

  const handleDownloadPdf = () => {
    if (!rangoValido()) return;
    void exportPdfReport(run, flash, {
      kind: 'ledger',
      params: { date_from: form.dateFrom, date_to: form.dateTo, accountCode: form.accountCode || undefined },
      filename: `libro-${form.dateFrom}-${form.dateTo}.pdf`,
      title: `Libro Mayor - ${date(form.dateFrom)} al ${date(form.dateTo)}`,
      showGeneratedDate: false,
      successMessage: 'PDF del libro mayor generado correctamente.',
      amountColumns: [4, 5, 6],
    }).catch(() => {});
  };

  const refresh = () => {
    flash('info', 'Actualizando datos…');
    void run('getSnapshot').catch(() => {});
  };

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <PageHeader
        title={`Libro Mayor - Cuenta: ${form.accountCode || 'Todas'}`}
        subtitle={`Periodo ${date(form.dateFrom)} al ${date(form.dateTo)}`}
        backHref="/reports/analytics"
        backLabel="Volver"
        actions={
          <>
            <button
              type="button"
              disabled={busy}
              onClick={refresh}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
            >
              {busy ? 'Actualizando…' : 'Actualizar'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDownloadPdf}
              className="inline-flex items-center px-3 py-2 text-xs font-semibold text-white bg-indigo-600 border border-transparent rounded-lg transition hover:bg-indigo-700 disabled:opacity-60"
            >
              Exportar PDF
            </button>
          </>
        }
      />

      <form
        onSubmit={submit}
        className="mb-6 grid grid-cols-1 gap-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm sm:grid-cols-3"
      >
        <Field label="Fecha de inicio" required htmlFor="libro-date-from">
          <input
            id="libro-date-from"
            type="date"
            value={form.dateFrom}
            onChange={(event) => setForm((current) => ({ ...current, dateFrom: event.target.value }))}
            className={inputClass}
            required
          />
        </Field>
        <Field label="Fecha de término" required htmlFor="libro-date-to">
          <input
            id="libro-date-to"
            type="date"
            value={form.dateTo}
            onChange={(event) => setForm((current) => ({ ...current, dateTo: event.target.value }))}
            className={inputClass}
            required
          />
        </Field>
        <Field label="Cuenta contable" htmlFor="libro-account">
          <Select
            name="accountCode"
            options={accountOptions}
            value={form.accountCode}
            required={false}
            placeholder="-- Todas las cuentas --"
            className="w-full"
            onValueChange={(value) => setForm((current) => ({ ...current, accountCode: value }))}
          />
        </Field>
        <div className="flex items-end">
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-700"
          >
            {busy ? 'Consultando…' : 'Consultar →'}
          </button>
        </div>
      </form>

      <DataTable
        columns={columns}
        rows={rows}
        keyOf={(row) => row.entryId}
        emptyMessage="No se encontraron movimientos para esta cuenta en el periodo seleccionado."
      />
      {rows.length > 0 && (
        <div className="flex justify-end gap-8 rounded-lg border-t-2 border-slate-800 bg-white px-4 py-3 text-xs font-bold text-slate-800">
          <span>TOTALES:</span>
          <span className="font-mono">Debe {number(totalDebit, 0)}</span>
          <span className="font-mono">Haber {number(totalCredit, 0)}</span>
          <span className="font-mono">Saldo {number(balance, 0)}</span>
        </div>
      )}
    </div>
  );
}
