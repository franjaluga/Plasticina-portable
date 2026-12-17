import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardBody, CardHeader, DataTable, Field, NumberField, PageHeader, Select, inputClass } from '../../components';
import type { DataTableColumn, SelectOption } from '../../components';
import { date, money, today } from '../../lib/format';
import { accountsFor, activeOwner, paymentsPending } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

type PendingRow = ReturnType<typeof paymentsPending>[number];

interface PaymentForm {
  bankAccountCode: string;
  amount: number;
  date: string;
}

export function PaymentsIndexPage() {
  const { snapshot, run, busy, flash } = useApp();
  const [forms, setForms] = useState<Record<number, PaymentForm>>({});
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [batchDate, setBatchDate] = useState(() => today());
  const [batchAccount, setBatchAccount] = useState('');
  const [batchErrors, setBatchErrors] = useState<Record<number, string>>({});

  useEffect(() => {
    if (!snapshot) return;
    const allAccounts = accountsFor(snapshot);
    const cashCodes = Array.isArray(snapshot.settings.cashAccountCodes) ? snapshot.settings.cashAccountCodes : [];
    const defaultAccount = cashCodes.find((code) => allAccounts.some((account) => account.code === code))
      ?? allAccounts[0]?.code ?? '';
    setBatchAccount((current) => current || defaultAccount);
    const pendingIds = paymentsPending(snapshot).map((row) => row.id);
    setSelectedIds((current) => current.filter((id) => pendingIds.includes(id)));
    setBatchErrors((current) => Object.fromEntries(
      Object.entries(current).filter(([id]) => pendingIds.includes(Number(id))),
    ));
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
  const selectedRows = pendingRows.filter((row) => selectedIds.includes(row.id));
  const allSelected = pendingRows.length > 0 && pendingRows.every((row) => selectedIds.includes(row.id));
  const sortFailedFirst = (rows: PendingRow[]) => [...rows].sort((left, right) => {
    const leftFailed = batchErrors[left.id] ? 0 : 1;
    const rightFailed = batchErrors[right.id] ? 0 : 1;
    return leftFailed - rightFailed;
  });
  const topRows = sortFailedFirst(pendingRows.filter((row) => !selectedIds.includes(row.id)));
  const batchRows = sortFailedFirst(selectedRows);

  const formFor = (row: PendingRow): PaymentForm =>
    forms[row.id] ?? { bankAccountCode: accounts[0]?.code ?? '', amount: row.balance, date: today() };

  const updateForm = (row: PendingRow, patch: Partial<PaymentForm>) => {
    const next = { ...(forms[row.id] ?? formFor(row)), ...patch };
    setForms((current) => ({ ...current, [row.id]: next }));
  };

  const toggleRow = (id: number) => {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };

  const toggleAll = () => {
    setSelectedIds(allSelected ? [] : pendingRows.map((row) => row.id));
  };

  const batchTotalCobrar = selectedRows
    .filter((row) => row.typeVc === 'V')
    .reduce((sum, row) => sum + formFor(row).amount, 0);
  const batchTotalPagar = selectedRows
    .filter((row) => row.typeVc === 'C')
    .reduce((sum, row) => sum + formFor(row).amount, 0);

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
    }).then(() => {
      setBatchErrors((current) => {
        if (!(row.id in current)) return current;
        const next = { ...current };
        delete next[row.id];
        return next;
      });
    }).catch(() => {});
  };

  const submitBatch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (selectedRows.length === 0) {
      flash('warning', 'Seleccione al menos un documento para registrar el lote.');
      return;
    }
    if (!batchAccount) {
      flash('error', 'Seleccione una cuenta bancaria común para el lote.');
      return;
    }
    if (!batchDate) {
      flash('error', 'Seleccione una fecha común para el lote.');
      return;
    }
    for (const row of selectedRows) {
      const form = formFor(row);
      if (!Number.isInteger(form.amount) || form.amount <= 0) {
        flash('error', `Documento folio ${row.folio}: el monto debe ser un entero en pesos mayor a cero.`);
        return;
      }
      if (form.amount > row.balance) {
        flash('error', `Documento folio ${row.folio}: el monto supera el saldo pendiente (${row.balance}).`);
        return;
      }
    }
    const payments = selectedRows.map((row) => ({ documentId: row.id, amount: formFor(row).amount }));
    void run('batchRecordPayments', {
      payments,
      bankAccountCode: batchAccount,
      date: batchDate,
    }).then(({ result }) => {
      setBatchErrors((current) => {
        const next = { ...current };
        payments.forEach((payment) => {
          delete next[payment.documentId];
        });
        result.errors.forEach(({ id, error }) => {
          next[id] = error;
        });
        return next;
      });
      setSelectedIds(result.errors.map((entry) => entry.id));
      const processed = result.processed.length;
      if (processed === 0) {
        const detail = result.errors[0]?.error ? ` ${result.errors[0].error}` : '';
        flash('error', `No se registró ningún pago/cobro del lote.${detail}`);
      } else if (result.errors.length > 0) {
        flash('warning', `${processed} documento(s) registrados y ${result.errors.length} quedaron pendientes. Revisa el detalle en las filas destacadas.`);
      } else {
        flash('success', `${processed} documento(s) registrados correctamente.`);
      }
    }).catch(() => {});
  };

  const columns: DataTableColumn<PendingRow>[] = [
    {
      key: 'select',
      label: '',
      render: (row) => (
        <input
          type="checkbox"
          name={`selected[${row.id}]`}
          aria-label={`Seleccionar documento ${row.folio}`}
          checked={selectedIds.includes(row.id)}
          onChange={() => toggleRow(row.id)}
        />
      ),
    },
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
    {
      key: 'folio',
      label: 'Folio',
      render: (row) => (
        <>
          <span>#{row.folio}</span>
          {batchErrors[row.id] && (
            <>
              <span className="mt-1 inline-block rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                Falló en lote
              </span>
              <span className="mt-0.5 block text-[11px] font-semibold text-rose-700">
                {batchErrors[row.id]}
              </span>
            </>
          )}
        </>
      ),
    },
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

  const batchColumns: DataTableColumn<PendingRow>[] = [
    {
      key: 'remove',
      label: '',
      render: (row) => (
        <button
          type="button"
          aria-label={`Quitar documento ${row.folio} del lote`}
          title="Quitar del lote"
          onClick={() => toggleRow(row.id)}
          className="rounded border border-rose-300 px-2 py-1 text-xs font-bold text-rose-700 hover:bg-rose-50"
        >
          ✕
        </button>
      ),
    },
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
    {
      key: 'folio',
      label: 'Folio',
      render: (row) => (
        <>
          <span>#{row.folio}</span>
          {batchErrors[row.id] && (
            <>
              <span className="mt-1 inline-block rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                Falló en lote
              </span>
              <span className="mt-0.5 block text-[11px] font-semibold text-rose-700">
                {batchErrors[row.id]}
              </span>
            </>
          )}
        </>
      ),
    },
    { key: 'date', label: 'Fecha', render: (row) => date(row.date) },
    { key: 'entityRut', label: 'Entidad', render: (row) => row.entityRut || '-' },
    {
      key: 'balance',
      label: 'Saldo Pendiente',
      className: 'text-right font-mono font-bold text-rose-600',
      render: (row) => money(row.balance),
    },
    {
      key: 'amount',
      label: 'Valor pago/cobro',
      render: (row) => (
        <NumberField
          name={`batchAmount[${row.id}]`}
          aria-label={`${row.typeVc === 'V' ? 'Valor de cobro' : 'Valor de pago'} del folio ${row.folio}`}
          value={formFor(row).amount}
          min={0}
          max={row.balance}
          step="1"
          onValueChange={(value) => updateForm(row, { amount: value })}
          className="w-28 text-right"
          required
        />
      ),
    },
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

      {pendingRows.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-slate-700">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="selectAll"
              aria-label="Seleccionar todos los documentos"
              checked={allSelected}
              disabled={pendingRows.length === 0}
              onChange={toggleAll}
            />
            Seleccionar todo
          </label>
          <span>{selectedRows.length} seleccionado(s)</span>
        </div>
      )}

      <DataTable
        columns={columns}
        rows={topRows}
        keyOf={(row) => row.id}
        rowClassName={(row) => (batchErrors[row.id] ? 'bg-rose-50' : '')}
        emptyMessage={pendingRows.length > 0
          ? 'Todos los documentos pendientes están en la sección de lote.'
          : 'No hay documentos con saldos pendientes de pago o cobro en este periodo.'}
      />

      {selectedRows.length > 0 && (
        <form onSubmit={submitBatch}>
          <Card className="mt-4">
            <CardHeader title="Cobros y pagos por lote" />
            <CardBody>
              <p className="mb-4 text-xs text-slate-500">
                La fecha y la cuenta bancaria se aplicarán a los {selectedRows.length} documento(s) seleccionado(s).
                Cada documento conserva su valor de pago/cobro editable. Con ✕ el documento vuelve a la lista superior.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Fecha común" htmlFor="batchDate">
                  <input
                    id="batchDate"
                    name="batchDate"
                    type="date"
                    aria-label="Fecha común del lote"
                    value={batchDate}
                    onChange={(event) => setBatchDate(event.currentTarget.value)}
                    className={inputClass}
                    required
                  />
                </Field>
                <Field label="Cuenta bancaria común">
                  <Select
                    name="batchBankAccountCode"
                    options={accountOptions}
                    value={batchAccount}
                    required={false}
                    placeholder="Cuenta bancaria común"
                    onValueChange={setBatchAccount}
                  />
                </Field>
              </div>
              <DataTable
                columns={batchColumns}
                rows={batchRows}
                keyOf={(row) => row.id}
                rowClassName={(row) => (batchErrors[row.id] ? 'bg-rose-50' : '')}
                className="mt-4"
                emptyMessage="No hay documentos en el lote."
              />
              <div className="mt-4 flex flex-wrap gap-4 text-xs font-semibold text-slate-700">
                <span>{selectedRows.length} documento(s)</span>
                {batchTotalCobrar > 0 && <span className="text-emerald-700">A cobrar: {money(batchTotalCobrar)}</span>}
                {batchTotalPagar > 0 && <span className="text-rose-700">A pagar: {money(batchTotalPagar)}</span>}
              </div>
              <button
                type="submit"
                disabled={busy}
                className="mt-4 rounded bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
              >
                Registrar pagos/cobros en lote
              </button>
            </CardBody>
          </Card>
        </form>
      )}

      <div className="mt-8">
        <Link
          to="/accounting/payments/registered"
          className="inline-block rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
        >
          Ver cobros y pagos registrados
        </Link>
      </div>
    </div>
  );
}
