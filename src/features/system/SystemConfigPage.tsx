import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardBody, CardHeader, Modal, PageHeader, inputClass } from '../../components';
import { monthName, yearOptions } from '../../lib/format';
import {
  ALL_MODULE_IDS,
  MODULE_GROUPS,
  dependenciesFor,
  expandModules,
  isModuleEnabled,
  modulesForGroup,
  presetModules,
  settingsEnabledModules,
} from '../../lib/modules';
import type { AppModuleId, ModulePreset } from '../../lib/modules';
import { activeOwner } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import type { Snapshot } from '../../types/api';

function utmValuesForSnapshot(snapshot: Snapshot, year: number): Record<number, string> {
  const next: Record<number, string> = {};
  for (let month = 1; month <= 12; month += 1) {
    next[month] = snapshot.settings.utmValues?.[`utm_${year}_${String(month).padStart(2, '0')}`] ?? '';
  }
  return next;
}

function UtmYearCard() {
  const { snapshot, run, busy, flash } = useApp();
  const workingYear = snapshot?.settings.workingYear ?? new Date().getFullYear();
  const owner = snapshot ? activeOwner(snapshot) : null;
  const [year, setYear] = useState(workingYear);
  const [values, setValues] = useState<Record<number, string>>({});
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    setYear(workingYear);
    setEditing(false);
  }, [workingYear]);

  useEffect(() => {
    if (!snapshot) return;
    setValues(utmValuesForSnapshot(snapshot, year));
  }, [snapshot, year]);

  if (!snapshot) return null;

  const minYear = owner?.startYear ?? year;
  const maxYear = Math.max(year, workingYear, new Date().getFullYear(), minYear);
  const save = () => {
    const payload: Record<string, string> = {};
    for (let month = 1; month <= 12; month += 1) {
      const value = (values[month] ?? '').trim();
      if (value !== '') payload[String(month)] = value;
    }
    void run('setUtmYear', { year, values: payload })
      .then(() => {
        setEditing(false);
        flash('success', `UTM del año ${year} actualizadas.`);
      })
      .catch(() => {});
  };
  const cancel = () => {
    setValues(utmValuesForSnapshot(snapshot, year));
    setEditing(false);
  };

  return (
    <Card className="sm:col-span-2">
      <CardHeader
        title="UTM por mes"
        actions={editing ? (
          <>
            <button
              type="button"
              onClick={cancel}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={save}
              className="px-3 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60"
            >
              Guardar UTM
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => setEditing(true)}
            className="px-3 py-2 text-xs font-semibold text-indigo-600 border border-indigo-200 rounded-lg hover:bg-indigo-50 disabled:opacity-60"
          >
            Editar UTM
          </button>
        )}
      />
      <CardBody>
        <p className="mb-3 text-xs text-slate-500">
          {editing
            ? 'Ingresa la UTM de cada mes como número entero. Deja un mes vacío para eliminarlo.'
            : year === 2026
              ? 'Los valores 2026 vienen precargados. Pulsa Editar UTM solo si necesitas modificarlos.'
              : 'Valores usados para reajustar el remanente de IVA del mes anterior. Pulsa Editar UTM para modificarlos.'}
        </p>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <select
            aria-label="Año de la UTM"
            className={`${inputClass} w-28`}
            value={year}
            disabled={editing || busy}
            onChange={(event) => {
              setYear(Number(event.currentTarget.value));
              setEditing(false);
            }}
          >
            {yearOptions(minYear, maxYear + 1).map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </div>
        <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
          {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
            <div key={month} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {monthName(month)}
              </span>
              {editing ? (
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  aria-label={monthName(month)}
                  className={`${inputClass} w-40 text-right`}
                  placeholder="0"
                  value={values[month] ?? ''}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setValues((current) => ({ ...current, [month]: value }));
                  }}
                />
              ) : (
                <span className={`text-sm font-semibold ${values[month] ? 'text-slate-800' : 'text-slate-400'}`}>
                  {values[month] || 'Sin configurar'}
                </span>
              )}
            </div>
          ))}
        </div>
      </CardBody>
    </Card>
  );
}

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

