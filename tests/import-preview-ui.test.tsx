import { createRequire } from 'node:module';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppRoutes } from '../src/app/routes';
import { AppProvider } from '../src/state/AppContext';
import { ThemeProvider } from '../src/state/ThemeContext';
import type { Snapshot } from '../src/types/api';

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

const STORAGE_KEY = 'plasticina.importPreview';

describe('validación de la grilla de importación', () => {
  let servicio: Servicio;

  beforeEach(() => {
    servicio = createService(createDatabase(':memory:'));
    servicio.setCountry({ country: 'CL' });
    window.plasticina = {
      call: async (method, payload) => servicio[method](payload ?? {}),
    };
    sessionStorage.clear();
  });

  function guardarPreview(text: string, month: number, year: number) {
    const kind = 'sales-boleta';
    const preview = servicio.previewImport({ kind, text, month, year });
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ kind, month, year, preview }));
  }

  function renderizar() {
    return render(
      <MemoryRouter initialEntries={['/ingress/import/ventas/preview']}>
        <ThemeProvider>
          <AppProvider>
            <AppRoutes />
          </AppProvider>
        </ThemeProvider>
      </MemoryRouter>,
    );
  }

  it('revalida al editar, marca la celda y bloquea Procesar hasta corregir', async () => {
    const anio = (servicio.getSnapshot() as Snapshot).settings.workingYear;
    const csv = [
      'Tipo Doc;RUT Receptor;Folio;Fecha Docto;Monto Exento;Monto Neto;Monto IVA;Monto Total',
      `39;11111111-1;1;15/12/${anio};0;100000;19000;119000`,
    ].join('\n');
    guardarPreview(csv, 12, anio);

    const { container } = renderizar();
    const procesar = await screen.findByRole('button', { name: /Procesar 1 documento/ }) as HTMLButtonElement;
    expect(procesar.disabled).toBe(false);

    const folio = container.querySelector('input[data-cell="Folio"]') as HTMLInputElement;
    expect(folio).toBeTruthy();
    fireEvent.change(folio, { target: { value: '' } });

    await waitFor(() => expect(procesar.disabled).toBe(true));
    await waitFor(() => expect(
      container.querySelector('input[data-cell="Folio"]')?.className,
    ).toContain('is-invalid'));
    expect(container.textContent).toContain('Revisa las celdas marcadas');

    fireEvent.change(
      container.querySelector('input[data-cell="Folio"]') as HTMLInputElement,
      { target: { value: '7' } },
    );
    await waitFor(() => expect(procesar.disabled).toBe(false));
  });

  it('bloquea el procesamiento cuando el periodo es anterior al inicio', async () => {
    const anio = (servicio.getSnapshot() as Snapshot).settings.workingYear;
    const conEmpresa = servicio.createOwner({
      rut: '22222222-2',
      name: 'Empresa Tardia',
      startMonth: 12,
      startYear: anio,
    }) as Snapshot;
    const empresa = conEmpresa.owners.find((owner) => owner.rut === '22222222-2')!;
    servicio.activateOwner({ id: empresa.id });

    const csv = [
      'Tipo Doc;RUT Receptor;Folio;Fecha Docto;Monto Exento;Monto Neto;Monto IVA;Monto Total',
      `39;11111111-1;1;15/11/${anio};0;100000;19000;119000`,
    ].join('\n');
    guardarPreview(csv, 11, anio);

    const { container } = renderizar();
    const procesar = await screen.findByRole('button', { name: /Procesar 1 documento/ }) as HTMLButtonElement;
    expect(procesar.disabled).toBe(true);
    expect(container.textContent).toContain('anterior al inicio de actividades');
  });

  it('bloquea centralizaciones anteriores al inicio de actividades', async () => {
    const anio = (servicio.getSnapshot() as Snapshot).settings.workingYear;
    const conEmpresa = servicio.createOwner({
      rut: '33333333-3',
      name: 'Empresa Centralizacion',
      startMonth: 12,
      startYear: anio,
    }) as Snapshot;
    const empresa = conEmpresa.owners.find((owner) => owner.rut === '33333333-3')!;
    servicio.activateOwner({ id: empresa.id });

    const csv = [
      'Tipo Doc;RUT Receptor;Folio;Fecha Docto;Fecha Recepcion;Monto Exento;Monto Neto;Monto IVA;Monto Total',
      `39;11111111-1;1;15/12/${anio};15/11/${anio};0;100000;19000;119000`,
    ].join('\n');
    guardarPreview(csv, 12, anio);

    const { container } = renderizar();
    const procesar = await screen.findByRole('button', { name: /Procesar 1 documento/ }) as HTMLButtonElement;
    expect(procesar.disabled).toBe(true);
    expect(container.textContent).toContain('anterior al inicio de actividades');
    expect(
      (container.querySelector('input[data-cell="Fecha Recepcion"]') as HTMLInputElement).className,
    ).toContain('is-invalid');
  });
});
