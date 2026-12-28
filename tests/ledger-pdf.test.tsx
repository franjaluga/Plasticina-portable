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

describe('PDF del libro mayor y filtro de fechas', () => {
  let servicio: Servicio;
  let anio: number;
  let blobs: Blob[];
  let llamadas: Array<{ method: string; payload: any }>;

  beforeEach(() => {
    servicio = createService(createDatabase(':memory:'));
    servicio.setCountry({ country: 'CL' });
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

  function movimiento(fecha: string, descripcion: string, debeCaja: number, haberCaja: number) {
    servicio.createManualJournal({
      date: fecha,
      description: descripcion,
      entries: [
        { accountCode: '1010101', debit: debeCaja, credit: haberCaja },
        { accountCode: '3010100', debit: haberCaja, credit: debeCaja },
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

  it('exporta a PDF solo los movimientos del rango con saldo acumulado', async () => {
    movimiento(`${anio}-01-05`, 'FUERA antes del rango', 1000, 0);
    movimiento(`${anio}-01-10`, 'DENTRO inicio del rango', 1000, 0);
    movimiento(`${anio}-01-15`, 'DENTRO medio del rango', 0, 400);
    movimiento(`${anio}-01-20`, 'DENTRO fin del rango', 250, 0);
    movimiento(`${anio}-01-25`, 'FUERA despues del rango', 999, 0);
    const desde = `${anio}-01-10`;
    const hasta = `${anio}-01-20`;
    const { container } = renderizar(`/accounting/ledger?date_from=${desde}&date_to=${hasta}&accountCode=1010101`);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Exportar PDF' })).toBeTruthy());
    expect(container.textContent).not.toContain('FUERA antes del rango');
    expect(container.textContent).toContain('DENTRO inicio del rango');

    fireEvent.click(screen.getByRole('button', { name: 'Exportar PDF' }));
    await waitFor(() => expect(blobs).toHaveLength(1));

    const llamadaPdf = llamadas.filter((item) => item.method === 'exportRows').at(-1);
    expect(llamadaPdf?.payload).toEqual({
      kind: 'ledger',
      params: { date_from: desde, date_to: hasta, accountCode: '1010101' },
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
    expect(texto).toContain('Saldo');
    expect(texto).toContain('TOTALES');
    expect(texto).toContain('850');
  });

  it('conserva el filtro legacy por año y mes en la URL', async () => {
    movimiento(`${anio}-01-10`, 'DENTRO enero legacy', 1000, 0);
    movimiento(`${anio}-02-10`, 'FUERA febrero legacy', 1000, 0);
    const { container } = renderizar(`/accounting/ledger?year=${anio}&month=1&accountCode=1010101`);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Exportar PDF' })).toBeTruthy());
    expect(container.textContent).toContain('DENTRO enero legacy');
    expect(container.textContent).not.toContain('FUERA febrero legacy');
  });
});
