import { createRequire } from 'node:module';
import { beforeEach, describe, expect, it } from 'vitest';
import type { JournalShortcutValidation, Snapshot } from '../src/types/api';

type Servicio = {
  [nombre: string]: (payload?: any) => any;
};

const requireDesdeAqui = createRequire(import.meta.url);
const { createDatabase } = requireDesdeAqui('../electron/db/connection.cjs') as {
  createDatabase: (ruta?: string) => unknown;
};
const { createService } = requireDesdeAqui('../electron/db/service.cjs') as {
  createService: (db: unknown) => Servicio;
};

describe('asientos rápidos personalizados', () => {
  let servicio: Servicio;
  let inicial: Snapshot;

  beforeEach(() => {
    servicio = createService(createDatabase(':memory:'));
    inicial = servicio.getSnapshot() as Snapshot;
  });

  function plantilla(cambios: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      name: 'Pago de arriendo',
      description: 'Arriendo mensual de la oficina',
      glosa: 'Pago de arriendo oficina',
      scope: 'company',
      items: [
        { accountCode: '4010905', side: 'debit' },
        { accountCode: '1010102', side: 'credit' },
      ],
      ...cambios,
    };
  }

  function crearOtraEmpresa(): Snapshot {
    return servicio.createOwner({
      rut: '12345678-9',
      name: 'Otra Empresa',
      startMonth: 1,
      startYear: inicial.settings.workingYear,
    }) as Snapshot;
  }

  function shortcutGuardada(snapshot: Snapshot, name = 'Pago de arriendo') {
    return (snapshot.journalShortcuts ?? []).find((shortcut) => shortcut.name === name)!;
  }

  it('crea una plantilla con líneas al Debe y Haber y la expone en el snapshot', () => {
    const creada = servicio.createJournalShortcut(plantilla()) as Snapshot;
    const shortcut = shortcutGuardada(creada);

    expect(shortcut).toMatchObject({
      ownerId: creada.settings.activeOwnerId,
      scope: 'company',
      name: 'Pago de arriendo',
      description: 'Arriendo mensual de la oficina',
      glosa: 'Pago de arriendo oficina',
    });
    const items = (creada.journalShortcutItems ?? [])
      .filter((item) => item.shortcutId === shortcut.id)
      .sort((left, right) => left.lineOrder - right.lineOrder);
    expect(items).toEqual([
      expect.objectContaining({ lineOrder: 1, accountCode: '4010905', side: 'debit' }),
      expect.objectContaining({ lineOrder: 2, accountCode: '1010102', side: 'credit' }),
    ]);
    expect(items.every((item) => item.accountName.length > 0)).toBe(true);

    const validaciones = servicio.validateJournalShortcuts() as JournalShortcutValidation[];
    expect(validaciones).toEqual([{ shortcutId: shortcut.id, usable: true, issues: [] }]);
  });

  it('rechaza plantillas descuadradas, con una sola línea o con cuentas inexistentes', () => {
    expect(() => servicio.createJournalShortcut(plantilla({
      items: [
        { accountCode: '4010905', side: 'debit' },
        { accountCode: '4010905', side: 'debit' },
        { accountCode: '1010102', side: 'credit' },
      ],
    }))).toThrow(/misma cantidad de líneas al Debe y al Haber/);

    expect(() => servicio.createJournalShortcut(plantilla({
      items: [{ accountCode: '4010905', side: 'debit' }],
    }))).toThrow(/entre 2 y/);

    expect(() => servicio.createJournalShortcut(plantilla({
      items: [
        { accountCode: '9999999', side: 'debit' },
        { accountCode: '1010102', side: 'credit' },
      ],
    }))).toThrow(/9999999 no existe/);

    expect(() => servicio.createJournalShortcut(plantilla({ name: '' }))).toThrow(/Nombre.*obligatorio/);
    expect((servicio.getSnapshot() as Snapshot).journalShortcuts).toHaveLength(0);
  });

  it('aplica la plantilla resolviendo el monto en el lado de cada línea', () => {
    const creada = servicio.createJournalShortcut(plantilla()) as Snapshot;
    const id = shortcutGuardada(creada).id;

    const aplicada = servicio.applyJournalShortcut({ id, amount: 5000 });
    expect(aplicada).toMatchObject({ name: 'Pago de arriendo', description: 'Pago de arriendo oficina', amount: 5000 });
    expect(aplicada.entries).toEqual([
      expect.objectContaining({ accountCode: '4010905', debit: 5000, credit: 0 }),
      expect.objectContaining({ accountCode: '1010102', debit: 0, credit: 5000 }),
    ]);

    const sinMonto = servicio.applyJournalShortcut({ id });
    expect(sinMonto.entries.every((entry: { debit: number; credit: number }) => entry.debit === 0 && entry.credit === 0)).toBe(true);

    expect(() => servicio.applyJournalShortcut({ id, amount: '10.5' })).toThrow(/entero en pesos/);
    expect(() => servicio.applyJournalShortcut({ id: 9999 })).toThrow(/no encontrada/);
  });

  it('valida cuentas faltantes o con otro nombre al usar una plantilla compartida', () => {
    const creada = servicio.createJournalShortcut(plantilla({ scope: 'all' })) as Snapshot;
    const id = shortcutGuardada(creada).id;

    const conOtra = crearOtraEmpresa();
    const otra = conOtra.owners.find((owner) => owner.name === 'Otra Empresa')!;
    servicio.activateOwner({ id: otra.id });

    const antes = servicio.validateJournalShortcuts() as JournalShortcutValidation[];
    expect(antes).toEqual([{ shortcutId: id, usable: true, issues: [] }]);

    const banco = conOtra.accounts.find((account) => account.ownerId === otra.id && account.code === '1010102')!;
    servicio.deleteAccount({ id: banco.id });
    const sinBanco = servicio.validateJournalShortcuts() as JournalShortcutValidation[];
    expect(sinBanco[0].usable).toBe(false);
    expect(sinBanco[0].issues).toEqual([
      expect.objectContaining({ kind: 'missing', accountCode: '1010102' }),
    ]);
    expect(() => servicio.applyJournalShortcut({ id, amount: 1000 }))
      .toThrow(/te falta la cuenta 1010102/);

    servicio.createAccount({ ownerId: otra.id, code: '1010102', name: 'BANCOS', category: banco.category });
    const actual = servicio.getSnapshot() as Snapshot;
    const gasto = actual.accounts.find((account) => account.ownerId === otra.id && account.code === '4010905')!;
    servicio.updateAccount({ id: gasto.id, code: '4010905', name: 'GASTO ARRIENDO', category: gasto.category });
    const renombrada = servicio.validateJournalShortcuts() as JournalShortcutValidation[];
    expect(renombrada[0].usable).toBe(false);
    expect(renombrada[0].issues).toEqual([
      expect.objectContaining({ kind: 'renamed', accountCode: '4010905', actualName: 'GASTO ARRIENDO' }),
    ]);
    expect(() => servicio.applyJournalShortcut({ id, amount: 1000 }))
      .toThrow(/se llama «GASTO ARRIENDO» y la plantilla espera/);
  });

  it('solo la empresa creadora puede editar o eliminar la plantilla', () => {
    const creada = servicio.createJournalShortcut(plantilla({ scope: 'all' })) as Snapshot;
    const id = shortcutGuardada(creada).id;
    const creadora = creada.settings.activeOwnerId!;

    const conOtra = crearOtraEmpresa();
    const otra = conOtra.owners.find((owner) => owner.name === 'Otra Empresa')!;
    servicio.activateOwner({ id: otra.id });
    expect(() => servicio.updateJournalShortcut({ id, ...plantilla() })).toThrow(/Solo la empresa que creó/);
    expect(() => servicio.deleteJournalShortcut({ id })).toThrow(/Solo la empresa que creó/);

    servicio.activateOwner({ id: creadora });
    const actualizada = servicio.updateJournalShortcut({
      id,
      name: 'Arriendo actualizado',
      description: null,
      glosa: 'Nueva glosa',
      scope: 'company',
      items: [
        { accountCode: '4010905', side: 'debit' },
        { accountCode: '1010102', side: 'credit' },
        { accountCode: '4010110', side: 'credit' },
        { accountCode: '1010101', side: 'debit' },
      ],
    }) as Snapshot;
    expect(shortcutGuardada(actualizada, 'Arriendo actualizado')).toMatchObject({ scope: 'company', glosa: 'Nueva glosa' });
    expect((actualizada.journalShortcutItems ?? []).filter((item) => item.shortcutId === id)).toHaveLength(4);

    const eliminada = servicio.deleteJournalShortcut({ id }) as Snapshot;
    expect(eliminada.journalShortcuts).toHaveLength(0);
    expect(eliminada.journalShortcutItems).toHaveLength(0);
  });

  it('una plantilla de esta empresa no se ve ni se usa desde otra empresa', () => {
    const creada = servicio.createJournalShortcut(plantilla()) as Snapshot;
    const id = shortcutGuardada(creada).id;

    const conOtra = crearOtraEmpresa();
    const otra = conOtra.owners.find((owner) => owner.name === 'Otra Empresa')!;
    servicio.activateOwner({ id: otra.id });

    expect(servicio.validateJournalShortcuts()).toEqual([]);
    expect(() => servicio.applyJournalShortcut({ id, amount: 1000 })).toThrow(/no está disponible/);
  });

  it('exporta e importa las plantillas en el JSON', () => {
    const creada = servicio.createJournalShortcut(plantilla({ scope: 'all' })) as Snapshot;
    const shortcut = shortcutGuardada(creada);
    const items = (creada.journalShortcutItems ?? []).filter((item) => item.shortcutId === shortcut.id);
    const texto = servicio.exportJson() as string;

    servicio.reset();
    expect((servicio.getSnapshot() as Snapshot).journalShortcuts).toHaveLength(0);

    const importado = servicio.importJson({ text: texto }) as Snapshot;
    expect(importado.journalShortcuts).toEqual([
      expect.objectContaining({ id: shortcut.id, name: 'Pago de arriendo', scope: 'all', ownerId: shortcut.ownerId }),
    ]);
    expect((importado.journalShortcutItems ?? []).filter((item) => item.shortcutId === shortcut.id))
      .toHaveLength(items.length);
  });

  it('elimina en cascada las plantillas al borrar su empresa creadora', () => {
    const conOtra = crearOtraEmpresa();
    const otra = conOtra.owners.find((owner) => owner.name === 'Otra Empresa')!;
    servicio.activateOwner({ id: otra.id });
    servicio.createJournalShortcut(plantilla({ scope: 'all' }));

    const eliminada = servicio.deleteOwner({ id: otra.id }) as Snapshot;
    expect(eliminada.journalShortcuts).toHaveLength(0);
    expect(eliminada.journalShortcutItems).toHaveLength(0);
  });
});
