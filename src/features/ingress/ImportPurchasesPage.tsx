import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Card, CardBody, Field, FormActions, PageHeader, inputClass } from '../../components';
import { monthName } from '../../lib/format';
import { useApp } from '../../state/AppContext';
import type { ImportPreview } from '../../types/api';

const STORAGE_KEY = 'plasticina.importPreview';
const KIND = 'purchases';
const REQUIRED_COLUMNS = [
  'Tipo Doc',
  'RUT Proveedor',
  'Razon Social',
  'Folio',
  'Fecha Docto',
  'Monto Total',
];

export function ImportPurchasesPage() {
  const { snapshot, run, busy, flash } = useApp();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [file, setFile] = useState<File | null>(null);

  if (!snapshot) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-slate-500">Cargando…</p>
      </div>
    );
  }

  const queryMonth = Number(params.get('month_register'));
  const month =
    Number.isInteger(queryMonth) && queryMonth >= 1 && queryMonth <= 12
      ? queryMonth
      : new Date().getMonth() + 1;
  const queryYear = Number(params.get('year_register'));
  const year = Number.isInteger(queryYear) && queryYear >= 2000 ? queryYear : snapshot.settings.workingYear;
  const periodLabel = `${String(month).padStart(2, '0')}/${year} · ${monthName(month)} ${year}`;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!file) {
      flash('error', 'Selecciona un archivo CSV de compras.');
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      flash('error', 'No se pudo leer el archivo seleccionado.');
      return;
    }
    void run('previewImport', { kind: KIND, text, month, year })
      .then((preview: ImportPreview) => {
        try {
          sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ kind: KIND, month, year, ownerId: snapshot.settings.activeOwnerId, preview }));
        } catch {
          flash('error', 'No se pudo guardar la revisión en el navegador (espacio insuficiente). Reduce el tamaño del archivo e inténtalo de nuevo.');
          return;
        }
        flash('success', 'Archivo validado. Revisa la grilla antes de importar.');
        navigate('/ingress/import/compras/preview');
      })
      .catch(() => {});
  };

  return (
    <div className="max-w-4xl w-full mx-auto p-8">
      <PageHeader
        title="Importar compras"
        subtitle="Carga el CSV de compras. Revisarás cada documento en una grilla editable antes de guardarlo."
        backHref="#/ingress/import"
        backLabel="Volver al importador"
        actions={
          <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 bg-indigo-50 px-2 py-1 rounded">
            Formato SII compras
          </span>
        }
      />

      <div className="mb-6 p-4 bg-indigo-50 border border-indigo-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
            Libro de compras seleccionado
          </p>
          <p className="mt-1 font-mono text-base font-bold text-indigo-900">{periodLabel}</p>
          <p className="mt-1 text-[11px] text-indigo-700">
            Tipo de documento: Compra (C). El periodo se definió al ingresar y no se modifica con las
            fechas del CSV.
          </p>
        </div>
        <Link
          to="/ingress/import"
          className="text-xs font-semibold bg-white text-indigo-700 border border-indigo-300 px-3 py-2 rounded-lg hover:bg-indigo-50"
        >
          Cambiar periodo
        </Link>
      </div>

      <Card>
        <CardBody>
          <form onSubmit={submit}>
            <Field
              label="Archivo CSV"
              hint={file ? `Archivo seleccionado: ${file.name}` : 'Ningún archivo seleccionado'}
              required
            >
              <input
                type="file"
                name="csv_file"
                accept=".csv,.txt"
                required
                className={inputClass}
                onChange={(event) => setFile(event.currentTarget.files?.[0] ?? null)}
              />
            </Field>

            <div className="mt-4 p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <p className="text-xs font-bold text-slate-700">Columnas imprescindibles del CSV</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                {REQUIRED_COLUMNS.join(' · ')}
              </p>
              <p className="mt-2 text-[11px] text-slate-400">
                Separador automático (coma, punto y coma o tabulador) · Fechas DD/MM/AAAA o DD/MM/AA HH:MM.
              </p>
            </div>

            <FormActions
              onCancel={() => navigate('/ingress/import')}
              saveLabel={file ? `Validar ${file.name} y revisar` : 'Validar y revisar'}
              saving={busy}
              disabled={!file}
            />
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
