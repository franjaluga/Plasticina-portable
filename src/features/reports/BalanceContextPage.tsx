import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Card, CardBody, CardHeader, Field, FormActions, PageHeader, Select } from '../../components';
import { currentYear, monthName, monthOptions, today, yearOptions } from '../../lib/format';
import { activeOwner } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

export function BalanceContextPage() {
  const { snapshot, busy, flash } = useApp();
  const navigate = useNavigate();
  const [year, setYear] = useState(() => snapshot?.settings.workingYear ?? currentYear());
  const [month, setMonth] = useState(() => {
    const owner = snapshot ? activeOwner(snapshot) : null;
    const workingYear = snapshot?.settings.workingYear ?? currentYear();
    return owner && workingYear === owner.startYear
      ? owner.startMonth
      : Number(today().slice(5, 7));
  });
  const [touched, setTouched] = useState(false);
  const [withArt100, setWithArt100] = useState(true);
  const owner = snapshot ? activeOwner(snapshot) : null;
  const workingYear = snapshot?.settings.workingYear ?? currentYear();

  useEffect(() => {
    if (!snapshot || touched) return;
    setYear(snapshot.settings.workingYear);
    setMonth(owner && snapshot.settings.workingYear === owner.startYear
      ? owner.startMonth
      : Number(today().slice(5, 7)));
  }, [snapshot, owner?.startMonth, owner?.startYear, touched]);

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const since = owner ? owner.startYear * 12 + owner.startMonth : 0;
  const blocked = year * 12 + month < since;
  const href = `/vc-documents/balance-tributario?year=${year}&month=${month}&withArt100=${withArt100 ? '1' : '0'}`;
  const years = yearOptions(Math.min(owner?.startYear ?? workingYear, workingYear), workingYear);

  const blockPeriod = () => {
    flash(
      'error',
      `El periodo ${month}/${year} es anterior al inicio de actividades (${owner?.startMonth}/${owner?.startYear}).`,
    );
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (blocked) {
      blockPeriod();
      return;
    }
    navigate(href);
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Balance"
        subtitle="Selecciona el periodo para generar el balance tributario de 8 columnas"
        backHref="/reports/analytics"
        backLabel="Volver"
      />
      <Card>
        <CardHeader title="Periodo" />
        <CardBody>
          <form onSubmit={handleSubmit}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Año" htmlFor="balanceContextYear" required>
                <Select
                  name="year"
                  options={years}
                  value={year}
                  onValueChange={(value) => {
                    setTouched(true);
                    setYear(Number(value));
                  }}
                />
              </Field>
              <Field label="Mes" htmlFor="balanceContextMonth" required>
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
            <label htmlFor="balanceArt100" className="mt-4 flex cursor-pointer items-start gap-2 text-sm text-slate-700">
              <input
                id="balanceArt100"
                type="checkbox"
                name="withArt100"
                aria-label="Incluir glosa del Art. 100 del Código Tributario"
                checked={withArt100}
                onChange={(event) => setWithArt100(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-600"
              />
              <span>
                Incluir glosa del Art. 100 del Código Tributario
                <span className="block text-xs text-slate-500">
                  Art. 100 del Código Tributario, los antecedentes fueron presentados ante mí como fidedignos.
                </span>
              </span>
            </label>
            {owner && (
              <p className="mt-3 text-xs text-slate-500">
                Empresa activa: {owner.name} · Inicio de actividades: {monthName(owner.startMonth)} {owner.startYear}
              </p>
            )}
            {blocked && (
              <p className="mt-3 text-xs font-semibold text-red-600">
                El periodo seleccionado es anterior al inicio de actividades de la empresa.
              </p>
            )}
            <Link
              to={href}
              className="mt-4 inline-block text-xs font-semibold text-indigo-600 hover:text-indigo-800"
              onClick={(event) => {
                if (blocked) {
                  event.preventDefault();
                  blockPeriod();
                }
              }}
            >
              Ver balance tributario →
            </Link>
            <FormActions
              saving={busy}
              saveLabel="Generar balance"
              cancelLabel="Volver"
              onCancel={() => navigate('/reports/analytics')}
            />
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
