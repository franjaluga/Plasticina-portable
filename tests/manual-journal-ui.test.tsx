import { createRequire } from 'node:module';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

describe('editor de asientos manuales con estética de 0.1.0', () => {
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

  function crearAsiento(): number {
    const anio = Number(servicio.getSnapshot().settings.workingYear);
    const anterior = new Set(
      servicio.getSnapshot().journals.map((journal: { id: number }) => journal.id),
    );
    const siguiente = servicio.createManualJournal({
      date: `${anio}-11-15`,
      description: 'Asiento inicial',
      entries: [
        { accountCode: '1010101', debit: 1000, credit: 0 },
        { accountCode: '4010110', debit: 0, credit: 1000 },
      ],
    });
    const creado = siguiente.journals.find((journal: { id: number }) => !anterior.has(journal.id));
    return Number(creado.id);
  }

  it('muestra el editor histórico en la creación y permite insertar y borrar líneas', async () => {
    const { container } = renderizar('/accounting/manual-journals/create');

    await waitFor(() => expect(container.textContent).toContain('Nuevo Asiento Contable Manual'));
    expect(container.textContent).toContain('Detalle de Cuentas');
    expect(container.querySelector('#entry-number-preview')).toBeTruthy();
    expect(container.querySelector('#entries-table')).toBeTruthy();
    expect(container.querySelectorAll('#entries-body tr')).toHaveLength(2);
    expect(container.querySelector('.account-input')).toBeTruthy();
    expect(container.querySelector('input[aria-label="Debe línea 1"]')?.getAttribute('step')).toBe('1');
    expect(container.querySelector('input[aria-label="Haber línea 1"]')?.getAttribute('min')).toBe('0');
    expect(container.textContent).not.toContain('Líneas del Asiento Contable');
    expect(container.querySelector('#template-amount-input')).toBeNull();
    expect(screen.getByRole('link', { name: /ver asientos rápidos/i }).getAttribute('href'))
      .toBe('/accounting/quick-journals');

    fireEvent.click(screen.getByRole('button', { name: '+ Agregar línea' }));
    expect(container.querySelectorAll('#entries-body tr')).toHaveLength(3);

    fireEvent.click(screen.getAllByRole('button', { name: 'Agregar línea debajo' })[0]);
    expect(container.querySelectorAll('#entries-body tr')).toHaveLength(4);

    fireEvent.click(screen.getAllByRole('button', { name: 'Eliminar línea' })[0]);
    expect(container.querySelectorAll('#entries-body tr')).toHaveLength(3);
  });

  it('muestra sugerencias de código y nombre en el editor de creación', async () => {
    const { container } = renderizar('/accounting/manual-journals/create');

    await waitFor(() => expect(container.textContent).toContain('Detalle de Cuentas'));
    const buscador = container.querySelector('[data-account-search]') as HTMLInputElement;
    fireEvent.change(buscador, { target: { value: 'Ventas' } });
    fireEvent.keyDown(buscador, { key: 'ArrowDown' });

    const opcion = await screen.findByRole('option', { name: /VENTAS Y SERVICIOS AFECTOS/i });
    fireEvent.mouseDown(opcion);

    expect(buscador.value).toBe('4010110');
    expect(container.textContent).toContain('VENTAS Y SERVICIOS AFECTOS');
  });

  it('usa una plantilla base desde Asientos Rápidos en el asiento manual', async () => {
    const { container } = renderizar('/accounting/quick-journals');

    await waitFor(() => expect(container.textContent).toContain('Depósito a Banco'));
    const card = screen.getByText('Depósito a Banco').closest('section')!;
    const fila = screen.getByText('Depósito a Banco').closest('article')!;
    const simulacion = within(fila).getByRole('table');
    expect(within(simulacion).getByText('Debe')).toBeTruthy();
    expect(within(simulacion).getByText('Haber')).toBeTruthy();
    expect(within(simulacion).getAllByText('×')).toHaveLength(2);
    const celdasBanco = [...within(simulacion).getByText('1010102').closest('tr')!.querySelectorAll('td')]
      .map((celda) => celda.textContent?.trim());
    expect(celdasBanco[1]).toBe('×');
    expect(celdasBanco[2]).toBe('');
    const celdasCaja = [...within(simulacion).getByText('1010101').closest('tr')!.querySelectorAll('td')]
      .map((celda) => celda.textContent?.trim());
    expect(celdasCaja[1]).toBe('');
    expect(celdasCaja[2]).toBe('×');
    const monto = within(card).getByRole('spinbutton', { name: 'Monto de Depósito a Banco' });

    fireEvent.change(monto, { target: { value: '10.5' } });
    expect((within(card).getByRole('button', { name: 'Usar plantilla Depósito a Banco' }) as HTMLButtonElement).disabled).toBe(true);
    expect(card.textContent).toContain('El monto debe ser un entero mayor a 0.');

    fireEvent.change(monto, { target: { value: '1500' } });
    fireEvent.click(within(card).getByRole('button', { name: 'Usar plantilla Depósito a Banco' }));

    await waitFor(() => expect(container.textContent).toContain('Nuevo Asiento Contable Manual'));
    expect((container.querySelector('#glosa-input') as HTMLInputElement).value)
      .toBe('Depósito de efectivo en cuenta corriente');
    const debe = container.querySelector('input[aria-label="Debe línea 1"]') as HTMLInputElement;
    const haber = container.querySelector('input[aria-label="Haber línea 2"]') as HTMLInputElement;
    expect(debe.value).toBe('1500');
    expect(haber.value).toBe('1500');
    expect(container.querySelector('#balance-indicator-text')?.textContent).toContain('Cuadrado');

    fireEvent.change(debe, { target: { value: '1500.5' } });
    expect(await screen.findByText(/Solo se permiten números enteros/)).toBeTruthy();
    expect(debe.value).toBe('1500');

    fireEvent.change(debe, { target: { value: '1600' } });
    expect(container.querySelector('#balance-indicator-text')?.textContent).toContain('Descuadrado');
    expect((screen.getByRole('button', { name: 'Guardar Asiento' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('clona una plantilla base como plantilla propia editable', async () => {
    const { container } = renderizar('/accounting/quick-journals');

    await waitFor(() => expect(container.textContent).toContain('Pago de Patentes'));
    const card = screen.getByText('Pago de Patentes').closest('section')!;
    fireEvent.click(within(card).getByRole('button', { name: 'Clonar plantilla Pago de Patentes' }));

    await waitFor(() => expect(container.textContent).toContain('Nueva plantilla de asiento rápido'));
    expect((container.querySelector('#shortcut-name') as HTMLInputElement).value).toBe('Pago de Patentes');
    expect((container.querySelector('#shortcut-glosa') as HTMLInputElement).value).toBe('Pago de patente municipal');
    const cuentas = [...container.querySelectorAll('[data-account-search]')] as HTMLInputElement[];
    expect(cuentas.map((input) => input.value)).toEqual(['4010905', '1010102']);
  });

  it('bloquea las plantillas base si a la empresa le falta una cuenta', async () => {
    const snapshot = servicio.getSnapshot() as Snapshot;
    const cuenta = snapshot.accounts.find(
      (account) => account.ownerId === snapshot.settings.activeOwnerId && account.code === '1010102',
    )!;
    servicio.deleteAccount({ id: cuenta.id });

    const { container } = renderizar('/accounting/quick-journals');

    await waitFor(() => expect(container.textContent).toContain('Depósito a Banco'));
    expect(container.textContent).toContain('Te falta la cuenta 1010102');
    const card = screen.getByText('Depósito a Banco').closest('section')!;
    expect((within(card).getByRole('button', { name: 'Usar plantilla Depósito a Banco' }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(card).getByRole('button', { name: 'Clonar plantilla Depósito a Banco' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('usa el mismo editor al editar un asiento manual', async () => {
    const id = crearAsiento();
    const { container } = renderizar(`/accounting/manual-journals/${id}/edit`);

    await waitFor(() => expect(container.textContent).toContain(`Editar Asiento Manual N° 1`));
    expect(container.querySelector('#entries-table')).toBeTruthy();
    expect(container.querySelector('#entry-number-preview')?.textContent).toContain('Asiento N°');
    await waitFor(() => expect(container.querySelectorAll('#entries-body tr')).toHaveLength(2));
    expect(screen.getByRole('link', { name: /ver asientos rápidos/i })).toBeTruthy();
    expect(container.textContent).not.toContain('Líneas del Asiento Contable');

    const debe = container.querySelector('input[aria-label="Debe línea 1"]') as HTMLInputElement;
    const haber = container.querySelector('input[aria-label="Haber línea 2"]') as HTMLInputElement;
    expect(debe.value).toBe('1000');
    expect(haber.value).toBe('1000');
    const actualizar = screen.getByRole('button', { name: 'Actualizar Asiento Manual' }) as HTMLButtonElement;
    expect(actualizar.disabled).toBe(false);

    fireEvent.change(debe, { target: { value: '2000' } });
    expect(container.querySelector('#balance-indicator-text')?.textContent).toContain('Descuadrado');
    expect(actualizar.disabled).toBe(true);

    fireEvent.change(haber, { target: { value: '2000' } });
    expect(container.querySelector('#balance-indicator-text')?.textContent).toContain('Cuadrado');
    expect(actualizar.disabled).toBe(false);
  });

  it('edita un asiento contable con el mismo editor y conserva el devengo fijo', async () => {
    const anio = Number(servicio.getSnapshot().settings.workingYear);
    servicio.createDocument({
      monthRegister: 12,
      yearRegister: anio,
      typeVc: 'V',
      rut: '11111111-1',
      entityName: 'Cliente Prueba',
      documentTypeId: 33,
      folio: 1,
      date: `${anio}-12-01`,
      net: 100000,
      exempt: 0,
      vatRec: 19000,
      vatNoRec: 0,
      plusOthTax: 0,
      minusOthTax: 0,
      total: 119000,
    });
    const documento = (servicio.getSnapshot() as Snapshot).documents[0];
    const contabilizado = await servicio.postDocument({
      id: documento.id,
      netAccount: '4010110',
      description: 'Venta de prueba',
    }) as Snapshot;
    const asiento = contabilizado.journals.find((journal) => journal.vcDocumentId === documento.id)!;

    const { container } = renderizar(`/accounting/journals/${asiento.id}/edit`);

    await waitFor(() => expect(container.textContent).toContain(`Editar Asiento Contable N° ${asiento.entryNumber}`));
    expect(container.querySelector('#entries-table')).toBeTruthy();
    expect(container.querySelector('#entry-number-preview')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /ver asientos rápidos/i })).toBeNull();
    await waitFor(() => expect(container.querySelectorAll('#entries-body tr')).toHaveLength(3));
    expect(container.textContent).toContain('Devengo fijo y no modificable');
    const guardar = screen.getByRole('button', { name: 'Actualizar Asiento' }) as HTMLButtonElement;
    expect(guardar.disabled).toBe(false);
  });
});
