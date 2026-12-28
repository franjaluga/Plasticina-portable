import { useEffect, useState } from 'react';
import { Card, CardBody, CardHeader } from '../../../components';
import {
  ALL_MODULE_IDS,
  DEFAULT_MODULE_IDS,
  MODULE_GROUPS,
  dependenciesFor,
  expandModules,
  modulesForGroup,
  normalizeCountry,
  presetModules,
  settingsEnabledModules,
} from '../../../lib/modules';
import type { AppModuleId, CountryCode, ModulePreset } from '../../../lib/modules';
import { CountrySelector } from '../../home/CountrySelector';
import { useApp } from '../../../state/AppContext';

function sameModules(left: AppModuleId[], right: AppModuleId[]) {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

export function ModulesPanel() {
  const { snapshot, run, busy, flash } = useApp();
  const enabled = snapshot ? settingsEnabledModules(snapshot.settings) : [...DEFAULT_MODULE_IDS];
  const enabledKey = enabled.join('|');
  const [selected, setSelected] = useState<AppModuleId[]>(enabled);
  const savedCountry = normalizeCountry(snapshot?.settings.country);
  const [country, setCountrySelection] = useState<CountryCode>(savedCountry ?? 'CL');
  const [reconfigOpen, setReconfigOpen] = useState(false);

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

  const applyCountry = () => {
    if (!countryDirty || busy) return;
    void run('setCountry', { country })
      .then(() => flash('success', 'País actualizado. Los módulos se ajustaron para tu caso.'))
      .catch(() => {});
  };

  const countryOptions: Array<{ value: CountryCode; label: string; description: string }> = [
    { value: 'CL', label: 'Chile', description: 'Tributación chilena, contabilidad y finanzas.' },
    { value: 'other', label: 'Otro país', description: 'Igual que Chile, sin UTM, centralización de IVA ni libro de caja 14D.' },
    { value: 'manual', label: 'Configuración manual', description: 'Todos los módulos habilitados, sin tema regional. Ajústalos a mano.' },
  ];

  const presets: Array<{ preset: ModulePreset; label: string }> = [
    { preset: 'tributario', label: 'Solo tributario' },
    { preset: 'financiero', label: 'Solo financiero' },
    { preset: 'todo', label: 'Habilitar todo' },
  ];

  return (
    <Card>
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
        <section className="mb-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">País de uso</h3>
          <p className="mb-3 mt-1 text-xs leading-relaxed text-slate-500">
            Al aplicar un país distinto se reemplazan los módulos habilitados por los de ese país.
            Después puedes ajustar los módulos a mano como siempre.
          </p>
          <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label="País de uso">
            {countryOptions.map((option) => {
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
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!countryDirty || busy}
              onClick={applyCountry}
              className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Aplicar país
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setReconfigOpen(true)}
              className={secondaryButton}
            >
              Volver a configurar región
            </button>
          </div>
        </section>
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
      {reconfigOpen && (
        <CountrySelector
          initialCountry={savedCountry}
          dismissible
          onClose={() => setReconfigOpen(false)}
        />
      )}
    </Card>
  );
}
