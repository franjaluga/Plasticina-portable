import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardBody, Field, FormActions, PageHeader, inputClass } from '../../components';
import { useApp } from '../../state/AppContext';

export function DocumentUploadPage() {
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

  const upload = async () => {
    if (!file) {
      flash('error', 'Selecciona un archivo CSV o TXT.');
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      flash('error', 'No se pudo leer el archivo seleccionado.');
      return;
    }
    void run('importGenericCsv', { text })
      .then(() => {
        flash('success', 'Documentos importados correctamente.');
        navigate('/vc-documents/create');
      })
      .catch(() => {});
  };

  return (
    <div className="max-w-xl w-full mx-auto p-8">
      <PageHeader
        title="Importar documentos V/C"
        subtitle="Carga masiva de registros de ventas y compras desde un archivo CSV."
        backHref="#/ingress/import"
        backLabel="Volver al importador"
      />

      <Card>
        <CardBody>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void upload();
            }}
          >
            <Field
              label="Archivo CSV o TXT"
              hint="Se aceptan archivos .csv y .txt con codificación UTF-8 o Windows-1252."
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

            <FormActions
              onCancel={() => navigate('/ingress/import')}
              onSave={() => void upload()}
              saveLabel="Subir y procesar"
              saving={busy}
              disabled={!file}
            />
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
