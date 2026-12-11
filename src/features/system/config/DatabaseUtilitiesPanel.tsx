import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardBody, CardHeader, Modal } from '../../../components';
import { isModuleEnabled } from '../../../lib/modules';
import { useApp } from '../../../state/AppContext';

function downloadText(text: string, filename: string) {
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function DatabaseUtilitiesPanel() {
  const { snapshot, run, busy, flash } = useApp();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetConfirm, setResetConfirm] = useState(false);

  if (!snapshot) return null;

  const showSystemJournalsExport = isModuleEnabled(snapshot.settings, 'system-journals');
  const showTaxBalanceExport = isModuleEnabled(snapshot.settings, 'tax-balance');

  const handleSaveDatabase = () => {
    void run('saveDatabase')
      .then((path) => {
        if (path === 'cancelado') flash('info', 'Exportación de SQLite cancelada.');
        else flash('success', `Base de datos exportada en ${path}.`);
      })
      .catch(() => {});
  };

  const handleLoadDatabase = () => {
    void run('loadDatabase')
      .then(() => flash('success', 'Base de datos importada correctamente.'))
      .catch(() => {});
  };

  const handleExportJson = () => {
    void run('exportJson')
      .then((text) => {
        downloadText(text, 'plasticina.json');
        flash('success', 'Copia JSON exportada correctamente.');
      })
      .catch(() => {});
  };

  const handleFileChange = () => {
    const input = fileRef.current;
    const file = input?.files?.[0];
    if (!file) return;
    void file
      .text()
      .then((text) => run('importJson', { text }))
      .then(() => flash('success', 'Copia JSON importada correctamente.'))
      .catch(() => {})
      .finally(() => {
        if (input) input.value = '';
      });
  };

  const handleReset = () => {
    void run('reset')
      .then(() => {
        flash('success', 'Datos reiniciados correctamente.');
        setResetOpen(false);
        setResetConfirm(false);
      })
      .catch(() => {});
  };

  const handleRefreshSnapshot = () => {
    void run('getSnapshot')
      .then(() => flash('success', 'Datos actualizados correctamente.'))
      .catch(() => {});
  };

  const buttonClass = 'px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-slate-50 disabled:opacity-60';
  const linkClass = 'inline-block px-3 py-2 text-xs font-semibold text-indigo-600 border border-indigo-200 rounded-lg hover:bg-indigo-50';

  return (
    <>
      <div className="space-y-4">
        <Card>
          <CardHeader title="Base de datos SQLite" />
          <CardBody>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={handleSaveDatabase} className={buttonClass}>
                Exportar SQLite
              </button>
              <button type="button" disabled={busy} onClick={handleLoadDatabase} className={buttonClass}>
                Importar SQLite
              </button>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Copias JSON" />
          <CardBody>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={handleExportJson} className={buttonClass}>
                Exportar JSON
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
                className={buttonClass}
              >
                Importar JSON
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleFileChange}
              />
            </div>
          </CardBody>
        </Card>

        {(showSystemJournalsExport || showTaxBalanceExport) && (
          <Card>
            <CardHeader title="Exportaciones CSV" />
            <CardBody>
              <div className="flex flex-wrap gap-2">
                {showSystemJournalsExport && (
                  <Link to="/accounting/system-journals/export-csv" className={linkClass}>
                    Exportar asientos del sistema
                  </Link>
                )}
                {showTaxBalanceExport && (
                  <Link to="/vc-documents/balance-tributario/export-csv" className={linkClass}>
                    Exportar balance tributario
                  </Link>
                )}
              </div>
            </CardBody>
          </Card>
        )}

        <Card>
          <CardHeader title="Opciones avanzadas" />
          <CardBody>
            <p className="mb-3 text-xs text-slate-500">
              Vuelve a cargar el estado global desde la base de datos. Útil si los datos se modificaron
              desde otra instancia o herramienta externa.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={handleRefreshSnapshot}
              className={buttonClass}
            >
              Actualizar datos
            </button>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Reinicio" />
          <CardBody>
            <p className="mb-3 text-xs text-slate-500">
              Elimina todos los datos almacenados y restaura la base inicial.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setResetConfirm(false);
                setResetOpen(true);
              }}
              className="px-3 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60"
            >
              Reiniciar datos
            </button>
          </CardBody>
        </Card>
      </div>

      <Modal
        open={resetOpen}
        title="Reiniciar datos"
        onClose={() => {
          setResetOpen(false);
          setResetConfirm(false);
        }}
        footer={
          resetConfirm ? (
            <>
              <button type="button" onClick={() => setResetConfirm(false)} className={buttonClass}>
                Atrás
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleReset}
                className="px-3 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60"
              >
                Confirmar reinicio
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setResetOpen(false)} className={buttonClass}>
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => setResetConfirm(true)}
                className="px-3 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700"
              >
                Continuar
              </button>
            </>
          )
        }
      >
        {resetConfirm ? (
          <p className="text-sm text-slate-700">
            Esta es la última confirmación. Se borrarán todos los documentos, asientos y configuraciones.
          </p>
        ) : (
          <p className="text-sm text-slate-700">
            El reinicio eliminará toda la información registrada. ¿Deseas continuar?
          </p>
        )}
      </Modal>
    </>
  );
}
