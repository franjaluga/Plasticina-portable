import { createRequire } from 'node:module';
import { render, screen, waitFor } from '@testing-library/react';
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

const STORAGE_KEY = 'plasticina.journalImportPreview';

describe('grilla de revisión de asientos importados', () => {
  let servicio: Servicio;

  beforeEach(() => {
    servicio = createService(createDatabase(':memory:'));
    servicio.setCountry({ country: 'CL' });
    window.plasticina = {
      call: async (method, payload) => {
        if (method === 'getSnapshot') return servicio.getSnapshot();
        if (method === 'saveDatabase' || method === 'loadDatabase') return servicio.getSnapshot();
        if (method === 'exportJson') return servicio.exportJson();
        if (method === 'exportCsv') return servicio.exportCsv(payload ?? {});
        return servicio[method](payload ?? {});
      },
    };
    sessionStorage.clear();
  });

  function guardarPreview(text: string, imported = false) {
    const preview = servicio.previewJournalImport({ text, imported });
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ownerId: (servicio.getSnapshot() as Snapshot).settings.activeOwnerId, preview, imported }),
    );
    return preview;
  }

  function renderizar() {
    return render(
      <MemoryRouter initialEntries={['/ingress/import/asientos/preview']}>
        <ThemeProvider>
          <AppProvider>
            <AppRoutes />
          </AppProvider>
        </ThemeProvider>
      </MemoryRouter>,
    );
  }

  it('muestra tachada y como Omitida la fila con Debe y Haber en cero', async () => {
    const anio = (servicio.getSnapshot() as Snapshot).settings.workingYear;
    const csv = [
      'N° Asiento,Fecha,Glosa / Descripción,Código Cuenta,Nombre Cuenta,Debe,Haber',
      `1,01/03/${anio},Asiento con línea vacía,1010101,Caja,500,0`,
      `1,01/03/${anio},Asiento con línea vacía,4010110,Ingresos,0,500`,
      `1,01/03/${anio},Asiento con línea vacía,1010101,Caja,0,0`,
    ].join('\n');
    guardarPreview(csv);

    const { container } = renderizar();
    await waitFor(() => expect(container.textContent).toContain('Omitida'));
    const filas = Array.from(container.querySelectorAll('tbody tr'));
    expect(filas).toHaveLength(3);
    expect(filas[2].textContent).toContain('Omitida');
    expect(filas[2].className).toContain('opacity-60');
    expect(filas[2].querySelector('td')?.className).toContain('line-through');
    expect(filas[0].textContent).toContain('OK');
    expect(container.textContent).toContain('no se importará');
  });

  it('muestra pre-cargado el número definitivo del asiento', async () => {
    const anio = (servicio.getSnapshot() as Snapshot).settings.workingYear;
    servicio.createManualJournal({
      date: `${anio}-01-15`,
      description: 'Asiento existente',
      entries: [
        { accountCode: '1010101', debit: 1000, credit: 0 },
        { accountCode: '4010110', debit: 0, credit: 1000 },
      ],
    });
    const csv = [
      'N° Asiento,Fecha,Glosa / Descripción,Código Cuenta,Nombre Cuenta,Debe,Haber',
      `1,01/03/${anio},Asiento nuevo,1010101,Caja,500,0`,
      `1,01/03/${anio},Asiento nuevo,4010110,Ingresos,0,500`,
    ].join('\n');
    guardarPreview(csv);

    const { container } = renderizar();
    await waitFor(() => expect(container.textContent).toContain(`Año ${anio}: se propusieron los asientos N° 2`));
    const filas = Array.from(container.querySelectorAll('tbody tr'));
    expect(filas).toHaveLength(2);
    filas.forEach((fila) => {
      const numero = fila.querySelector('input') as HTMLInputElement;
      expect(numero.value).toBe('2');
    });
    expect(screen.getByRole('button', { name: /Confirmar importación \(1 asientos\)/ })).toBeTruthy();
  });

  it('avisa sin error y permite confirmar asientos idénticos importados desde ContaRJ', async () => {
    const anio = (servicio.getSnapshot() as Snapshot).settings.workingYear;
    const csv = [
      'N° Asiento,Fecha,Glosa / Descripción,Código Cuenta,Nombre Cuenta,Debe,Haber',
      `37,01/03/${anio},Pago,1010101,Caja,500,0`,
      `37,01/03/${anio},Pago,4010110,Ingresos,0,500`,
      `38,01/03/${anio},Pago,1010101,Caja,500,0`,
      `38,01/03/${anio},Pago,4010110,Ingresos,0,500`,
    ].join('\n');
    guardarPreview(csv, true);

    const { container } = renderizar();
    await waitFor(() => expect(container.textContent).toContain('No es un error'));
    expect(container.textContent).not.toContain('está duplicado en el archivo');
    const boton = screen.getByRole('button', { name: /Confirmar importación \(2 asientos\)/ }) as HTMLButtonElement;
    expect(boton.disabled).toBe(false);
  });
});
