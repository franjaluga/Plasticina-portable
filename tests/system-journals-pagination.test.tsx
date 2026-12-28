import { createRequire } from 'node:module';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

describe('paginación de asientos contables del sistema', () => {
  let servicio: Servicio;

  beforeEach(() => {
    servicio = createService(createDatabase(':memory:'));
    servicio.setCountry({ country: 'CL' });
    window.plasticina = {
      call: async (method, payload) => {
        if (method === 'getSnapshot') return servicio.getSnapshot();
        return servicio[method](payload ?? {});
      },
    };
    sessionStorage.clear();
  });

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

  function sembrarAsientos(cantidad: number) {
    const anio = Number((servicio.getSnapshot() as Snapshot).settings.workingYear);
    for (let index = 1; index <= cantidad; index += 1) {
      servicio.createManualJournal({
        date: `${anio}-01-${String(index).padStart(2, '0')}`,
        description: `Asiento ${index}`,
        entries: [
          { accountCode: '1010101', debit: 1000, credit: 0 },
          { accountCode: '4010110', debit: 0, credit: 1000 },
        ],
      });
    }
  }

  it('pagina de a 25 y permite navegar entre páginas', async () => {
    sembrarAsientos(30);
    const { container } = renderizar('/accounting/system-journals');

    await screen.findByText(/Mostrando/);
    expect(container.textContent).toContain('Mostrando 1–25 de 30 asientos');
    expect(container.querySelectorAll('tbody tr').length).toBe(25);

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(container.textContent).toContain('Mostrando 26–30 de 30 asientos');
    expect(container.querySelectorAll('tbody tr').length).toBe(5);
    expect(screen.getByText('Página 2 de 2')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Primera' }));
    expect(container.textContent).toContain('Mostrando 1–25 de 30 asientos');

    fireEvent.click(screen.getByRole('button', { name: 'Última' }));
    expect(container.textContent).toContain('Mostrando 26–30 de 30 asientos');
  });

  it('cambia el tamaño de página y reinicia al aplicar filtros', async () => {
    sembrarAsientos(30);
    const { container } = renderizar('/accounting/system-journals');

    await screen.findByText(/Mostrando/);

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(container.textContent).toContain('Mostrando 26–30 de 30 asientos');

    fireEvent.change(screen.getByLabelText('Filas por página'), { target: { value: '50' } });
    expect(container.textContent).toContain('Mostrando 1–30 de 30 asientos');
    expect(screen.getByText('Página 1 de 1')).toBeDefined();

    fireEvent.change(screen.getByPlaceholderText('Ej: 12.345.678-9'), {
      target: { value: 'sin-coincidencias' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Filtrar' }));

    await waitFor(() =>
      expect(container.textContent).toContain(
        'No se encontraron asientos contables con los filtros seleccionados.',
      ),
    );
    expect(container.textContent).not.toContain('Mostrando');
  });

  async function descargarPdf(ruta: string): Promise<{ nombre: string; texto: string }> {
    let nombre = '';
    let blobCapturado: Blob | null = null;
    URL.createObjectURL = vi.fn((blob: Blob) => {
      blobCapturado = blob;
      return 'blob:capturado';
    }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn() as typeof URL.revokeObjectURL;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      nombre = this.download;
    });
    renderizar(ruta);
    fireEvent.click(await screen.findByRole('button', { name: 'Exportar PDF' }));
    await waitFor(() => expect(nombre).not.toBe(''));
    const blob = blobCapturado as Blob | null;
    if (!blob) throw new Error('No se capturó el PDF descargado');
    const bytes = await new Promise<Uint8Array>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(blob);
    });
    let texto = '';
    for (let i = 0; i < bytes.length; i += 4096) {
      texto += String.fromCharCode(...bytes.subarray(i, i + 4096));
    }
    return { nombre, texto };
  }

  it('el PDF se llama con el intervalo de fechas seguido de libro-diario', async () => {
    sembrarAsientos(1);
    const anio = Number((servicio.getSnapshot() as Snapshot).settings.workingYear);
    const { nombre, texto } = await descargarPdf(
      `/accounting/system-journals?date_from=${anio}-01-01&date_to=${anio}-12-31`,
    );
    expect(nombre).toBe(`${anio}-01-01-${anio}-12-31-libro-diario.pdf`);
    expect(texto).toContain(`(Libro diario 01-01-${anio} - 31-12-${anio})`);
  });

  it('el PDF usa solo la fecha existente y, sin fechas, solo libro-diario', async () => {
    sembrarAsientos(1);
    const anio = Number((servicio.getSnapshot() as Snapshot).settings.workingYear);
    const { nombre, texto } = await descargarPdf(`/accounting/system-journals?date_from=${anio}-01-01`);
    expect(nombre).toBe(`${anio}-01-01-libro-diario.pdf`);
    expect(texto).toContain(`(Libro diario 01-01-${anio})`);
  });

  it('el PDF sin filtro de fechas se llama solo libro-diario', async () => {
    sembrarAsientos(1);
    const { nombre, texto } = await descargarPdf('/accounting/system-journals');
    expect(nombre).toBe('libro-diario.pdf');
    expect(texto).toContain('(Libro diario)');
    expect(texto).not.toContain('(Libro diario ');
  });

  function sembrarAsientoRJ() {
    const anio = Number((servicio.getSnapshot() as Snapshot).settings.workingYear);
    const csv = [
      'N° Asiento,Fecha,Glosa / Descripción,Código Cuenta,Nombre Cuenta,Debe,Haber',
      `1,22/09/${anio},Asiento RJ septiembre,1010101,Caja,1000,0`,
      `1,22/09/${anio},Asiento RJ septiembre,3010100,Capital,0,1000`,
    ].join('\n');
    const preview = servicio.previewJournalImport({ text: csv, imported: true });
    servicio.confirmJournalImport({ rows: preview.rows, imported: true });
    servicio.setWorkingYear({ year: anio + 1 });
    return anio;
  }

  it('muestra un asiento importado de otro año al filtrar por fecha de centralización', async () => {
    const anio = sembrarAsientoRJ();
    const { container } = renderizar(
      `/accounting/system-journals?date_from=${anio}-01-01&date_to=${anio}-12-31`,
    );

    await screen.findByText(/Mostrando/);
    expect(container.textContent).toContain('Mostrando 1–1 de 1 asiento');
    expect(container.textContent).toContain('Asiento RJ septiembre');
    expect(screen.getByText('Importado')).toBeDefined();
  });

  it('redirige la ruta del libro diario a asientos del sistema conservando el rango', async () => {
    const anio = sembrarAsientoRJ();
    const { container } = renderizar(
      `/reports/journal-book?date_from=${anio}-01-01&date_to=${anio}-12-31`,
    );

    await screen.findByText(/Mostrando/);
    expect(container.textContent).toContain('Asientos Contables del Sistema');
    expect(container.textContent).toContain('Asiento RJ septiembre');
    expect(screen.getByText('Importado')).toBeDefined();
  });

  it('mantiene el año de trabajo como alcance cuando no hay filtro de fechas', async () => {
    sembrarAsientoRJ();
    const { container } = renderizar('/accounting/system-journals');

    await screen.findByText(/No se encontraron asientos contables/);
    expect(container.textContent).not.toContain('Asiento RJ septiembre');
  });

  it('filtra por tipo de documento usando el código doctype', async () => {
    const anio = Number((servicio.getSnapshot() as Snapshot).settings.workingYear);
    servicio.createDocument({
      monthRegister: 1,
      yearRegister: anio,
      typeVc: 'V',
      rut: '11111111-1',
      entityName: 'Cliente Prueba',
      documentTypeId: 33,
      folio: 7,
      date: `${anio}-01-05`,
      net: 1000,
      exempt: 0,
      vatRec: 190,
      vatNoRec: 0,
      plusOthTax: 0,
      minusOthTax: 0,
      total: 1190,
    });
    const documento = (servicio.getSnapshot() as Snapshot).documents[0];
    servicio.postDocument({ id: documento.id, netAccount: '4010110' });

    const { container } = renderizar('/accounting/system-journals');
    await screen.findByText(/Mostrando/);

    const selector = container.querySelector('[data-name="document_type_id"]') as HTMLElement;
    fireEvent.click(selector.querySelector('button') as HTMLButtonElement);
    fireEvent.mouseDown(await screen.findByRole('option', { name: 'Factura Electrónica' }));
    expect((selector.querySelector('input') as HTMLInputElement).value).toBe('33');

    fireEvent.click(screen.getByRole('button', { name: 'Filtrar' }));
    await waitFor(() => expect(container.textContent).toContain('Mostrando 1–1 de 1'));
    expect(container.textContent).toContain('Factura Electrónica');
  });
});
