import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardBody, CardHeader, Field, FormActions, NumberField, PageHeader, Select } from '../../components';
import type { SelectOption } from '../../components';
import { currentYear, monthName, monthOptions } from '../../lib/format';
import { useApp } from '../../state/AppContext';

const MONTH_OPTIONS: SelectOption[] = monthOptions().map((option) => ({
  value: option.value,
  label: `${option.value} - ${monthName(option.value).charAt(0).toUpperCase()}${monthName(option.value).slice(1)}`,
}));

export function SalesPurchasesBookPage() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const [typeVc, setTypeVc] = useState<'V' | 'C'>('V');
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [year, setYear] = useState<number | null>(null);

  useEffect(() => {
    if (snapshot && year === null) setYear(snapshot.settings.workingYear);
  }, [snapshot, year]);

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const workingYear = snapshot.settings.workingYear;
  const yearValue = year ?? workingYear;
  const maxYear = Math.max(currentYear() + 1, workingYear);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const params = new URLSearchParams({
      type_vc: typeVc,
      month: String(month),
      year: String(yearValue),
    });
    navigate(`/accounting/documents/query?${params.toString()}`);
  };

  const handleRefresh = () => {
    void run('getSnapshot')
      .then(() => flash('success', 'Datos actualizados correctamente.'))
      .catch(() => {});
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Libro de Compras y Ventas"
        subtitle="Consulta el libro de compras o ventas según el mes y año de registro."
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
        <CardHeader title="Consulta de Compras o Ventas" />
        <CardBody>
          <form onSubmit={handleSubmit}>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Tipo de Documento" htmlFor="bookTypeVc" required>
                <Select
                  name="type_vc"
                  options={[
                    { value: 'V', label: 'Venta' },
                    { value: 'C', label: 'Compra' },
                  ]}
                  value={typeVc}
                  onValueChange={(value) => setTypeVc(value === 'C' ? 'C' : 'V')}
                />
              </Field>
              <Field label="Mes" htmlFor="bookMonth" required>
                <Select
                  name="month"
                  options={MONTH_OPTIONS}
                  value={month}
                  onValueChange={(value) => setMonth(Number(value))}
                />
              </Field>
              <Field label="Año" htmlFor="bookYear" required>
                <NumberField
                  name="year"
                  min={2000}
                  max={maxYear}
                  value={yearValue}
                  onValueChange={setYear}
                />
              </Field>
            </div>
            <FormActions
              saving={busy}
              saveLabel="Consultar"
              cancelLabel="Volver"
              onCancel={() => navigate('/reports/analytics')}
            />
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
