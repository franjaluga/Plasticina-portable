import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardBody, CardHeader } from '../../../components';
import { JOURNAL_STORAGE_KEY } from '../../ingress/journalImportSupport';
import { useApp } from '../../../state/AppContext';
import type { JournalImportPreview } from '../../../types/api';

const MAX_FILE_BYTES = 10000000;

export function ContaRjPanel() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);

  if (!snapshot) return null;

  const handleFileChange = () => {
    const input = fileRef.current;
    const file = input?.files?.[0];
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      flash('error', 'El archivo CSV supera el límite de 10 MB.');
      if (input) input.value = '';
      return;
    }

    setProcessing(true);
    void file
      .arrayBuffer()
      .then((bytes) => run('convertContaRj', { bytes }))
      .then((converted) => run('previewJournalImport', { text: converted.text, imported: true })
        .then((preview: JournalImportPreview) => {
          try {
            sessionStorage.setItem(
              JOURNAL_STORAGE_KEY,
              JSON.stringify({ ownerId: snapshot.settings.activeOwnerId, preview, imported: true }),
            );
          } catch {
            flash('error', 'No se pudo guardar la revisión en el navegador (espacio insuficiente).');
            return;
          }
          flash('success', `ContaRJ convertido: ${converted.count} línea${converted.count === 1 ? '' : 's'}. Revisa la previsualización.`);
          navigate('/ingress/import/asientos/preview');
        }))
      .catch(() => {})
      .finally(() => {
        setProcessing(false);
        if (input) input.value = '';
      });
  };

  const buttonClass = 'px-3 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60';

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Importar desde ContaRJ" />
        <CardBody>
          <p className="text-xs leading-relaxed text-slate-500">
            Carga el libro diario exportado desde ContaRJ. Plasticina convierte el archivo y lo envía
            directamente al importador de asientos contables para su revisión.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy || processing}
              onClick={() => fileRef.current?.click()}
              className={buttonClass}
            >
              {processing ? 'Convirtiendo…' : 'Cargar CSV de ContaRJ'}
            </button>
            <span className="text-[11px] text-slate-400">Formatos aceptados: .csv y .txt</span>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.txt,text/csv"
              className="hidden"
              onChange={handleFileChange}
            />
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Cómo funciona" />
        <CardBody>
          <ol className="space-y-2 text-xs text-slate-600">
            <li>1. Selecciona el CSV exportado desde ContaRJ.</li>
            <li>2. Plasticina detecta la codificación y convierte los asientos al formato del Libro Diario.</li>
            <li>3. Se abre la grilla de revisión del importador de asientos.</li>
            <li>4. Corrige lo necesario y confirma la importación. Nada se guarda hasta ese momento.</li>
          </ol>
        </CardBody>
      </Card>
    </div>
  );
}
