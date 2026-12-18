import { createRequire } from 'node:module';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../src/app/routes';
import { AppProvider } from '../src/state/AppContext';
import { ThemeProvider } from '../src/state/ThemeContext';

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

function textoDesdeBytes(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 4096) {
    out += String.fromCharCode(...bytes.subarray(i, i + 4096));
  }
  return out;
}

describe('PDF del libro diario y filtro de fechas', () => {
  let servicio: Servicio;
  let anio: number;
  let blobs: Blob[];
  let llamadas: Array<{ method: string; payload: any }>;

  beforeEach(() => {
    servicio = createService(createDatabase(':memory:'));
    anio = servicio.getSnapshot().settings.workingYear;
    blobs = [];
    llamadas = [];
    window.plasticina = {
      call: async (method: string, payload?: unknown) => {
        llamadas.push({ method, payload });
        if (method === 'getSnapshot') return servicio.getSnapshot();
        return servicio[method]((payload as any) ?? {});
      },
    };
    URL.createObjectURL = vi.fn((blob: Blob) => {
      blobs.push(blob);
      return 'blob:capturado';
    }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn() as typeof URL.revokeObjectURL;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    sessionStorage.clear();
  });

  function asiento(fecha: string, descripcion: string) {
    servicio.createManualJournal({
      date: fecha,
      description: descripcion,
      entries: [
        { accountCode: '1010101', debit: 1000, credit: 0 },
        { accountCode: '3010100', debit: 0, credit: 1000 },
      ],
    });
  }

  function renderizar(ruta: string) {
    return render(
      <MemoryRouter initialEntries={[ruta]}>
        <ThemeProvider>
          <AppProvider>
            <AppRoutes />
          </AppProvider>
        </ThemeProvider>
      </MemoryRouter>,
    );
  }

  it('exporta a PDF solo los asientos del rango elegido', async () => {
    asiento(`${anio}-01-05`, 'FUERA antes del rango');
    asiento(`${anio}-01-10`, 'DENTRO inicio del rango');
    asiento(`${anio}-01-15`, 'DENTRO medio del rango');
    asiento(`${anio}-01-20`, 'DENTRO fin del rango');
    asiento(`${anio}-01-25`, 'FUERA despues del rango');
    const desde = `${anio}-01-10`;
    const hasta = `${anio}-01-20`;
    const { container } = renderizar(`/reports/journal-book?date_from=${desde}&date_to=${hasta}`);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Exportar PDF' })).toBeTruthy());
    expect(container.textContent).not.toContain('FUERA antes del rango');

    fireEvent.click(screen.getByRole('button', { name: 'Exportar PDF' }));
    await waitFor(() => expect(blobs).toHaveLength(1));

    const llamadaPdf = llamadas.filter((item) => item.method === 'exportRows').at(-1);
    expect(llamadaPdf?.payload).toEqual({
      kind: 'journal-book',
      params: { date_from: desde, date_to: hasta },
    });

    const bytes = await new Promise<Uint8Array>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(blobs[0]);
    });
    const texto = textoDesdeBytes(bytes);
    expect(texto.startsWith('%PDF-1.4')).toBe(true);
    expect(texto).toContain('DENTRO inicio del rango');
    expect(texto).toContain('DENTRO medio del rango');
    expect(texto).toContain('DENTRO fin del rango');
    expect(texto).not.toContain('FUERA antes del rango');
    expect(texto).not.toContain('FUERA despues del rango');
  });

  it('sin rango en la URL vuelve al contexto en vez de exportar todo', async () => {
    asiento(`${anio}-01-10`, 'Asiento sin rango');
    renderizar('/reports/journal-book');

    await waitFor(() => expect(screen.getByText('Rango de fechas')).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Exportar PDF' })).toBeNull();
  });
});
