import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardBody, CardHeader, Field, FormActions, PageHeader, Select } from '../../components';
import { currentYear, monthName, monthOptions, today, yearOptions } from '../../lib/format';
import { activeOwner } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

export function NiifEsfContextPage() {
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
    navigate(`/reports/financial-position-niif?year=${year}&month=${month}`);
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Estado de situación financiera"
        subtitle="Modelo NIIF Pyme. Selecciona el periodo de cierre (mes/año) y configura las equivalencias de cuentas."
        backHref="/reports/analytics"
        backLabel="Volver"
      />
      <Card>
        <CardHeader
          title="Periodo de cierre"
          actions={
            <button
              type="button"
              onClick={() => navigate('/reports/financial-position-niif/mapping')}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-slate-50"
            >
              Configurar equivalencias de cuentas
            </button>
          }
        />
        <CardBody>
          <form onSubmit={handleSubmit}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Año" htmlFor="niifYear" required>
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
              <Field label="Mes" htmlFor="niifMonth" required>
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
            <FormActions
              saving={busy}
              saveLabel="Generar estado de situación financiera"
              cancelLabel="Volver"
              onCancel={() => navigate('/reports/analytics')}
            />
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
