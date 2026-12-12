import { Link, useSearchParams } from 'react-router-dom';
import { Icon, PageHeader } from '../../components';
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

const TAB_LABELS: Record<ConfigTab, string> = {
  modulos: 'Módulos',
  tributario: 'Tributario',
  periodos: 'Períodos',
  utilidades: 'Utilidades BBDD',
  compatibilidad: 'Utilidades adicionales',
};

const CONFIG_TABS: ConfigTab[] = ['modulos', 'tributario', 'periodos', 'compatibilidad', 'utilidades'];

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

  const rawTab = searchParams.get('tab');
  const activeTab: ConfigTab = isConfigTab(rawTab) && rawTab !== 'tributario' && rawTab !== 'compatibilidad'
    ? rawTab
    : rawTab === 'compatibilidad' && contaRjEnabled
      ? 'compatibilidad'
      : rawTab === 'tributario' && tributarioEnabled
        ? 'tributario'
        : 'modulos';
  const activeSub: TaxSubTab = patternsEnabled && (!utmEnabled || searchParams.get('sub') === 'patrones')
    ? 'patrones'
    : 'utm';

  const visibleTabs = CONFIG_TABS.filter((tab) => (
    (tab !== 'tributario' || tributarioEnabled)
    && (tab !== 'compatibilidad' || contaRjEnabled)
  ));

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
      <PageHeader title="Configuración del sistema" subtitle="Empresa, módulos, tributación y respaldos" />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-indigo-600 text-on-accent">
            <Icon name="user" className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">Empresa activa</p>
            <p className="truncate text-sm font-bold text-slate-800">
              {owner ? `${owner.name} · ${owner.rut}` : 'Sin empresa activa'}
            </p>
            <p className="text-xs text-slate-500">Año de trabajo {snapshot.settings.workingYear}</p>
          </div>
        </div>
        <Link
          to="/owners"
          className="rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs font-semibold text-indigo-600 shadow-sm hover:bg-indigo-50"
        >
          Cambiar empresa
        </Link>
      </div>

      <div role="tablist" aria-label="Secciones de configuración" className="mb-4 flex gap-2 overflow-x-auto whitespace-nowrap rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
        {visibleTabs.map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={activeTab === tab}
            onClick={() => selectTab(tab)}
            className={`flex-none rounded-lg px-3 py-2 text-xs font-semibold transition ${
              activeTab === tab
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {TAB_LABELS[tab]}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {activeTab === 'modulos' && <ModulesPanel />}
        {activeTab === 'periodos' && <PeriodsPanel />}
        {activeTab === 'utilidades' && <DatabaseUtilitiesPanel />}
        {activeTab === 'compatibilidad' && <ContaRjPanel />}
        {activeTab === 'tributario' && (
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
