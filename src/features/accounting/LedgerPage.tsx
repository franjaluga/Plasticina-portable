import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { DataTable, Field, NumberField, PageHeader, Select } from '../../components';
import type { DataTableColumn, SelectOption } from '../../components';
import { currentYear, date, number } from '../../lib/format';
import { accountsFor, ledgerRows } from '../../lib/selectors';
import type { LedgerRow } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

export function LedgerPage() {
  const { snapshot, run, busy, flash } = useApp();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryYear = searchParams.get('year');
  const queryMonth = searchParams.get('month');
  const queryAccountCode = searchParams.get('accountCode') ?? '';
  const effectiveYear = queryYear ? Number(queryYear) : snapshot?.settings.workingYear ?? currentYear();
  const effectiveMonth = queryMonth ? Number(queryMonth) : new Date().getMonth() + 1;
  const [form, setForm] = useState({
    year: effectiveYear,
    month: effectiveMonth,
    accountCode: queryAccountCode,
  });

  useEffect(() => {
    setForm({ year: effectiveYear, month: effectiveMonth, accountCode: queryAccountCode });
  }, [effectiveYear, effectiveMonth, queryAccountCode]);

  if (!snapshot) return <p className="p-8 text-sm text-slate-500">Cargando…</p>;

  const rows = ledgerRows(snapshot, form.year, form.month, form.accountCode || undefined);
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

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const params = new URLSearchParams();
    params.set('year', String(form.year));
    params.set('month', String(form.month));
    if (form.accountCode) params.set('accountCode', form.accountCode);
    flash('info', 'Filtros aplicados al libro mayor.');
    navigate(`/accounting/ledger?${params.toString()}`);
  };

  const refresh = () => {
    flash('info', 'Actualizando datos…');
    void run('getSnapshot').catch(() => {});
  };

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <PageHeader
        title={`Libro Mayor - Cuenta: ${form.accountCode || 'Todas'}`}
        subtitle={`Periodo: ${String(form.month).padStart(2, '0')} / ${form.year}`}
        backHref="/reports/analytics"
        backLabel="Volver"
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

      <form
        onSubmit={submit}
        className="mb-6 grid grid-cols-1 gap-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm sm:grid-cols-4"
      >
        <Field label="Año" required htmlFor="libro-year">
          <NumberField
            id="libro-year"
            name="year"
            value={form.year}
            min={snapshot.settings.workingYear}
            onValueChange={(value) => setForm((current) => ({ ...current, year: value }))}
            required
          />
        </Field>
        <Field label="Mes" required htmlFor="libro-month">
          <NumberField
            id="libro-month"
            name="month"
            value={form.month}
            min={1}
            max={12}
            onValueChange={(value) => setForm((current) => ({ ...current, month: value }))}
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
            {busy ? 'Filtrando…' : 'Consultar →'}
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