function sameModules(left: AppModuleId[], right: AppModuleId[]) {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

function ModuleSettingsCard() {
  const { snapshot, run, busy, flash } = useApp();
  const enabled = snapshot ? settingsEnabledModules(snapshot.settings) : [...ALL_MODULE_IDS];
  const enabledKey = enabled.join('|');
  const [selected, setSelected] = useState<AppModuleId[]>(enabled);

  useEffect(() => {
    setSelected(enabled);
  }, [enabledKey]);

  if (!snapshot) return null;

  const dirty = !sameModules(selected, enabled);
  const canSave = selected.length > 0 && !busy;
  const secondaryButton = 'px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-slate-50 disabled:opacity-60';
  const primaryButton = 'px-3 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60';

  const toggle = (id: AppModuleId) => {
    setSelected((current) => {
      const next = new Set<AppModuleId>(current);
      if (next.has(id)) {
        next.delete(id);
        ALL_MODULE_IDS.forEach((moduleId) => {
          if (dependenciesFor(moduleId).includes(id)) next.delete(moduleId);
        });
      } else {
        next.add(id);
        dependenciesFor(id).forEach((dependency) => next.add(dependency));
      }
      return expandModules([...next]);
    });
  };

  const save = () => {
    if (!canSave) return;
    void run('setEnabledModules', { modules: selected })
      .then(() => flash('success', 'Módulos de la aplicación actualizados.'))
      .catch(() => {});
  };

  const presets: Array<{ preset: ModulePreset; label: string }> = [
    { preset: 'tributario', label: 'Solo tributario' },
    { preset: 'financiero', label: 'Solo financiero' },
    { preset: 'todo', label: 'Habilitar todo' },
  ];

  return (
    <Card className="sm:col-span-2">
      <CardHeader
        title="Módulos habilitados"
        actions={dirty ? (
          <>
            <button type="button" onClick={() => setSelected(enabled)} className={secondaryButton}>
              Descartar
            </button>
            <button type="button" disabled={!canSave} onClick={save} className={primaryButton}>
              Guardar módulos
            </button>
          </>
        ) : undefined}
      />
      <CardBody>
        <p className="mb-3 text-xs leading-relaxed text-slate-500">
          Activa solo las áreas que usa la empresa para separar la operación tributaria de la financiera.
          Los módulos deshabilitados se ocultan y sus rutas quedan bloqueadas, pero no se elimina ningún dato.
        </p>
        <div className="mb-5 flex flex-wrap items-center gap-2">
          {presets.map((item) => (
            <button
              key={item.preset}
              type="button"
              disabled={busy}
              onClick={() => setSelected(presetModules(item.preset))}
              className={secondaryButton}
            >
              {item.label}
            </button>
          ))}
          <span className="text-[11px] text-slate-400">
            “Solo financiero” incluye los módulos de contabilidad general.
          </span>
        </div>
        <div className="space-y-5">
          {MODULE_GROUPS.map((group) => (
            <section key={group.id}>
              <div className="mb-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">{group.label}</h3>
                <p className="mt-0.5 text-[11px] text-slate-400">{group.description}</p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {modulesForGroup(group.id).map((module) => {
                  const checked = selected.includes(module.id);
                  return (
                    <label
                      key={module.id}
                      className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition ${
                        checked ? 'border-indigo-300 bg-indigo-50/50' : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600"
                        checked={checked}
                        disabled={busy}
                        onChange={() => toggle(module.id)}
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-slate-800">{module.label}</span>
                        <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-500">{module.description}</span>
                        {module.id === 'financial-ratios' && (
                          <span className="mt-1 block text-[10px] font-semibold uppercase tracking-wide text-amber-600">
                            Requiere ambos módulos NIIF
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
        {selected.length === 0 && (
          <p className="mt-4 text-xs font-semibold text-red-600">
            Debes habilitar al menos un módulo para guardar.
          </p>
        )}
      </CardBody>
    </Card>
  );
}


export function SystemConfigPage() {
  const { snapshot, run, busy, flash } = useApp();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [periodYear, setPeriodYear] = useState<number | null>(null);
  const [periodMonth, setPeriodMonth] = useState(1);
  const [reopenTarget, setReopenTarget] = useState<{ year: number; month: number } | null>(null);

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const owner = activeOwner(snapshot);
  const showSystemJournalsExport = isModuleEnabled(snapshot.settings, 'system-journals');
  const showTaxBalanceExport = isModuleEnabled(snapshot.settings, 'tax-balance');
  const showOtherTaxes = isModuleEnabled(snapshot.settings, 'documents');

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

  const selectedYear = periodYear ?? snapshot.settings.workingYear;
  const closedPeriods = owner
    ? (snapshot.periods ?? [])
      .filter((period) => period.ownerId === owner.id && period.reopenedAt === null)
      .sort((left, right) => right.year - left.year || right.month - left.month)
    : [];
  const selectedClosed = closedPeriods.some((period) => period.year === selectedYear && period.month === periodMonth);

  const handleClosePeriod = () => {
    void run('closePeriod', { year: selectedYear, month: periodMonth })
      .then(() => flash('success', `Periodo ${String(periodMonth).padStart(2, '0')}/${selectedYear} cerrado correctamente.`))
      .catch(() => {});
  };

  const handleReopenPeriod = () => {
    if (!reopenTarget) return;
    void run('reopenPeriod', reopenTarget)
      .then(() => {
        flash('success', `Periodo ${String(reopenTarget.month).padStart(2, '0')}/${reopenTarget.year} reabierto.`);
        setReopenTarget(null);
      })
      .catch(() => {});
  };

  const buttonClass = 'px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-slate-50 disabled:opacity-60';
  const linkClass = 'inline-block px-3 py-2 text-xs font-semibold text-indigo-600 border border-indigo-200 rounded-lg hover:bg-indigo-50';

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <PageHeader title="Configuración del sistema" subtitle="Módulos, respaldos, importaciones y exportaciones" />
      <div className="grid gap-4 sm:grid-cols-2">
        <ModuleSettingsCard />

        <Card>
          <CardHeader title="Estado actual" />
          <CardBody>
            <dl className="space-y-3 text-xs">
              <div>
                <dt className="font-semibold uppercase tracking-wide text-slate-500">Año de trabajo</dt>
                <dd className="mt-1 text-sm text-slate-900">{snapshot.settings.workingYear}</dd>
              </div>
              <div>
                <dt className="font-semibold uppercase tracking-wide text-slate-500">Empresa activa</dt>
                <dd className="mt-1 text-sm text-slate-900">
                  {owner ? `${owner.name} · ${owner.rut}` : 'Sin empresa activa'}
                </dd>
              </div>
            </dl>
          </CardBody>
        </Card>

        <UtmYearCard />

        <Card>
          <CardHeader title="Cierre de períodos" />
          <CardBody>
            <p className="mb-3 text-xs text-slate-500">
              Un período cerrado no admite nuevos movimientos ni ediciones. El cierre es secuencial:
              debes cerrar primero los meses anteriores.
            </p>
            <div className="mb-4 flex flex-wrap gap-2">
              <select
                aria-label="Año del periodo"
                className={`${inputClass} w-28`}
                value={selectedYear}
                onChange={(event) => setPeriodYear(Number(event.currentTarget.value))}
              >
                {yearOptions(owner?.startYear ?? selectedYear, selectedYear + 1).map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
              <select
                aria-label="Mes del periodo"
                className={`${inputClass} w-40 capitalize`}
                value={periodMonth}
                onChange={(event) => setPeriodMonth(Number(event.currentTarget.value))}
              >
                {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
                  <option key={month} value={month}>{monthName(month)}</option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || selectedClosed || !owner}
                onClick={handleClosePeriod}
                className="px-3 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60"
              >
                Cerrar periodo
              </button>
            </div>
            {closedPeriods.length === 0 ? (
              <p className="text-xs text-slate-500">No hay periodos cerrados para la empresa activa.</p>
            ) : (
              <ul className="space-y-1 text-xs text-slate-700">
                {closedPeriods.map((period) => (
                  <li key={period.id} className="flex items-center justify-between gap-3 rounded border border-slate-200 px-2 py-1">
                    <span>
                      {String(period.month).padStart(2, '0')}/{period.year} · Cerrado el {period.closedAt.slice(0, 10)}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setReopenTarget({ year: period.year, month: period.month })}
                      className="font-semibold text-indigo-600 hover:underline disabled:opacity-60"
                    >
                      Reabrir
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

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

        {showOtherTaxes && (
          <Card>
            <CardHeader title="Otros impuestos" />
            <CardBody>
              <p className="mb-3 text-xs text-slate-500">
                Configura qué cuenta contable se usa para cada código de impuesto adicional en compras y ventas.
              </p>
              <Link to="/system/config/other-taxes" className={linkClass}>
                Configurar patrones de impuestos
              </Link>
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

        <Card className="sm:col-span-2">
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
        open={reopenTarget !== null}
        title="Reabrir periodo"
        onClose={() => setReopenTarget(null)}
        footer={
          <>
            <button type="button" onClick={() => setReopenTarget(null)} className={buttonClass}>
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleReopenPeriod}
              className="px-3 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60"
            >
              Confirmar reapertura
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-700">
          Al reabrir el periodo se permitirán nuevos movimientos y ediciones con fecha en ese mes.
          Los reportes emitidos con anterioridad podrían variar. ¿Deseas continuar?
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
    </div>
  );
}
