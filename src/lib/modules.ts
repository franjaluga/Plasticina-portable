import type { CountryCode, Settings } from '../types/api';

export type { CountryCode };

export type AppModuleId =
  | 'documents'
  | 'document-book-detail'
  | 'utm'
  | 'tax-balance'
  | 'quick-journals'
  | 'cash-book'
  | 'audit'
  | 'manual-journals'
  | 'system-journals'
  | 'ledger'
  | 'payments'
  | 'niif-financial-position'
  | 'niif-income-statement'
  | 'financial-ratios'
  | 'conta-rj-import';

export type AppModuleGroupId = 'tributario' | 'contabilidad' | 'financiero' | 'utilidades';

export interface AppModuleDefinition {
  id: AppModuleId;
  group: AppModuleGroupId;
  label: string;
  description: string;
  routes: string[];
  routePatterns?: RegExp[];
  hub: boolean;
}

export interface AppModuleGroup {
  id: AppModuleGroupId;
  label: string;
  description: string;
}

export type ModulePreset = 'tributario' | 'financiero' | 'todo';

export const MODULE_GROUPS: AppModuleGroup[] = [
  {
    id: 'tributario',
    label: 'Tributario',
    description: 'Documentos, IVA, balances y libros con enfoque tributario.',
  },
  {
    id: 'contabilidad',
    label: 'Contabilidad',
    description: 'Asientos, libros, auditoría y cobros o pagos de uso contable general.',
  },
  {
    id: 'financiero',
    label: 'Financiero',
    description: 'Estados financieros NIIF y ratios de análisis financiero.',
  },
  {
    id: 'utilidades',
    label: 'Utilidades adicionales',
    description: 'Conjunto de herramientas de compatibilidad de datos.',
  },
];

export const MODULES: AppModuleDefinition[] = [
  {
    id: 'documents',
    group: 'tributario',
    label: 'Documentos tributarios V/C',
    description: 'Ingreso manual, importador CSV, contabilización y libro de compras y ventas.',
    routes: [
      '/ingress/manual',
      '/ingress/import',
      '/vc-documents/create',
      '/vc-documents/pendientes',
      '/vc-documents/contabilizados',
      '/accounting/documents',
      '/accounting/analytics',
      '/system/config/other-taxes',
    ],
    hub: true,
  },
  {
    id: 'document-book-detail',
    group: 'tributario',
    label: 'Detalle de libro de compras y ventas',
    description: 'Muestra una columna por impuesto en el libro y CSV, en reemplazo de Otros impuestos (+).',
    routes: [],
    hub: false,
  },
  {
    id: 'utm',
    group: 'tributario',
    label: 'UTM por mes',
    description: 'Configuración mensual de la UTM para reajustar remanentes de IVA.',
    routes: [],
    hub: false,
  },
  {
    id: 'tax-balance',
    group: 'tributario',
    label: 'Balance tributario 8 columnas',
    description: 'Balance de comprobación tributaria con inventario y resultados.',
    routes: ['/vc-documents/balance-tributario', '/reports/balance-context'],
    hub: true,
  },
  {
    id: 'quick-journals',
    group: 'tributario',
    label: 'Centralización IVA',
    description: 'Asiento rápido mensual de IVA con remanente y reajuste por UTM.',
    routes: ['/accounting/quick-journals/iva', '/accounting/quick-journals/opening', '/accounting/quick-journals/custom'],
    hub: false,
  },
  {
    id: 'cash-book',
    group: 'tributario',
    label: 'Libro de Caja 14D',
    description: 'Libro de caja con base percibida y ajustes al cierre.',
    routes: ['/reports/cash-book'],
    hub: true,
  },
  {
    id: 'audit',
    group: 'contabilidad',
    label: 'Auditoría de documentos y asientos',
    description: 'Revisión de documentos V/C, asientos y estado de cuadre.',
    routes: ['/accounting/audit', '/accounting/reports/audit'],
    hub: true,
  },
  {
    id: 'manual-journals',
    group: 'contabilidad',
    label: 'Asientos manuales',
    description: 'Creación y edición de asientos de partida doble.',
    routes: ['/accounting/manual-journals'],
    hub: false,
  },
  {
    id: 'system-journals',
    group: 'contabilidad',
    label: 'Asientos del sistema',
    description: 'Asientos generados desde documentos, con edición y exportación CSV.',
    routes: ['/accounting/system-journals'],
    routePatterns: [/^\/accounting\/journals\/\d+\/edit$/],
    hub: true,
  },
  {
    id: 'ledger',
    group: 'contabilidad',
    label: 'Libro Mayor',
    description: 'Movimientos, cargos y abonos por cuenta contable.',
    routes: ['/accounting/ledger', '/reports/ledger-context'],
    hub: true,
  },
  {
    id: 'payments',
    group: 'contabilidad',
    label: 'Cobros y pagos',
    description: 'Saldos pendientes de clientes y proveedores, y registro de pagos.',
    routes: ['/accounting/payments'],
    hub: true,
  },
  {
    id: 'niif-financial-position',
    group: 'financiero',
    label: 'Estado de situación financiera NIIF',
    description: 'ESF NIIF Pyme con equivalencias de cuentas.',
    routes: ['/reports/financial-position-niif'],
    hub: true,
  },
  {
    id: 'niif-income-statement',
    group: 'financiero',
    label: 'Estado de resultados NIIF',
    description: 'Resultados por función o naturaleza con equivalencias de cuentas.',
    routes: ['/reports/income-statement'],
    hub: true,
  },
  {
    id: 'financial-ratios',
    group: 'financiero',
    label: 'Ratios financieros',
    description: 'Indicadores calculados desde el ESF y el estado de resultados NIIF.',
    routes: ['/reports/financial-ratios'],
    hub: true,
  },
  {
    id: 'conta-rj-import',
    group: 'utilidades',
    label: 'Importar desde ContaRJ',
    description: 'Convierte libros diarios exportados desde ContaRJ y los envía al importador de asientos.',
    routes: [],
    hub: false,
  },
];

