import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/api/client';
import type { Snapshot } from '../src/types/api';

const instantanea = {
  owners: [],
  accounts: [],
  entities: [],
  documentTypes: [],
  documents: [],
  journals: [],
  journalEntries: [],
  closingAdjustments: [],
  periods: [],
  templates: [],
  templateItems: [],
  settings: { workingYear: 2026, activeOwnerId: null, cashAccountCodes: [], niifEsfMapping: {}, niifErrFuncionMapping: {}, niifErrNaturalezaMapping: {} },
} as Snapshot;

describe('cliente de la API de escritorio', () => {
  beforeEach(() => {
    window.plasticina = { call: vi.fn(async () => instantanea) };
  });

  it('getSnapshot invoca el método getSnapshot sin payload', async () => {
    const resultado = await api.getSnapshot();

    expect(window.plasticina.call).toHaveBeenCalledWith('getSnapshot', undefined);
    expect(resultado).toBe(instantanea);
  });

  it('createOwner envía el payload al método createOwner', async () => {
    const payload = {
      rut: '12.345.678-9',
      name: 'Nueva Empresa',
      startMonth: 1,
      startYear: 2026,
    };

    const resultado = await api.createOwner(payload);

    expect(window.plasticina.call).toHaveBeenCalledWith('createOwner', payload);
    expect(resultado).toBe(instantanea);
  });
});
