import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import {
  ALL_MODULE_IDS,
  COUNTRY_PRESETS,
  DEFAULT_MODULE_IDS,
  MODULE_GROUPS,
  expandModules,
  moduleForPath,
  presetModules,
  presetModulesForCountry,
} from '../src/lib/modules';
import type { Snapshot } from '../src/types/api';

const requireDesdeAqui = createRequire(import.meta.url);
const { MODULE_IDS, DEFAULT_MODULES, COUNTRY_PRESETS: COUNTRY_PRESETS_BACKEND, normalizeCountry, normalizeModules } = requireDesdeAqui('../electron/db/modules.cjs') as {
  MODULE_IDS: string[];
  DEFAULT_MODULES: string[];
  COUNTRY_PRESETS: Record<string, string[]>;
  normalizeCountry: (value: unknown) => string | null;
  normalizeModules: (value: unknown) => string[];
};
const { createDatabase } = requireDesdeAqui('../electron/db/connection.cjs') as {
  createDatabase: (ruta?: string) => unknown;
};
const { createService } = requireDesdeAqui('../electron/db/service.cjs') as {
  createService: (db: unknown) => {
    getSnapshot: () => Snapshot;
    setEnabledModules: (payload: { modules: string[] }) => Snapshot;
    setCountry: (payload: { country: string }) => Snapshot;
    exportJson: () => string;
    importJson: (payload: { text: string }) => Snapshot;
    reset: () => Snapshot;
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

  it('mantiene los mismos presets por país en la interfaz y en el backend', () => {
    expect(Object.keys(COUNTRY_PRESETS_BACKEND).sort()).toEqual(['CL', 'manual', 'other']);
    expect([...COUNTRY_PRESETS.CL].sort()).toEqual([...COUNTRY_PRESETS_BACKEND.CL].sort());
    expect([...COUNTRY_PRESETS.other].sort()).toEqual([...COUNTRY_PRESETS_BACKEND.other].sort());
    expect([...COUNTRY_PRESETS.manual].sort()).toEqual([...COUNTRY_PRESETS_BACKEND.manual].sort());
    expect(presetModulesForCountry('CL')).toEqual(DEFAULT_MODULES);
    expect(presetModulesForCountry('manual')).toEqual(MODULE_IDS);
    expect(presetModulesForCountry('manual')).toContain('conta-rj-import');
    expect(presetModulesForCountry('other')).toEqual([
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
    ]);
    presetModulesForCountry('other').forEach((id) => {
      expect(['utm', 'quick-journals', 'cash-book', 'conta-rj-import']).not.toContain(id);
    });
  });

  it('normaliza el país y trata valores inválidos como no seleccionado', () => {
    expect(normalizeCountry('CL')).toBe('CL');
    expect(normalizeCountry('other')).toBe('other');
    expect(normalizeCountry('manual')).toBe('manual');
    expect(normalizeCountry('AR')).toBeNull();
    expect(normalizeCountry('')).toBeNull();
    expect(normalizeCountry(undefined)).toBeNull();
    expect(normalizeCountry(null)).toBeNull();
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
    ]));
    expect(presetModules('tributario')).not.toContain('audit');
    expect(presetModules('tributario')).not.toContain('financial-ratios');
    expect(presetModules('financiero')).toEqual(expect.arrayContaining([
      'manual-journals',
      'audit',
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

  it('parte sin país seleccionado y guarda la elección con su preset de módulos', () => {
    const servicio = createService(createDatabase(':memory:'));
    expect(servicio.getSnapshot().settings.country ?? null).toBeNull();

    const chileno = servicio.setCountry({ country: 'CL' });
    expect(chileno.settings.country).toBe('CL');
    expect(chileno.settings.enabledModules).toEqual(DEFAULT_MODULES);
    expect(servicio.getSnapshot().settings.country).toBe('CL');

    const otro = servicio.setCountry({ country: 'other' });
    expect(otro.settings.country).toBe('other');
    expect(otro.settings.enabledModules).toEqual(presetModulesForCountry('other'));
    expect(servicio.getSnapshot().settings.enabledModules).toContain('documents');
    expect(servicio.getSnapshot().settings.enabledModules).toContain('audit');
    expect(servicio.getSnapshot().settings.enabledModules).not.toContain('utm');
    expect(servicio.getSnapshot().settings.enabledModules).not.toContain('quick-journals');
    expect(servicio.getSnapshot().settings.enabledModules).not.toContain('cash-book');

    const manual = servicio.setCountry({ country: 'manual' });
    expect(manual.settings.country).toBe('manual');
    expect(manual.settings.enabledModules).toEqual(MODULE_IDS);
    expect(servicio.getSnapshot().settings.country).toBe('manual');
  });

  it('rechaza países inválidos sin mutar la configuración vigente', () => {
    const servicio = createService(createDatabase(':memory:'));
    servicio.setCountry({ country: 'other' });
    expect(() => servicio.setCountry({ country: 'AR' })).toThrow(/no es válido/);
    expect(() => servicio.setCountry({ country: '' })).toThrow(/no es válido/);
    expect(servicio.getSnapshot().settings.country).toBe('other');
    expect(servicio.getSnapshot().settings.enabledModules).toEqual(presetModulesForCountry('other'));
  });

  it('conserva el país en las copias JSON y tolera respaldos antiguos sin país', () => {
    const servicio = createService(createDatabase(':memory:'));
    servicio.setCountry({ country: 'other' });
    const texto = servicio.exportJson();
    servicio.setCountry({ country: 'CL' });

    const importado = servicio.importJson({ text: texto });
    expect(importado.settings.country).toBe('other');
    expect(importado.settings.enabledModules).toEqual(presetModulesForCountry('other'));

    servicio.setCountry({ country: 'manual' });
    const textoManual = servicio.exportJson();
    servicio.setCountry({ country: 'CL' });
    const importadoManual = servicio.importJson({ text: textoManual });
    expect(importadoManual.settings.country).toBe('manual');
    expect(importadoManual.settings.enabledModules).toEqual(MODULE_IDS);

    const respaldo: any = JSON.parse(texto);
    delete respaldo.settings.country;
    const sinPais = servicio.importJson({ text: JSON.stringify(respaldo) });
    expect(sinPais.settings.country ?? null).toBeNull();
  });

  it('vuelve a pedir el país tras reiniciar la base', () => {
    const servicio = createService(createDatabase(':memory:'));
    servicio.setCountry({ country: 'other' });
    const reiniciado = servicio.reset();
    expect(reiniciado.settings.country ?? null).toBeNull();
  });

  it('conserva la selección en las copias JSON', () => {
    const servicio = createService(createDatabase(':memory:'));
    servicio.setEnabledModules({ modules: ['documents', 'ledger'] });
    const texto = servicio.exportJson();
    servicio.setEnabledModules({ modules: ['payments'] });

    const importado = servicio.importJson({ text: texto });
    expect(importado.settings.enabledModules).toEqual(['documents', 'ledger']);
  });
});
