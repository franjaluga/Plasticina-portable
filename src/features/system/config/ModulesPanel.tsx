import { useEffect, useState } from 'react';
import { Card, CardBody, CardHeader } from '../../../components';
import {
  ALL_MODULE_IDS,
  DEFAULT_MODULE_IDS,
  MODULE_GROUPS,
  dependenciesFor,
  expandModules,
  modulesForGroup,
  presetModules,
  settingsEnabledModules,
} from '../../../lib/modules';
import type { AppModuleId, ModulePreset } from '../../../lib/modules';
import { useApp } from '../../../state/AppContext';

function sameModules(left: AppModuleId[], right: AppModuleId[]) {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

export function ModulesPanel() {
  const { snapshot, run, busy, flash } = useApp();
  const enabled = snapshot ? settingsEnabledModules(snapshot.settings) : [...DEFAULT_MODULE_IDS];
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
