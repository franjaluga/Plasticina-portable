import { Link, useSearchParams } from 'react-router-dom';
import { Icon, PageHeader } from '../../components';
import type { IconName } from '../../components';
import { isModuleEnabled } from '../../lib/modules';
import { activeOwner } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import { ContaRjPanel } from './config/ContaRjPanel';
import { DatabaseUtilitiesPanel } from './config/DatabaseUtilitiesPanel';
import { ModulesPanel } from './config/ModulesPanel';
import { PeriodsPanel } from './config/PeriodsPanel';
import { UtmPanel } from './config/UtmPanel';
import { TaxPatternsPanel } from './TaxPatternsPanel';

type ConfigTab = 'modulos' | 'tributario' | 'periodos' | 'utilidades' | 'compatibilidad';
type TaxSubTab = 'utm' | 'patrones';

interface ConfigTabDef {
  id: ConfigTab;
  label: string;
  icon: IconName;
  disabledReason?: string;
}

const CONFIG_TABS: ConfigTab[] = ['modulos', 'tributario', 'periodos', 'utilidades', 'compatibilidad'];

function isConfigTab(value: string | null): value is ConfigTab {
  return value !== null && CONFIG_TABS.includes(value as ConfigTab);
}

export function SystemConfigPage() {
  const { snapshot } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const owner = activeOwner(snapshot);
  const utmEnabled = isModuleEnabled(snapshot.settings, 'utm');
  const patternsEnabled = isModuleEnabled(snapshot.settings, 'documents');
  const tributarioEnabled = utmEnabled || patternsEnabled;
  const contaRjEnabled = isModuleEnabled(snapshot.settings, 'conta-rj-import');

  const tabDefs: ConfigTabDef[] = [
    { id: 'modulos', label: 'Módulos', icon: 'settings' },
    {
      id: 'tributario',
      label: 'Tributario',
      icon: 'calculator',
      disabledReason: tributarioEnabled ? undefined : 'Tributario está deshabilitado: habilita UTM por mes o Documentos en Módulos para usar esta sección.',
    },
    { id: 'periodos', label: 'Períodos', icon: 'clock' },
    { id: 'utilidades', label: 'Datos y respaldos', icon: 'database' },
    {
      id: 'compatibilidad',
      label: 'Compatibilidad',
      icon: 'upload',
      disabledReason: contaRjEnabled ? undefined : 'Compatibilidad está deshabilitada: habilita Importar desde ContaRJ en Módulos para usar esta sección.',
    },
  ];

  const rawTab = searchParams.get('tab');
  const requestedTab: ConfigTab = isConfigTab(rawTab) ? rawTab : 'modulos';
  const requestedDef = tabDefs.find((tab) => tab.id === requestedTab);
  const blockedDef = requestedDef?.disabledReason !== undefined ? requestedDef : undefined;
  const activeTab: ConfigTab = blockedDef ? 'modulos' : requestedTab;
  const disabledTabs = tabDefs.filter((tab) => tab.disabledReason !== undefined);
  const activeSub: TaxSubTab = patternsEnabled && (!utmEnabled || searchParams.get('sub') === 'patrones')
    ? 'patrones'
    : 'utm';

  const selectTab = (tab: ConfigTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    if (tab === 'tributario') {
      const sub: TaxSubTab = patternsEnabled && (!utmEnabled || next.get('sub') === 'patrones')
        ? 'patrones'
        : 'utm';
      next.set('sub', sub);
    } else {
      next.delete('sub');
    }
    setSearchParams(next, { replace: true });
  };

  const selectSub = (sub: TaxSubTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', 'tributario');
    next.set('sub', sub);
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <PageHeader title="Configuración del sistema" subtitle="Módulos, tributación, períodos y respaldos" />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/60 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 flex-none items-center justify-center rounded-lg bg-indigo-600 text-on-accent">
            <Icon name="user" className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">Empresa activa</p>
            <p className="truncate text-sm font-bold text-slate-800">
              {owner ? `${owner.name} · ${owner.rut}` : 'Sin empresa activa'}
              <span className="ml-2 text-xs font-normal text-slate-500">Año de trabajo {snapshot.settings.workingYear}</span>
            </p>
          </div>
        </div>
        <Link
          to="/owners"
          className="rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-600 shadow-sm hover:bg-indigo-50"
        >
          Cambiar empresa
        </Link>
      </div>

      <div role="tablist" aria-label="Secciones de configuración" className="mb-4 flex gap-2 overflow-x-auto whitespace-nowrap rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
        {tabDefs.map((tab) => {
          const isActive = activeTab === tab.id;
          const isDisabled = tab.disabledReason !== undefined;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`config-tab-${tab.id}`}
              disabled={isDisabled}
              aria-selected={isActive && !isDisabled}
              aria-controls={isDisabled ? undefined : `config-panel-${tab.id}`}
              aria-label={isDisabled ? `${tab.label}. ${tab.disabledReason}` : undefined}
              title={tab.disabledReason}
              onClick={() => {
                if (!isDisabled) selectTab(tab.id);
              }}
              className={`flex flex-none items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                isActive && !isDisabled
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : isDisabled
                    ? 'cursor-not-allowed text-slate-500'
                    : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon name={isDisabled ? 'lock' : tab.icon} className={`h-4 w-4 ${isDisabled ? 'text-slate-400' : ''}`} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {!blockedDef && disabledTabs.length > 0 && (
        <p className="mb-4 -mt-2 text-[11px] leading-relaxed text-slate-500">
          {disabledTabs.map((tab) => tab.disabledReason).join(' ')}
        </p>
      )}

      <div role="tabpanel" id={`config-panel-${activeTab}`} aria-labelledby={`config-tab-${activeTab}`}>
        {blockedDef && (
          <div role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800">
            {blockedDef.disabledReason}
          </div>
        )}
        {activeTab === 'modulos' ? <ModulesPanel />
        : activeTab === 'periodos' ? <PeriodsPanel />
        : activeTab === 'utilidades' ? <DatabaseUtilitiesPanel />
        : activeTab === 'compatibilidad' ? <ContaRjPanel />
        : (
          <div className="space-y-4">
            {utmEnabled && patternsEnabled && (
              <div role="tablist" aria-label="Configuración tributaria" className="flex gap-2">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSub === 'utm'}
                  onClick={() => selectSub('utm')}
                  className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                    activeSub === 'utm'
                      ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  UTM por mes
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSub === 'patrones'}
                  onClick={() => selectSub('patrones')}
                  className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                    activeSub === 'patrones'
                      ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Patrones de impuestos
                </button>
              </div>
            )}
            {activeSub === 'patrones' && patternsEnabled
              ? <TaxPatternsPanel />
              : utmEnabled ? <UtmPanel /> : null}
          </div>
        )}
      </div>
    </div>
  );
}
