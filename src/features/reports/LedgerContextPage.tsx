import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardBody, CardHeader, Field, FormActions, PageHeader, inputClass } from '../../components';
import { date, monthBounds, today } from '../../lib/format';
import { exportPdfReport } from '../../lib/pdfReport';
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

export function LedgerContextPage() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const bounds = monthBounds(today());
  const [dateFrom, setDateFrom] = useState(bounds.from);
  const [dateTo, setDateTo] = useState(bounds.to);
  const [accountCode, setAccountCode] = useState('');

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const rangoValido = () => {
    if (!dateFrom || !dateTo) {
      flash('error', 'Debes seleccionar fecha de inicio y término.');
      return false;
    }
    if (dateFrom > dateTo) {
      flash('error', 'La fecha de inicio no puede ser mayor que la fecha de término.');
      return false;
    }
    return true;
  };

  const params = () => ({ date_from: dateFrom, date_to: dateTo, accountCode: accountCode.trim() });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!rangoValido()) return;
    const urlParams = new URLSearchParams({ date_from: dateFrom, date_to: dateTo });
    if (accountCode.trim()) urlParams.set('accountCode', accountCode.trim());
    navigate(`/accounting/ledger?${urlParams.toString()}`);
  };

  const handleDownload = () => {
    if (!rangoValido()) return;
    void run('exportCsv', { kind: 'ledger', params: params() })
      .then((text) => {
        downloadCsv(text, `libro-${dateFrom}-${dateTo}.csv`);
        flash('success', 'CSV del libro contable generado correctamente.');
      })
      .catch(() => {});
  };

  const handleDownloadPdf = () => {
    if (!rangoValido()) return;
    void exportPdfReport(run, flash, {
      kind: 'ledger',
      params: params(),
      filename: `libro-${dateFrom}-${dateTo}.pdf`,
      title: `Libro Mayor - ${date(dateFrom)} al ${date(dateTo)}`,
      showGeneratedDate: false,
      successMessage: 'PDF del libro contable generado correctamente.',
      amountColumns: [4, 5, 6],
    }).catch(() => {});
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Libro Mayor"
        subtitle="Consulta movimientos, cargos y abonos por cuenta contable"
        backHref="/reports/analytics"
        backLabel="Volver"
        actions={
          <>
            <button
              type="button"
              disabled={busy}
              onClick={handleDownload}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-slate-50 disabled:opacity-60"
            >
              Exportar CSV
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
      <Card>
        <CardHeader title="Parámetros de consulta" />
        <CardBody>
          <form onSubmit={handleSubmit}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Fecha de inicio" htmlFor="ledgerDateFrom" required>
                <input
                  id="ledgerDateFrom"
                  name="date_from"
                  type="date"
                  value={dateFrom}
                  onChange={(event) => setDateFrom(event.currentTarget.value)}
                  className={inputClass}
                  required
                />
              </Field>
              <Field label="Fecha de término" htmlFor="ledgerDateTo" required>
                <input
                  id="ledgerDateTo"
                  name="date_to"
                  type="date"
                  value={dateTo}
                  onChange={(event) => setDateTo(event.currentTarget.value)}
                  className={inputClass}
                  required
                />
              </Field>
            </div>
            <Field label="Código de cuenta" htmlFor="accountCode" hint="Opcional; deja vacío para todas las cuentas.">
              <input
                id="accountCode"
                name="accountCode"
                type="text"
                list="ledger-account-codes"
                value={accountCode}
                onChange={(event) => setAccountCode(event.currentTarget.value)}
                className={inputClass}
                placeholder="Código o nombre"
              />
              <datalist id="ledger-account-codes">
                {snapshot.accounts
                  .filter((account) => account.ownerId === snapshot.settings.activeOwnerId)
                  .sort((a, b) => a.code.localeCompare(b.code))
                  .map((account) => (
                    <option key={account.id} value={account.code}>
                      {account.code} - {account.name}
                    </option>
                  ))}
              </datalist>
            </Field>
            <FormActions
              saving={busy}
              saveLabel="Ver libro contable"
              cancelLabel="Volver"
              onCancel={() => navigate('/reports/analytics')}
            />
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
