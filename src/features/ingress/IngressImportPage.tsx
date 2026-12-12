import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardBody, Field, FormActions, NumberField, PageHeader, Select } from '../../components';
import type { SelectOption } from '../../components';
import { currentYear, monthName, monthOptions } from '../../lib/format';
import { APP_VERSION } from '../../config/app';
import { useApp } from '../../state/AppContext';
import { downloadBlob } from './journalImportSupport';

const MONTH_OPTIONS: SelectOption[] = monthOptions().map((option) => ({
  value: option.value,
  label: `${option.value} - ${monthName(option.value).charAt(0).toUpperCase()}${monthName(option.value).slice(1)}`,
}));

const SALE_FORMAT_OPTIONS: SelectOption[] = [
  { value: 'factura', label: 'Ventas facturas' },
  { value: 'boleta', label: 'Ventas boletas' },
];

export function IngressImportPage() {
  const { snapshot, run, flash } = useApp();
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

  const downloadJournalTemplate = () => {
    void run('exportCsv', { kind: 'journal-import-template' })
      .then((csv: string) => {
        downloadBlob('plantilla-asientos.csv', csv, 'text/csv;charset=utf-8;');
        flash('success', 'Plantilla descargada.');
      })
      .catch(() => {});
  };

  return (
    <div className="max-w-5xl w-full mx-auto p-8">
      <PageHeader
        title="Importadores"
        subtitle="Selecciona el tipo de datos que deseas importar desde CSV."
        backHref="#/"
        backLabel="Volver al inicio"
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
                onSave={goPurchases}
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
                onSave={goSales}
                saveLabel="Importar ventas"
              />
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <span className="inline-flex items-center justify-center rounded-lg bg-indigo-50 px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-indigo-700">
              Asientos contables
            </span>
            <h2 className="mt-4 text-base font-bold text-slate-800">Importar asientos</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Carga asientos desde CSV con validación, revisión previa y confirmación antes de guardar.
            </p>
            <p className="mt-4 text-[11px] text-slate-400">
              La plantilla incluye las columnas requeridas y un asiento de ejemplo con cuentas del plan actual.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => navigate('/ingress/import/asientos')}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Importar asientos
              </button>
              <button
                type="button"
                onClick={downloadJournalTemplate}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Descargar plantilla
              </button>
            </div>
          </CardBody>
        </Card>
      </div>

      <p className="mt-8 pt-4 border-t border-slate-200 text-xs text-slate-400">
        Sistema Contable v{APP_VERSION}
      </p>
    </div>
  );
}
