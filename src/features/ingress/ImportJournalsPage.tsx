import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Card, CardBody, Field, FormActions, PageHeader, inputClass } from '../../components';
import { useApp } from '../../state/AppContext';
import type { JournalImportPreview } from '../../types/api';
import { JOURNAL_STORAGE_KEY, downloadBlob } from './journalImportSupport';

const REQUIRED_COLUMNS = [
  'nasiento',
  'fecha',
  'glosadescripcion',
  'codigocuenta',
  'nombrecuenta',
  'debe',
  'haber',
];

export function ImportJournalsPage() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const [file, setFile] = useState<File | null>(null);

  if (!snapshot) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-slate-500">Cargando…</p>
      </div>
    );
  }

  const downloadTemplate = () => {
    void run('exportCsv', { kind: 'journal-import-template' })
      .then((csv: string) => {
        downloadBlob('plantilla-asientos.csv', csv, 'text/csv;charset=utf-8;');
        flash('success', 'Plantilla descargada.');
      })
      .catch(() => {});
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!file) {
      flash('error', 'Selecciona un archivo CSV de asientos.');
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      flash('error', 'No se pudo leer el archivo seleccionado.');
      return;
    }
    void run('previewJournalImport', { text })
      .then((preview: JournalImportPreview) => {
        try {
          sessionStorage.setItem(
            JOURNAL_STORAGE_KEY,
            JSON.stringify({ ownerId: snapshot.settings.activeOwnerId, preview }),
          );
        } catch {
          flash('error', 'No se pudo guardar la revisión en el navegador (espacio insuficiente).');
          return;
        }
        flash('success', 'Archivo validado. Revisa la grilla antes de importar.');
        navigate('/ingress/import/asientos/preview');
      })
      .catch(() => {});
  };

  return (
    <div className="max-w-4xl w-full mx-auto p-8">
      <PageHeader
        title="Importar asientos"
        subtitle="Carga un CSV de asientos contables. Revisarás cada línea en una grilla editable antes de guardarla."
        backHref="#/ingress/import"
        backLabel="Volver a importadores"
        actions={
          <button
            type="button"
            onClick={downloadTemplate}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Descargar plantilla
          </button>
        }
      />

      <div className="mb-6 p-4 bg-indigo-50 border border-indigo-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
            Formato de importación
          </p>
          <p className="mt-1 text-[11px] text-indigo-700">
            Cada asiento se agrupa por <span className="font-semibold">nasiento</span>. Las líneas del mismo asiento deben cuadrar (debe = haber) y usar una fecha del mismo mes/año.
          </p>
        </div>
        <Link
          to="/ingress/manual"
          className="text-xs font-semibold bg-white text-indigo-700 border border-indigo-300 px-3 py-2 rounded-lg hover:bg-indigo-50"
        >
          Ingreso manual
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
              <p className="text-xs font-bold text-slate-700">Columnas requeridas del CSV</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                {REQUIRED_COLUMNS.join(' · ')}
              </p>
              <p className="mt-2 text-[11px] text-slate-400">
                Separador automático (coma, punto y coma o tabulador) · Fecha DD/MM/AAAA · Montos enteros CLP.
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
