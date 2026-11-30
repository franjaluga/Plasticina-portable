import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Card, CardBody, CardHeader, Field, FormActions, PageHeader, Select } from '../../components';
import { currentYear, monthName, monthOptions, today, yearOptions } from '../../lib/format';
import { activeOwner } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

export function BalanceContextPage() {
  const { snapshot, run, busy, flash } = useApp();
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
  const href = `/vc-documents/balance-tributario?year=${year}&month=${month}`;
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

  const handleRefresh = () => {
    void run('getSnapshot')
      .then(() => flash('success', 'Datos actualizados correctamente.'))
      .catch(() => {});
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Balance"
        subtitle="Selecciona el periodo para generar el balance tributario de 8 columnas"
        backHref="/reports/analytics"
        backLabel="Volver"
        actions={
          <button
            type="button"
            disabled={busy}
            onClick={handleRefresh}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-slate-50 disabled:opacity-60"
          >
            Actualizar datos
          </button>
        }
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
