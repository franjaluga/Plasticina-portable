import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Card, CardBody, Field, FormActions, NumberField, PageHeader, Select } from '../../components';
import type { SelectOption } from '../../components';
import { currentYear, monthName, monthOptions } from '../../lib/format';
import { useApp } from '../../state/AppContext';

const MONTH_OPTIONS: SelectOption[] = monthOptions().map((option) => ({
  value: option.value,
  label: `${option.value} - ${monthName(option.value).charAt(0).toUpperCase()}${monthName(option.value).slice(1)}`,
}));

const SALE_FORMAT_OPTIONS: SelectOption[] = [
  { value: 'factura', label: 'Ventas facturas' },
  { value: 'boleta', label: 'Ventas boletas' },
];

export function IngressImportPage() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const [purchaseMonth, setPurchaseMonth] = useState(new Date().getMonth() + 1);
  const [salesMonth, setSalesMonth] = useState(new Date().getMonth() + 1);
  const [purchaseYear, setPurchaseYear] = useState<number | null>(null);
  const [salesYear, setSalesYear] = useState<number | null>(null);
  const [saleFormat, setSaleFormat] = useState<'factura' | 'boleta'>('factura');

  if (!snapshot) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-slate-500">Cargando…</p>
      </div>
    );
  }

  const workingYear = snapshot.settings.workingYear;
  const purchaseYearValue = purchaseYear ?? workingYear;
  const salesYearValue = salesYear ?? workingYear;
  const maxYear = Math.max(currentYear() + 1, workingYear);

  const goPurchases = () => {
    navigate(
      `/ingress/import/compras?month_register=${purchaseMonth}&year_register=${purchaseYearValue}`,
    );
  };

  const goSales = () => {
    navigate(
      `/ingress/import/ventas?month_register=${salesMonth}&year_register=${salesYearValue}&sale_format=${saleFormat}`,
    );
  };

  const submitPurchases = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    goPurchases();
  };

  const submitSales = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    goSales();
  };

  const refresh = () => {
    void run('getSnapshot')
      .then(() => flash('success', 'Datos actualizados correctamente.'))
      .catch(() => {});
  };

  return (
    <div className="max-w-5xl w-full mx-auto p-8">
      <PageHeader
        title="Importador de documentos"
        subtitle="Selecciona el tipo de documentos que deseas importar desde CSV."
        backHref="#/"
        backLabel="Volver al inicio"
        actions={
          <button
            type="button"
            disabled={busy}
            onClick={refresh}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-slate-50"
          >
            Actualizar datos
          </button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardBody>
            <form onSubmit={submitPurchases}>
              <span className="inline-flex items-center justify-center rounded-lg bg-indigo-50 px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                Formato SII compras
              </span>
              <h2 className="mt-4 text-base font-bold text-slate-800">Importar compras</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Carga facturas y documentos de proveedores con revisión previa y corrección de datos.
              </p>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <Field label="Mes del libro" required>
                  <Select
                    name="month_register"
                    options={MONTH_OPTIONS}
                    value={purchaseMonth}
                    onValueChange={(value) => setPurchaseMonth(Number(value))}
                  />
                </Field>
                <Field label="Año del libro" required>
                  <NumberField
                    name="year_register"
                    min={2000}
                    max={maxYear}
                    value={purchaseYearValue}
                    onValueChange={setPurchaseYear}
                  />
                </Field>
              </div>

              <p className="mt-2 text-[11px] text-slate-400">
                El periodo define el libro de compras; no se deduce de las fechas del CSV.
              </p>

              <FormActions
                onCancel={() => navigate('/ingress/import/generic')}
                onSave={goPurchases}
                cancelLabel="Importador genérico"
                saveLabel="Importar compras"
              />
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <form onSubmit={submitSales}>
              <span className="inline-flex items-center justify-center rounded-lg bg-emerald-50 px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                Formato SII ventas
              </span>
              <h2 className="mt-4 text-base font-bold text-slate-800">Importar ventas</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Carga facturas o boletas con revisión previa y corrección de datos.
              </p>

              <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Field label="Tipo de venta" required className="sm:col-span-3">
                  <Select
                    name="sale_format"
                    options={SALE_FORMAT_OPTIONS}
                    value={saleFormat}
                    onValueChange={(value) => setSaleFormat(value === 'boleta' ? 'boleta' : 'factura')}
                  />
                </Field>
                <Field label="Mes del libro" required>
                  <Select
                    name="month_register"
                    options={MONTH_OPTIONS}
                    value={salesMonth}
                    onValueChange={(value) => setSalesMonth(Number(value))}
                  />
                </Field>
                <Field label="Año del libro" required className="sm:col-span-2">
                  <NumberField
                    name="year_register"
                    min={2000}
                    max={maxYear}
                    value={salesYearValue}
                    onValueChange={setSalesYear}
                  />
                </Field>
              </div>

              <p className="mt-2 text-[11px] text-slate-400">
                El periodo define el libro de ventas; no se deduce de las fechas del CSV.
              </p>

              <FormActions
                onCancel={() => navigate('/ingress/import/generic')}
                onSave={goSales}
                cancelLabel="Importador genérico"
                saveLabel="Importar ventas"
              />
            </form>
          </CardBody>
        </Card>
      </div>

      <div className="mt-8 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
        <p>Sistema Contable v1.0</p>
        <Link to="/ingress/import/generic" className="font-semibold text-slate-500 hover:text-indigo-600">
          ¿Usas el formato anterior? Importador genérico →
        </Link>
      </div>
    </div>
  );
}
