import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardBody, CardHeader, Field, FormActions, PageHeader, Select, inputClass } from '../../components';
import { currentYear, monthOptions, today, yearOptions } from '../../lib/format';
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
  const [year, setYear] = useState(() => snapshot?.settings.workingYear ?? currentYear());
  const [month, setMonth] = useState(() => Number(today().slice(5, 7)));
  const [accountCode, setAccountCode] = useState('');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!snapshot || touched) return;
    setYear(snapshot.settings.workingYear);
    setMonth(Number(today().slice(5, 7)));
  }, [snapshot, touched]);

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const params = new URLSearchParams({
      year: String(year),
      month: String(month),
      accountCode: accountCode.trim(),
    });
    navigate(`/accounting/ledger?${params.toString()}`);
  };

  const handleDownload = () => {
    void run('exportCsv', {
      kind: 'ledger',
      params: { year, month, accountCode: accountCode.trim() },
    })
      .then((text) => {
        downloadCsv(text, `libro-${year}-${month}.csv`);
        flash('success', 'CSV del libro contable generado correctamente.');
      })
      .catch(() => {});
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Libro Mayor"
        subtitle="Consulta movimientos, cargos y abonos por cuenta contable"
        backHref="/reports/analytics"
        backLabel="Volver"
        actions={
          <button
            type="button"
            disabled={busy}
            onClick={handleDownload}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-slate-50 disabled:opacity-60"
          >
            Exportar CSV
          </button>
        }
      />
      <Card>
        <CardHeader title="Parámetros de consulta" />
        <CardBody>
          <form onSubmit={handleSubmit}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Año" htmlFor="ledgerYear" required>
                <Select
                  name="year"
                  options={yearOptions(currentYear() - 5, currentYear() + 1)}
                  value={year}
                  onValueChange={(value) => {
                    setTouched(true);
                    setYear(Number(value));
                  }}
                />
              </Field>
              <Field label="Mes" htmlFor="ledgerMonth" required>
                <Select
                  name="month"
                  options={monthOptions()}
                  value={month}
                  onValueChange={(value) => {
                    setTouched(true);
                    setMonth(Number(value));
                  }}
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
