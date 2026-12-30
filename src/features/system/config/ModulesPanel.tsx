import { useEffect, useState } from 'react';
import { Card, CardBody, CardHeader, Modal } from '../../../components';
import {
  ALL_MODULE_IDS,
  DEFAULT_MODULE_IDS,
  MODULE_GROUPS,
  dependenciesFor,
  expandModules,
  moduleById,
  modulesForGroup,
  normalizeCountry,
  presetModules,
  presetModulesForCountry,
  settingsEnabledModules,
} from '../../../lib/modules';
import type { AppModuleId, CountryCode, ModulePreset } from '../../../lib/modules';
import { useApp } from '../../../state/AppContext';
import { systemPrimaryButton, systemSecondaryButton } from './buttonClasses';

function sameModules(left: AppModuleId[], right: AppModuleId[]) {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

const COUNTRY_OPTIONS: Array<{ value: CountryCode; label: string; description: string }> = [
  { value: 'CL', label: 'Chile', description: 'Tributación chilena, contabilidad y finanzas.' },
  { value: 'other', label: 'Otro país', description: 'Igual que Chile, sin UTM, centralización de IVA ni libro de caja 14D.' },
  { value: 'manual', label: 'Configuración manual', description: 'Todos los módulos habilitados, sin tema regional. Ajústalos a mano.' },
];

const PRESETS: Array<{ preset: ModulePreset; label: string }> = [
  { preset: 'tributario', label: 'Solo tributario' },
  { preset: 'financiero', label: 'Solo financiero' },
  { preset: 'todo', label: 'Habilitar todo' },
];

export function ModulesPanel() {
  const { snapshot, run, busy, flash } = useApp();
  const enabled = snapshot ? settingsEnabledModules(snapshot.settings) : [...DEFAULT_MODULE_IDS];
  const enabledKey = enabled.join('|');
  const [selected, setSelected] = useState<AppModuleId[]>(enabled);
  const savedCountry = normalizeCountry(snapshot?.settings.country);
  const [country, setCountrySelection] = useState<CountryCode>(savedCountry ?? 'CL');
  const [countryConfirmOpen, setCountryConfirmOpen] = useState(false);

  useEffect(() => {
    setSelected(enabled);
  }, [enabledKey]);

  useEffect(() => {
    if (savedCountry) setCountrySelection(savedCountry);
  }, [savedCountry]);

  if (!snapshot) return null;

  const dirty = !sameModules(selected, enabled);
  const countryDirty = country !== savedCountry;
  const canSave = selected.length > 0 && !busy;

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

  const applyCountry = () => {
    if (!countryDirty || busy) return;
    void run('setCountry', { country })
      .then(() => {
        flash('success', 'País actualizado. Los módulos se ajustaron para tu caso.');
        setCountryConfirmOpen(false);
      })
      .catch(() => {});
  };

  const countryPreset = presetModulesForCountry(country);
  const countryAdded = countryPreset.filter((id) => !enabled.includes(id));
  const countryRemoved = enabled.filter((id) => !countryPreset.includes(id));
  const moduleLabel = (id: AppModuleId) => moduleById(id)?.label ?? id;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="País de uso"
          subtitle="Al aplicar un país se reemplazan los módulos habilitados por los de ese país. Después puedes ajustarlos a mano."
        />
        <CardBody>
          <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label="País de uso">
            {COUNTRY_OPTIONS.map((option) => {
              const isSelected = country === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={isSelected}
                  disabled={busy}
                  onClick={() => setCountrySelection(option.value)}
                  className={`rounded-lg border px-3 py-3 text-left transition ${
                    isSelected ? 'border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500' : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <span className={`block text-xs font-semibold ${isSelected ? 'text-indigo-700' : 'text-slate-700'}`}>
                    {option.label}
                    {savedCountry === option.value ? ' · actual' : ''}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-500">{option.description}</span>
                </button>
              );
            })}
          </div>
          <div className="mt-3">
            <button
              type="button"
              disabled={!countryDirty || busy}
              onClick={() => setCountryConfirmOpen(true)}
              className={systemPrimaryButton}
            >
              Aplicar país
            </button>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Módulos habilitados"
          subtitle={`${selected.length} de ${ALL_MODULE_IDS.length} módulos habilitados`}
        />
        <CardBody>
          <p className="mb-3 text-xs leading-relaxed text-slate-500">
            Activa solo las áreas que usa la empresa para separar la operación tributaria de la financiera.
            Los módulos deshabilitados se ocultan y sus rutas quedan bloqueadas, pero no se elimina ningún dato.
          </p>
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Vista rápida:</span>
            {PRESETS.map((item) => {
              const isActive = sameModules(selected, presetModules(item.preset));
              return (
                <button
                  key={item.preset}
                  type="button"
                  aria-pressed={isActive}
                  disabled={busy}
                  onClick={() => setSelected(presetModules(item.preset))}
                  className={isActive
                    ? 'px-3 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg disabled:opacity-60'
                    : systemSecondaryButton}
                >
                  {item.label}
                </button>
              );
            })}
            <span className="text-[11px] text-slate-400">
              “Solo financiero” incluye los módulos de contabilidad general. Los presets reemplazan la selección no guardada.
            </span>
          </div>
          <div className="space-y-5">
            {MODULE_GROUPS.map((group) => {
              const groupModules = modulesForGroup(group.id);
              const groupSelected = groupModules.filter((module) => selected.includes(module.id)).length;
              return (
                <section key={group.id}>
                  <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">{group.label}</h3>
                      <p className="mt-0.5 text-[11px] text-slate-400">{group.description}</p>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-500">{groupSelected} de {groupModules.length}</span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {groupModules.map((module) => {
                      const checked = selected.includes(module.id);
                      const dependencies = dependenciesFor(module.id);
                      const dependents = ALL_MODULE_IDS.filter((id) => dependenciesFor(id).includes(module.id));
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
                            {dependencies.length > 0 && (
                              <span className="mt-1 block text-[10px] font-semibold uppercase tracking-wide text-amber-600">
                                Requiere {dependencies.map(moduleLabel).join(' y ')}
                              </span>
                            )}
                            {dependents.length > 0 && (
                              <span className="mt-0.5 block text-[10px] text-slate-400">
                                Lo requiere: {dependents.map(moduleLabel).join(', ')}
                              </span>
                            )}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
          {selected.length === 0 && (
            <p className="mt-4 text-xs font-semibold text-red-600">
              Debes habilitar al menos un módulo para guardar.
            </p>
          )}
          {dirty && (
            <div className="sticky bottom-4 z-10 mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-white px-4 py-3 shadow-lg">
              <p className="text-xs font-semibold text-slate-700">
                Cambios sin guardar · {selected.length} de {ALL_MODULE_IDS.length} módulos
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => setSelected(enabled)} className={systemSecondaryButton}>
                  Descartar
                </button>
                <button type="button" disabled={!canSave} onClick={save} className={systemPrimaryButton}>
                  Guardar módulos
                </button>
              </div>
            </div>
          )}
        </CardBody>
      </Card>

      <Modal
        open={countryConfirmOpen}
        title="Aplicar país"
        onClose={() => setCountryConfirmOpen(false)}
        footer={
          <>
            <button type="button" onClick={() => setCountryConfirmOpen(false)} className={systemSecondaryButton}>
              Cancelar
            </button>
            <button type="button" disabled={busy} onClick={applyCountry} className={systemPrimaryButton}>
              Confirmar y aplicar
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-700">
          Se reemplazarán los módulos habilitados por los del país seleccionado
          {savedCountry ? ` (${COUNTRY_OPTIONS.find((option) => option.value === savedCountry)?.label ?? savedCountry} actual)` : ''}.
        </p>
        {countryRemoved.length > 0 && (
          <p className="mt-3 text-xs text-slate-600">
            <span className="font-bold">Se deshabilitarán:</span> {countryRemoved.map(moduleLabel).join(', ')}.
          </p>
        )}
        {countryAdded.length > 0 && (
          <p className="mt-2 text-xs text-slate-600">
            <span className="font-bold">Se habilitarán:</span> {countryAdded.map(moduleLabel).join(', ')}.
          </p>
        )}
        <p className="mt-3 text-xs text-slate-500">No se elimina ningún dato; podrás reajustar los módulos después.</p>
      </Modal>
    </div>
  );
}