const MODULE_DEPENDENCIES: Partial<Record<AppModuleId, AppModuleId[]>> = {
  'quick-journals': ['utm'],
  'financial-ratios': ['niif-financial-position', 'niif-income-statement'],
};

const MODULE_BY_ID = new Map(MODULES.map((module) => [module.id, module]));
const VALID_IDS = new Set<AppModuleId>(MODULES.map((module) => module.id));
export const ALL_MODULE_IDS: AppModuleId[] = MODULES.map((module) => module.id);
export const DEFAULT_MODULE_IDS: AppModuleId[] = ALL_MODULE_IDS.filter((id) => id !== 'conta-rj-import');

export const COUNTRY_PRESETS: Record<CountryCode, AppModuleId[]> = {
  CL: [...DEFAULT_MODULE_IDS],
  other: [
    'documents',
    'document-book-detail',
    'tax-balance',
    'audit',
    'manual-journals',
    'system-journals',
    'ledger',
    'payments',
    'niif-financial-position',
    'niif-income-statement',
    'financial-ratios',
  ],
  manual: [...ALL_MODULE_IDS],
};

export function normalizeCountry(value: unknown): CountryCode | null {
  return value === 'CL' || value === 'other' || value === 'manual' ? value : null;
}

export function presetModulesForCountry(country: CountryCode): AppModuleId[] {
  return expandModules(COUNTRY_PRESETS[country]);
}

const PREFIX_RULES = MODULES.flatMap((module) => (
  module.routes.map((route) => ({ module: module.id, route }))
));
const PATTERN_RULES = MODULES.flatMap((module) => (
  (module.routePatterns ?? []).map((pattern) => ({ module: module.id, pattern }))
));

export function moduleById(id: string | null | undefined): AppModuleDefinition | null {
  if (!id) return null;
  return MODULE_BY_ID.get(id as AppModuleId) ?? null;
}

export function expandModules(ids: readonly string[]): AppModuleId[] {
  const selected = new Set<AppModuleId>();
  ids.forEach((id) => {
    if (VALID_IDS.has(id as AppModuleId)) selected.add(id as AppModuleId);
  });
  let changed = true;
  while (changed) {
    changed = false;
    selected.forEach((id) => {
      (MODULE_DEPENDENCIES[id] ?? []).forEach((dependency) => {
        if (selected.has(dependency)) return;
        selected.add(dependency);
        changed = true;
      });
    });
  }
  return ALL_MODULE_IDS.filter((id) => selected.has(id));
}

export function settingsEnabledModules(settings: Settings | null | undefined): AppModuleId[] {
  if (!settings || !Array.isArray(settings.enabledModules)) return [...DEFAULT_MODULE_IDS];
  return expandModules(settings.enabledModules);
}

export function isModuleEnabled(settings: Settings | null | undefined, id: AppModuleId): boolean {
  return settingsEnabledModules(settings).includes(id);
}

export function modulesForGroup(group: AppModuleGroupId): AppModuleDefinition[] {
  return MODULES.filter((module) => module.group === group);
}

export function isGroupEnabled(settings: Settings | null | undefined, group: AppModuleGroupId): boolean {
  return modulesForGroup(group).some((module) => isModuleEnabled(settings, module.id));
}

export function presetModules(preset: ModulePreset): AppModuleId[] {
  if (preset === 'todo') return [...ALL_MODULE_IDS];
  if (preset === 'tributario') return expandModules(modulesForGroup('tributario').map((module) => module.id));
  return expandModules([
    ...modulesForGroup('contabilidad').map((module) => module.id),
    ...modulesForGroup('financiero').map((module) => module.id),
  ]);
}

export function moduleForPath(pathname: string): AppModuleId | null {
  let best: AppModuleId | null = null;
  let bestLength = -1;
  PREFIX_RULES.forEach((rule) => {
    const matches = pathname === rule.route || pathname.startsWith(`${rule.route}/`);
    if (!matches || rule.route.length <= bestLength) return;
    best = rule.module;
    bestLength = rule.route.length;
  });
  if (best) return best;
  const pattern = PATTERN_RULES.find((rule) => rule.pattern.test(pathname));
  return pattern ? pattern.module : null;
}

export function hubModules(): AppModuleDefinition[] {
  return MODULES.filter((module) => module.hub);
}

export function dependenciesFor(id: AppModuleId): AppModuleId[] {
  return MODULE_DEPENDENCIES[id] ?? [];
}
