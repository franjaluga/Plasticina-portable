import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardBody, CardHeader, Icon, Modal } from '../../../components';
import { isModuleEnabled } from '../../../lib/modules';
import { useApp } from '../../../state/AppContext';
import { systemDangerButton, systemPrimaryButton, systemSecondaryButton } from './buttonClasses';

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

function SectionHeading({ children }: { children: ReactNode }) {
  return <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-600">{children}</h3>;
}

function UtilityRow({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 py-3 last:border-b-0 last:pb-0 first:pt-1">
      <div className="min-w-0">
        <p className="text-xs font-semibold text-slate-800">{title}</p>
        <p className="mt-0.5 max-w-md text-[11px] leading-relaxed text-slate-500">{description}</p>
      </div>
      <div className="flex flex-none flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

export function DatabaseUtilitiesPanel() {
  const { snapshot, run, busy, flash } = useApp();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [importKind, setImportKind] = useState<'sqlite' | 'json' | null>(null);
  const [pendingJsonText, setPendingJsonText] = useState<string | null>(null);

  if (!snapshot) return null;

  const showSystemJournalsExport = isModuleEnabled(snapshot.settings, 'system-journals');
  const showTaxBalanceExport = isModuleEnabled(snapshot.settings, 'tax-balance');
  const csvLinkClass = `${systemSecondaryButton} inline-block text-center`;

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
      .catch(() => {})
      .finally(() => setImportKind(null));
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
      .then((text) => {
        setPendingJsonText(text);
        setImportKind('json');
      })
      .catch(() => {})
      .finally(() => {
        if (input) input.value = '';
      });
  };

  const confirmImportJson = () => {
    if (pendingJsonText === null) return;
    const text = pendingJsonText;
    void run('importJson', { text })
      .then(() => flash('success', 'Copia JSON importada correctamente.'))
      .catch(() => {})
      .finally(() => {
        setImportKind(null);
        setPendingJsonText(null);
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

  return (
    <>
      <div className="space-y-4">
        <Card>
          <CardHeader
            title="Respaldos"
            subtitle="Exporta una copia de tus datos o restaura una anterior. Importar reemplaza los datos actuales."
          />
          <CardBody>
            <SectionHeading>Exportar</SectionHeading>
            <UtilityRow
              title="Base de datos SQLite"
              description="Archivo completo de la aplicación. Es la copia recomendada para migrar o respaldar."
            >
              <button type="button" disabled={busy} onClick={handleSaveDatabase} className={systemSecondaryButton}>
                Exportar SQLite
              </button>
            </UtilityRow>
            <UtilityRow
              title="Copia JSON"
              description="Respaldo legible en formato JSON, útil para revisar o migrar datos puntuales."
            >
              <button type="button" disabled={busy} onClick={handleExportJson} className={systemSecondaryButton}>
                Exportar JSON
              </button>
            </UtilityRow>
            {showSystemJournalsExport && (
              <UtilityRow
                title="Asientos del sistema (CSV)"
                description="Descarga los asientos generados por el sistema en formato CSV."
              >
                <Link to="/accounting/system-journals/export-csv" className={csvLinkClass}>
                  Exportar asientos del sistema
                </Link>
              </UtilityRow>
            )}
            {showTaxBalanceExport && (
              <UtilityRow
                title="Balance tributario (CSV)"
                description="Descarga el balance tributario de 8 columnas en formato CSV."
              >
                <Link to="/vc-documents/balance-tributario/export-csv" className={csvLinkClass}>
                  Exportar balance tributario
                </Link>
              </UtilityRow>
            )}

            <div className="mt-6">
              <SectionHeading>Importar</SectionHeading>
              <p className="mb-1 text-[11px] leading-relaxed text-amber-700">
                Importar reemplaza todos los datos actuales. Si no estás seguro, exporta un respaldo antes de continuar.
              </p>
              <UtilityRow
                title="Base de datos SQLite"
                description="Carga un archivo .sqlite exportado anteriormente y reemplaza la base actual."
              >
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setImportKind('sqlite')}
                  className={systemSecondaryButton}
                >
                  Importar SQLite
                </button>
              </UtilityRow>
              <UtilityRow
                title="Copia JSON"
                description="Carga un archivo .json exportado anteriormente y reemplaza los datos actuales."
              >
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => fileRef.current?.click()}
                  className={systemSecondaryButton}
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
              </UtilityRow>
            </div>

            <div className="mt-6">
              <SectionHeading>Recargar estado</SectionHeading>
              <UtilityRow
                title="Actualizar datos"
                description="Vuelve a cargar el estado desde la base de datos. Útil si los datos se modificaron desde otra instancia o herramienta externa."
              >
                <button type="button" disabled={busy} onClick={handleRefreshSnapshot} className={systemSecondaryButton}>
                  Actualizar datos
                </button>
              </UtilityRow>
            </div>
          </CardBody>
        </Card>

        <section className="rounded-xl border border-red-200 bg-red-50/40 shadow-sm">
          <header className="flex items-center gap-2 border-b border-red-100 px-5 py-4">
            <Icon name="warning" className="h-4 w-4 text-red-600" />
            <h2 className="text-sm font-bold text-red-700">Zona de peligro</h2>
          </header>
          <div className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800">Reiniciar datos</p>
                <p className="mt-0.5 max-w-md text-[11px] leading-relaxed text-slate-500">
                  Elimina todos los datos almacenados y restaura la base inicial. Esta acción no se puede deshacer.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setResetConfirm(false);
                  setResetOpen(true);
                }}
                className={systemDangerButton}
              >
                Reiniciar datos
              </button>
            </div>
          </div>
        </section>
      </div>

      <Modal
        open={importKind !== null}
        title="Importar respaldo"
        onClose={() => {
          setImportKind(null);
          setPendingJsonText(null);
        }}
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setImportKind(null);
                setPendingJsonText(null);
              }}
              className={systemSecondaryButton}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={importKind === 'json' ? confirmImportJson : handleLoadDatabase}
              className={systemDangerButton}
            >
              Confirmar importación
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-700">
          {importKind === 'json'
            ? 'Se reemplazarán todos los datos actuales por los del archivo JSON seleccionado.'
            : 'Se reemplazará la base de datos actual por la seleccionada.'}{' '}
          Si no tienes un respaldo reciente, cancela y exporta uno primero.
        </p>
      </Modal>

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
              <button type="button" onClick={() => setResetConfirm(false)} className={systemSecondaryButton}>
                Atrás
              </button>
              <button type="button" disabled={busy} onClick={handleReset} className={systemDangerButton}>
                Confirmar reinicio
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setResetOpen(false)} className={systemSecondaryButton}>
                Cancelar
              </button>
              <button type="button" onClick={() => setResetConfirm(true)} className={systemPrimaryButton}>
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
