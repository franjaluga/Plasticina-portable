import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { DataTable, NumberField, PageHeader, Select, inputClass } from '../../components';
import type { DataTableColumn, SelectOption } from '../../components';
import { date, money, today } from '../../lib/format';
import { accountsFor, activeOwner, paymentsPending } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import type { Journal } from '../../types/api';

type PendingRow = ReturnType<typeof paymentsPending>[number];

interface PaymentForm {
  bankAccountCode: string;
  amount: number;
  date: string;
}

export function PaymentsIndexPage() {
  const { snapshot, run, busy, flash } = useApp();
  const [forms, setForms] = useState<Record<number, PaymentForm>>({});

  useEffect(() => {
    if (!snapshot) return;
    const allAccounts = accountsFor(snapshot);
    const cashCodes = Array.isArray(snapshot.settings.cashAccountCodes) ? snapshot.settings.cashAccountCodes : [];
    const defaultAccount = cashCodes.find((code) => allAccounts.some((account) => account.code === code))
      ?? allAccounts[0]?.code ?? '';
    setForms((current) => {
      const next: Record<number, PaymentForm> = {};
      paymentsPending(snapshot).forEach((row) => {
        const previous = current[row.id];
        next[row.id] = previous
          ? { ...previous, amount: Math.min(previous.amount, row.balance) }
          : { bankAccountCode: defaultAccount, amount: row.balance, date: today() };
      });
      return next;
    });
  }, [snapshot]);

  if (!snapshot) return <p className="p-8 text-sm text-slate-500">Cargando…</p>;

  const owner = activeOwner(snapshot);
  const accounts = accountsFor(snapshot);
  const accountOptions: SelectOption[] = accounts.map((account) => ({
    value: account.code,
    label: `${account.code} - ${account.name}`,
  }));
  const pendingRows = paymentsPending(snapshot);
  const paymentJournals = snapshot.journals
    .filter((journal) => journal.refDocPayed !== null && owner !== null && journal.ownerId === owner.id)
    .sort((left, right) => right.id - left.id);

  const formFor = (row: PendingRow): PaymentForm =>
    forms[row.id] ?? { bankAccountCode: accounts[0]?.code ?? '', amount: row.balance, date: today() };

  const updateForm = (row: PendingRow, patch: Partial<PaymentForm>) => {
    const next = { ...(forms[row.id] ?? formFor(row)), ...patch };
    setForms((current) => ({ ...current, [row.id]: next }));
  };

  const submitPayment = (event: FormEvent<HTMLFormElement>, row: PendingRow) => {
    event.preventDefault();
    const form = formFor(row);
    if (!form.bankAccountCode) {
      flash('error', 'Seleccione una cuenta bancaria.');
      return;
    }
    if (!Number.isInteger(form.amount) || form.amount <= 0) {
      flash('error', 'El monto debe ser un entero en pesos mayor a cero.');
      return;
    }
    if (form.amount > row.balance) {
      flash('error', `El monto supera el saldo pendiente (${row.balance}).`);
      return;
    }
    void run('recordPayment', {
      documentId: row.id,
      bankAccountCode: form.bankAccountCode,
      amount: form.amount,
      date: form.date,
    }).catch(() => {});
  };

  const columns: DataTableColumn<PendingRow>[] = [
    {
      key: 'typeVc',
      label: 'Tipo (C/V)',
      render: (row) => (
        <span
          className={`rounded px-2 py-1 text-xs font-bold ${
            row.typeVc === 'V' ? 'bg-indigo-100 text-indigo-700' : 'bg-purple-100 text-purple-700'
          }`}
        >
          {row.typeVc === 'V' ? 'Venta' : 'Compra'}
        </span>
      ),
    },
    { key: 'folio', label: 'Folio', render: (row) => `#${row.folio}` },
    { key: 'date', label: 'Fecha', render: (row) => date(row.date) },
    { key: 'entityRut', label: 'Entidad', render: (row) => row.entityRut || '-' },
    { key: 'total', label: 'Total Documento', className: 'text-right font-mono', render: (row) => money(row.total) },
    {
      key: 'paid',
      label: 'Pagado / Cobrado',
      className: 'text-right font-mono text-emerald-600',
      render: (row) => money(row.paid),
    },
    {
      key: 'balance',
      label: 'Saldo Pendiente',
      className: 'text-right font-mono font-bold text-rose-600',
      render: (row) => money(row.balance),
    },
    {
      key: 'actions',
      label: 'Acción de Pago / Cobro',
      render: (row) => {
        const form = formFor(row);
        return (
          <form
            onSubmit={(event) => submitPayment(event, row)}
            className="flex flex-wrap items-center justify-end gap-2"
          >
            <input
              type="date"
              name="date"
              aria-label={`Fecha de pago del folio ${row.folio}`}
              value={form.date}
              onChange={(event) => updateForm(row, { date: event.currentTarget.value })}
              className={`${inputClass} w-32`}
              required
            />
            <NumberField
              name="amount"
              aria-label={`Monto del folio ${row.folio}`}
              value={form.amount}
              min={0}
              max={row.balance}
              step="1"
              onValueChange={(value) => updateForm(row, { amount: value })}
              className="w-24 text-right"
              required
            />
            <Select
              name="bankAccountCode"
              options={accountOptions}
              value={form.bankAccountCode}
              required={false}
              placeholder="Cuenta bancaria"
              className="w-44"
              onValueChange={(value) => updateForm(row, { bankAccountCode: value })}
            />
            <button
              type="submit"
              disabled={busy}
              className="whitespace-nowrap rounded bg-emerald-600 px-3 py-1 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
            >
              {row.typeVc === 'V' ? 'Cobrar' : 'Pagar'}
            </button>
          </form>
        );
      },
    },
  ];

  const paymentColumns: DataTableColumn<Journal>[] = [
    {
      key: 'entryNumber',
      label: 'N° Asiento',
      render: (journal) => (
        <Link to={`/accounting/journals/${journal.id}/detail`} className="font-bold text-indigo-600 hover:underline">
          {journal.entryNumber}
        </Link>
      ),
    },
    { key: 'date', label: 'Fecha', render: (journal) => date(journal.date) },
    {
      key: 'document',
      label: 'Documento Pagado',
      render: (journal) => {
        const document = snapshot.documents.find((item) => item.id === journal.refDocPayed);
        return document ? `Folio ${document.folio}` : '-';
      },
    },
    {
      key: 'description',
      label: 'Glosa / Descripción',
      render: (journal) => journal.description || 'Asiento de pago',
    },
    { key: 'totalDebit', label: 'Debe', className: 'text-right font-mono', render: (journal) => money(journal.totalDebit) },
    { key: 'totalCredit', label: 'Haber', className: 'text-right font-mono', render: (journal) => money(journal.totalCredit) },
  ];

  const refresh = () => {
    flash('info', 'Actualizando datos…');
    void run('getSnapshot').catch(() => {});
  };

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <PageHeader
        title="Gestión de Cobros y Pagos (Pendientes)"
        subtitle={`Empresa: ${owner?.name ?? 'Sin empresa activa'}`}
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
            <Link
              to="/reports/analytics"
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
            >
              ← Volver
            </Link>
          </>
        }
      />

      <DataTable
        columns={columns}
        rows={pendingRows}
        keyOf={(row) => row.id}
        emptyMessage="No hay documentos con saldos pendientes de pago o cobro en este periodo."
      />

      <h2 className="mb-3 mt-8 text-sm font-bold uppercase tracking-wider text-slate-700">
        Asientos de pagos y cobros registrados
      </h2>
      <DataTable
        columns={paymentColumns}
        rows={paymentJournals}
        keyOf={(journal) => journal.id}
        emptyMessage="Todavía no se han registrado pagos o cobros."
      />
    </div>
  );
}
