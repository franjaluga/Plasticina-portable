import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import {
  ALL_MODULE_IDS,
  DEFAULT_MODULE_IDS,
  MODULE_GROUPS,
  expandModules,
  moduleForPath,
  presetModules,
} from '../src/lib/modules';
import type { Snapshot } from '../src/types/api';

const requireDesdeAqui = createRequire(import.meta.url);
const { MODULE_IDS, DEFAULT_MODULES, normalizeModules } = requireDesdeAqui('../electron/db/modules.cjs') as {
  MODULE_IDS: string[];
  DEFAULT_MODULES: string[];
  normalizeModules: (value: unknown) => string[];
};
const { createDatabase } = requireDesdeAqui('../electron/db/connection.cjs') as {
  createDatabase: (ruta?: string) => unknown;
};
const { createService } = requireDesdeAqui('../electron/db/service.cjs') as {
  createService: (db: unknown) => {
    getSnapshot: () => Snapshot;
    setEnabledModules: (payload: { modules: string[] }) => Snapshot;
    exportJson: () => string;
    importJson: (payload: { text: string }) => Snapshot;
  };
};

describe('registro de módulos', () => {
  it('mantiene los mismos identificadores en la interfaz y en el backend', () => {
    expect([...ALL_MODULE_IDS].sort()).toEqual([...MODULE_IDS].sort());
    expect([...DEFAULT_MODULE_IDS].sort()).toEqual([...DEFAULT_MODULES].sort());
    expect(DEFAULT_MODULE_IDS).not.toContain('conta-rj-import');
    expect(MODULE_GROUPS.map((group) => group.id)).toEqual(['tributario', 'contabilidad', 'financiero', 'utilidades']);
  });

  it('normaliza valores ausentes o inválidos con los módulos habilitados por defecto', () => {
    expect(normalizeModules(undefined)).toEqual(DEFAULT_MODULES);
    expect(normalizeModules(null)).toEqual(DEFAULT_MODULES);
    expect(normalizeModules('{"desconocido":true}')).toEqual(DEFAULT_MODULES);
    expect(normalizeModules(undefined)).not.toContain('conta-rj-import');
  });

  it('respeta una lista vacía y expande las dependencias de ratios', () => {
    expect(normalizeModules([])).toEqual([]);
    expect(normalizeModules(['financial-ratios'])).toEqual([
      'niif-financial-position',
      'niif-income-statement',
      'financial-ratios',
    ]);
  });

  it('resuelve rutas por el prefijo más específico', () => {
    expect(moduleForPath('/vc-documents/balance-tributario')).toBe('tax-balance');
    expect(moduleForPath('/vc-documents/balance-tributario/export-csv')).toBe('tax-balance');
    expect(moduleForPath('/vc-documents/pendientes')).toBe('documents');
    expect(moduleForPath('/accounting/documents/12')).toBe('documents');
    expect(moduleForPath('/system/config/other-taxes')).toBe('documents');
    expect(moduleForPath('/accounting/journals/12/edit')).toBe('system-journals');
    expect(moduleForPath('/accounting/journals/12/detail')).toBeNull();
    expect(moduleForPath('/accounting/quick-journals')).toBeNull();
    expect(moduleForPath('/accounting/quick-journals/iva')).toBe('quick-journals');
    expect(moduleForPath('/accounting/quick-journals/opening')).toBe('quick-journals');
    expect(moduleForPath('/system/config')).toBeNull();
    expect(moduleForPath('/reports/analytics')).toBeNull();
  });

  it('arma presets por área e incluye las dependencias necesarias', () => {
    expect(presetModules('tributario')).toEqual(expect.arrayContaining([
      'documents',
      'document-book-detail',
      'utm',
      'tax-balance',
      'quick-journals',
      'cash-book',
      'audit',
    ]));
    expect(presetModules('tributario')).not.toContain('financial-ratios');
    expect(presetModules('financiero')).toEqual(expect.arrayContaining([
      'manual-journals',
      'financial-ratios',
      'niif-financial-position',
      'niif-income-statement',
    ]));
    expect(expandModules(['payments'])).toEqual(['payments']);
    expect(expandModules(['quick-journals'])).toEqual(['utm', 'quick-journals']);
  });
});

describe('persistencia de módulos', () => {
  it('parte con los módulos habilitados por defecto y guarda la selección', () => {
    const servicio = createService(createDatabase(':memory:'));
    const inicial = servicio.getSnapshot();
    expect(inicial.settings.enabledModules).toEqual(DEFAULT_MODULES);

    const actualizado = servicio.setEnabledModules({ modules: ['ledger', 'payments'] });
    expect(actualizado.settings.enabledModules).toEqual(['ledger', 'payments']);
    expect(servicio.getSnapshot().settings.enabledModules).toEqual(['ledger', 'payments']);
  });

  it('mantiene apagada la importación desde ContaRJ hasta que se habilita', () => {
    const servicio = createService(createDatabase(':memory:'));
    expect(servicio.getSnapshot().settings.enabledModules).not.toContain('conta-rj-import');

    const actualizado = servicio.setEnabledModules({ modules: ['documents', 'conta-rj-import'] });
    expect(actualizado.settings.enabledModules).toEqual(['documents', 'conta-rj-import']);
    expect(servicio.getSnapshot().settings.enabledModules).toContain('conta-rj-import');
  });

  it('expande las dependencias al guardar ratios financieros', () => {
    const servicio = createService(createDatabase(':memory:'));
    const actualizado = servicio.setEnabledModules({ modules: ['financial-ratios'] });
    expect(actualizado.settings.enabledModules).toEqual([
      'niif-financial-position',
      'niif-income-statement',
      'financial-ratios',
    ]);
  });

  it('expande la dependencia de la centralización IVA hacia la UTM', () => {
    const servicio = createService(createDatabase(':memory:'));
    const actualizado = servicio.setEnabledModules({ modules: ['quick-journals'] });
    expect(actualizado.settings.enabledModules).toEqual(['utm', 'quick-journals']);
  });

  it('rechaza módulos desconocidos y listas vacías', () => {
    const servicio = createService(createDatabase(':memory:'));
    expect(() => servicio.setEnabledModules({ modules: ['inexistente'] })).toThrow(/no es válido/);
    expect(() => servicio.setEnabledModules({ modules: [] })).toThrow(/al menos un módulo/);
  });

  it('conserva la selección en las copias JSON', () => {
    const servicio = createService(createDatabase(':memory:'));
    servicio.setEnabledModules({ modules: ['documents', 'journal-book'] });
    const texto = servicio.exportJson();
    servicio.setEnabledModules({ modules: ['payments'] });

    const importado = servicio.importJson({ text: texto });
    expect(importado.settings.enabledModules).toEqual(['documents', 'journal-book']);
  });
});
