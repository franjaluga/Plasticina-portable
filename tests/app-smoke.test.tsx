import { createRequire } from 'node:module';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Children, isValidElement } from 'react';
import type { ReactNode } from 'react';
import { MemoryRouter, Navigate, Route } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppRoutes } from '../src/app/routes';
import { APP_VERSION } from '../src/config/app';
import { monthEnd } from '../src/lib/format';
import { AppProvider } from '../src/state/AppContext';
import { ThemeProvider } from '../src/state/ThemeContext';
import type { Snapshot } from '../src/types/api';

type Servicio = {
  [nombre: string]: (payload?: any) => any;
};

interface Vista {
  ruta: string;
  destino?: string;
}

const requireDesdeAqui = createRequire(import.meta.url);
const { createDatabase } = requireDesdeAqui('../electron/db/connection.cjs') as {
  createDatabase: (ruta?: string) => unknown;
};
const { createService } = requireDesdeAqui('../electron/db/service.cjs') as {
  createService: (db: unknown) => Servicio;
};

function recogerVistas(nodos: ReactNode, vistas: Vista[]): void {
  Children.forEach(nodos, (nodo) => {
    if (!isValidElement(nodo)) return;
    if (nodo.type === Route) {
      const props = nodo.props as { path?: string; element?: ReactNode };
      if (typeof props.path === 'string' && props.path !== '*') {
        if (isValidElement(props.element) && props.element.type === Navigate) {
          const destino = (props.element.props as { to: string }).to;
          vistas.push({ ruta: props.path, destino });
        } else {
          vistas.push({ ruta: props.path });
        }
      }
    }
    recogerVistas((nodo.props as { children?: ReactNode }).children, vistas);
  });
}

const vistas: Vista[] = [];
recogerVistas(AppRoutes(), vistas);
const rutas = vistas
  .filter((vista) => vista.destino === undefined)
  .map((vista) => vista.ruta.replace(/:([A-Za-z0-9_]+)/g, '1'));
const redireccion = vistas.find((vista) => vista.destino !== undefined)!;

describe('recorrido de vistas de la aplicación', () => {
  let servicio: Servicio;

  beforeEach(() => {
    servicio = createService(createDatabase(':memory:'));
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
    servicio.setCountry({ country: 'CL' });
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

  function renderizarSinPais(ruta = '/') {
    servicio = createService(createDatabase(':memory:'));
    return renderizar(ruta);
  }

  function crearDocumentoPendiente(folio = 1): number {
    const anio = servicio.getSnapshot().settings.workingYear;
    servicio.createDocument({
      monthRegister: 12,
      yearRegister: anio,
      typeVc: 'V',
      rut: '11111111-1',
      entityName: 'Cliente Prueba',
      documentTypeId: 33,
      folio,
      date: `${anio}-12-01`,
      net: 100000,
      exempt: 0,
      vatRec: 19000,
      vatNoRec: 0,
      plusOthTax: 0,
      minusOthTax: 0,
      total: 119000,
    });
    const documentos = (servicio.getSnapshot() as Snapshot).documents;
    return documentos.find((document) => document.folio === folio)!.id;
  }

  it('muestra coincidencias por código o nombre en la cuenta del Neto', async () => {
    const id = crearDocumentoPendiente();
    const { container } = renderizar('/vc-documents/pendientes');

    await waitFor(() => expect(container.textContent).toContain('Cliente Prueba'));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Seleccionar documento 1' }));

    const entrada = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(entrada, { target: { value: 'Ventas' } });
    fireEvent.keyDown(entrada, { key: 'ArrowDown' });

    const opcion = await screen.findByRole('option', { name: /4010110.*VENTAS Y SERVICIOS AFECTOS/i });
    fireEvent.mouseDown(opcion);

    expect(entrada.value).toBe('4010110');
    expect((container.querySelector(`input[name="custom_net_account[${id}][code]"]`) as HTMLInputElement).value).toBe('4010110');
  });

  it('protege la UTM con edición explícita y guarda los cambios', async () => {
    const inicial = servicio.getSnapshot() as Snapshot;
    const anio = inicial.settings.workingYear;
    servicio.setUtmYear({ year: anio, values: { 1: '70000', 2: '71000' } });
    const { container } = renderizar('/system/config?tab=tributario&sub=utm');

    await waitFor(() => expect(container.textContent).toContain('70000'));
    expect(screen.getByRole('button', { name: 'Editar UTM' })).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: /enero/i })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Editar UTM' }));
    expect(container.textContent).toContain('número entero');
    const enero = screen.getByRole('textbox', { name: /enero/i });
    expect((enero as HTMLInputElement).value).toBe('70000');
    fireEvent.change(enero, { target: { value: '70501' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar UTM' }));

    await waitFor(() => {
      const actual = servicio.getSnapshot() as Snapshot;
      expect(actual.settings.utmValues?.[`utm_${anio}_01`]).toBe('70501');
    });
    await waitFor(() => expect(screen.queryByRole('textbox', { name: /enero/i })).toBeNull());
  });

  it('avisa cuando la cuenta escrita en pendientes no coincide', async () => {
    crearDocumentoPendiente();
    const { container } = renderizar('/vc-documents/pendientes');

    await waitFor(() => expect(container.textContent).toContain('Cliente Prueba'));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Seleccionar documento 1' }));

    const entrada = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(entrada, { target: { value: 'Cuenta inexistente' } });
    fireEvent.submit(entrada.closest('form')!);

    expect((await screen.findAllByText(/No existe una cuenta contable que coincida/)).length).toBeGreaterThan(0);
  });

  it('contabiliza un lote con una cuenta y glosa compartidas', async () => {
    crearDocumentoPendiente(1);
    crearDocumentoPendiente(2);
    const { container } = renderizar('/vc-documents/pendientes');

    await waitFor(() => expect(container.textContent).toContain('Cliente Prueba'));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Seleccionar todos los documentos' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Por lote' }));

    const entrada = screen.getByRole('combobox') as HTMLInputElement;
    fireEvent.change(entrada, { target: { value: 'Ventas' } });
    fireEvent.keyDown(entrada, { key: 'ArrowDown' });

    const opcion = await screen.findByRole('option', { name: /4010110.*VENTAS Y SERVICIOS AFECTOS/i });
    fireEvent.mouseDown(opcion);

    fireEvent.change(screen.getByLabelText('Glosa'), { target: { value: 'Lote de ventas' } });
    fireEvent.click(screen.getByRole('button', { name: 'Contabilizar seleccionados' }));

    await waitFor(() => {
      const snapshot = servicio.getSnapshot() as Snapshot;
      expect(snapshot.journals).toHaveLength(2);
      expect(snapshot.journals.every((journal) => journal.description === 'Lote de ventas')).toBe(true);
    });
  });

  it('registra cobros por lote con fecha y cuenta comunes desde pendientes', async () => {
    const anio = (servicio.getSnapshot() as Snapshot).settings.workingYear;
    const id1 = crearDocumentoPendiente(1);
    const id2 = crearDocumentoPendiente(2);
    servicio.postDocument({ id: id1, netAccount: '4010110' });
    servicio.postDocument({ id: id2, netAccount: '4010110' });
    const { container } = renderizar('/accounting/payments');

    await waitFor(() => expect(container.textContent).toContain('Gestión de Cobros y Pagos (Pendientes)'));
    expect(screen.getByRole('link', { name: 'Ver cobros y pagos registrados' }).getAttribute('href'))
      .toBe('/accounting/payments/registered');
    expect(container.textContent).not.toContain('Asientos de pagos y cobros registrados');
    expect(screen.queryByRole('button', { name: 'Registrar pagos/cobros en lote' })).toBeNull();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Seleccionar documento 1' }));
    expect(await screen.findByRole('button', { name: 'Registrar pagos/cobros en lote' })).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'Seleccionar documento 1' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Quitar documento 1 del lote' })).toBeTruthy();
    expect(screen.getByLabelText('Valor de cobro del folio 1')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Quitar documento 1 del lote' }));
    expect(await screen.findByRole('checkbox', { name: 'Seleccionar documento 1' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Registrar pagos/cobros en lote' })).toBeNull();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Seleccionar documento 1' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Seleccionar documento 2' }));
    const botonLote = await screen.findByRole('button', { name: 'Registrar pagos/cobros en lote' });
    fireEvent.change(screen.getByLabelText('Fecha común del lote'), { target: { value: `${anio}-12-10` } });
    fireEvent.click(botonLote);

    await waitFor(() => {
      const snapshot = servicio.getSnapshot() as Snapshot;
      const pagos = snapshot.journals.filter((journal) => journal.refDocPayed !== null);
      expect(pagos).toHaveLength(2);
      expect(pagos.every((journal) => journal.date === `${anio}-12-10`)).toBe(true);
      expect(pagos.every((journal) => journal.totalDebit === 119000)).toBe(true);
      expect(snapshot.journalEntries
        .filter((entry) => pagos.some((journal) => journal.id === entry.journalId))
        .every((entry) => entry.accountCode !== '1010101' || entry.debit === 119000)).toBe(true);
    });
  });

  it('pagina los cobros y pagos registrados de 25 en 25', async () => {
    const anio = (servicio.getSnapshot() as Snapshot).settings.workingYear;
    for (let folio = 1; folio <= 30; folio += 1) {
      const id = crearDocumentoPendiente(folio);
      servicio.postDocument({ id, netAccount: '4010110' });
      servicio.recordPayment({
        documentId: id, bankAccountCode: '1010101', amount: 119000, date: `${anio}-12-10`,
      });
    }
    const { container } = renderizar('/accounting/payments/registered');

    await waitFor(() => expect(container.textContent).toContain('Cobros y pagos registrados'));
    await waitFor(() => expect(container.textContent).toContain('Página 1 de 2'));
    expect(container.textContent).toContain('Mostrando 1–25 de 30');
    expect(container.querySelectorAll('a[href^="/accounting/journals/"]')).toHaveLength(25);

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));

    await waitFor(() => expect(container.textContent).toContain('Página 2 de 2'));
    expect(container.textContent).toContain('Mostrando 26–30 de 30');
    expect(container.querySelectorAll('a[href^="/accounting/journals/"]')).toHaveLength(5);
    expect(screen.getByRole('link', { name: '← Volver' }).getAttribute('href')).toBe('/accounting/payments');
  });

  it('muestra el index con la estética histórica y la versión general de la aplicación', async () => {
    const { container } = renderizar('/');

    await waitFor(() => expect(container.textContent).toContain('1. Ingreso Manual'));
    expect(screen.getByRole('heading', { name: 'Sistema Contable' })).toBeTruthy();
    expect(container.textContent).toContain('2. Importador');
    expect(container.textContent).toContain('3. Gestión, Reportes y Análisis');
    expect(container.textContent).toContain(`Sistema Contable v${APP_VERSION}`);
    expect(container.textContent).toContain(`Versión ${APP_VERSION}`);
    expect(container.textContent).toContain('sistemas@tributacion-nacional.cl');
    expect(screen.getByRole('link', { name: /Ingresar nuevo documento manualmente/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Ingresar nuevo asiento contable manual/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Ingresar nuevo asiento Rápidos/ })).toBeTruthy();
  });

  it('muestra solo el registro V/C en la vista de ingreso manual', async () => {
    const { container } = renderizar('/ingress/manual');

    await waitFor(() => expect(container.textContent).toContain('Registro V/C'));
    expect(container.textContent).toContain('Ingresar documento');
    expect(container.textContent).not.toContain('Asiento Manual');
  });

  it('pide el país al abrir por primera vez y no permite continuar sin elegir', async () => {
    const { unmount, container } = renderizarSinPais('/');

    await waitFor(() => expect(screen.getByText('¿Qué configuración de región aplicarás?')).toBeTruthy());
    const confirmar = screen.getByRole('button', { name: 'Confirmar y continuar' }) as HTMLButtonElement;
    expect(confirmar.disabled).toBe(true);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByText('¿Qué configuración de región aplicarás?')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cerrar' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Otro país/ }));
    expect(confirmar.disabled).toBe(false);
    fireEvent.click(confirmar);

    await waitFor(() => {
      const actual = servicio.getSnapshot() as Snapshot;
      expect(actual.settings.country).toBe('other');
      expect(actual.settings.enabledModules).toContain('documents');
      expect(actual.settings.enabledModules).toContain('audit');
      expect(actual.settings.enabledModules).not.toContain('utm');
      expect(actual.settings.enabledModules).not.toContain('quick-journals');
      expect(actual.settings.enabledModules).not.toContain('cash-book');
      expect(actual.settings.enabledModules).toContain('manual-journals');
      expect(actual.settings.enabledModules).toContain('financial-ratios');
    });
    await waitFor(() => expect(screen.queryByText('¿Qué configuración de región aplicarás?')).toBeNull());
    await waitFor(() => expect(container.textContent).toContain('1. Ingreso Manual'));
    expect(container.textContent).toContain('Importadores');
    expect(container.textContent).not.toContain('Ingresar nuevo asiento Rápidos');

    unmount();
    renderizar('/');
    await waitFor(() => expect(screen.queryByText('¿Qué configuración de región aplicarás?')).toBeNull());
  });

  it('al elegir Chile mantiene los módulos tributarios chilenos', async () => {
    renderizarSinPais('/');

    await waitFor(() => expect(screen.getByText('¿Qué configuración de región aplicarás?')).toBeTruthy());
    expect(screen.queryByText(/Incluye los módulos tributarios/)).toBeNull();
    expect(screen.getByText('🇨🇱')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Chile\b/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar y continuar' }));

    await waitFor(() => {
      const actual = servicio.getSnapshot() as Snapshot;
      expect(actual.settings.country).toBe('CL');
      expect(actual.settings.enabledModules).toContain('documents');
      expect(actual.settings.enabledModules).toContain('quick-journals');
      expect(actual.settings.enabledModules).toContain('cash-book');
    });
    await waitFor(() => expect(screen.queryByText('¿Qué configuración de región aplicarás?')).toBeNull());
  });

  it('al configurar por mí mismo parte con todos los módulos y no vuelve a preguntar', async () => {
    const { unmount } = renderizarSinPais('/');

    await waitFor(() => expect(screen.getByText('¿Qué configuración de región aplicarás?')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Prefiero configurar el sistema por mí mismo/ }));

    await waitFor(() => {
      const actual = servicio.getSnapshot() as Snapshot;
      expect(actual.settings.country).toBe('manual');
      expect(actual.settings.enabledModules).toContain('conta-rj-import');
      expect(actual.settings.enabledModules).toContain('documents');
      expect(actual.settings.enabledModules).toContain('quick-journals');
    });
    await waitFor(() => expect(screen.queryByText('¿Qué configuración de región aplicarás?')).toBeNull());

    unmount();
    renderizar('/');
    await waitFor(() => expect(screen.queryByText('¿Qué configuración de región aplicarás?')).toBeNull());
  });

  it('aplica el país desde configuración con confirmación y cancelar no cambia nada', async () => {
    renderizar('/system/config?tab=modulos');

    await waitFor(() => expect(screen.getByText('Módulos habilitados')).toBeTruthy());
    expect(screen.getByRole('button', { name: /^Chile\b/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Volver a configurar región' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Otro país/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar país' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Se deshabilitarán');
    expect(dialog.textContent).toContain('Centralización IVA');
    expect(dialog.textContent).toContain('UTM por mes');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((servicio.getSnapshot() as Snapshot).settings.country).toBe('CL');

    fireEvent.click(screen.getByRole('button', { name: 'Aplicar país' }));
    const dialogOtro = await screen.findByRole('dialog');
    fireEvent.click(within(dialogOtro).getByRole('button', { name: 'Confirmar y aplicar' }));

    await waitFor(() => {
      const actual = servicio.getSnapshot() as Snapshot;
      expect(actual.settings.country).toBe('other');
      expect(actual.settings.enabledModules).toContain('documents');
      expect(actual.settings.enabledModules).toContain('audit');
      expect(actual.settings.enabledModules).not.toContain('utm');
      expect(actual.settings.enabledModules).not.toContain('quick-journals');
      expect(actual.settings.enabledModules).not.toContain('cash-book');
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: /Configuración manual/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar país' }));
    const dialogManual = await screen.findByRole('dialog');
    fireEvent.click(within(dialogManual).getByRole('button', { name: 'Confirmar y aplicar' }));

    await waitFor(() => {
      const actual = servicio.getSnapshot() as Snapshot;
      expect(actual.settings.country).toBe('manual');
      expect(actual.settings.enabledModules).toContain('conta-rj-import');
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Configuración manual · actual/ }).getAttribute('aria-pressed')).toBe('true');
    });
  });

  it('permite cambiar el país desde configuración y re-aplica su preset', async () => {
    renderizar('/system/config?tab=modulos');

    await waitFor(() => expect(screen.getByText('Módulos habilitados')).toBeTruthy());
    expect(screen.getByText('País de uso')).toBeTruthy();
    const aplicar = screen.getByRole('button', { name: 'Aplicar país' }) as HTMLButtonElement;
    expect(aplicar.disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /Otro país/ }));
    expect(aplicar.disabled).toBe(false);
    fireEvent.click(aplicar);

    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmar y aplicar' }));

    await waitFor(() => {
      const actual = servicio.getSnapshot() as Snapshot;
      expect(actual.settings.country).toBe('other');
      expect(actual.settings.enabledModules).toContain('documents');
      expect(actual.settings.enabledModules).not.toContain('quick-journals');
      expect(actual.settings.enabledModules).toContain('ledger');
    });
  });

  it('permite deshabilitar un módulo desde configuración y bloquea su ruta', async () => {
    const { unmount, container } = renderizar('/system/config?tab=modulos');

    await waitFor(() => expect(screen.getByText('Módulos habilitados')).toBeTruthy());
    expect(container.textContent).toContain('Empresa activa');
    expect(container.textContent).toContain('Año de trabajo');
    fireEvent.click(screen.getByRole('checkbox', { name: /Libro de Caja 14D/ }));
    expect(screen.getByText(/Cambios sin guardar/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar módulos' }));

    await waitFor(() => {
      const actual = servicio.getSnapshot() as Snapshot;
      expect(actual.settings.enabledModules).not.toContain('cash-book');
    });

    unmount();
    renderizar('/reports/cash-book/context');
    await waitFor(() => expect(screen.getByText('Módulo deshabilitado')).toBeTruthy());
  });

  it('muestra Compatibilidad bloqueada hasta habilitar ContaRJ y luego su panel', async () => {
    servicio.setEnabledModules({ modules: ['documents'] });
    const oculto = renderizar('/system/config?tab=compatibilidad');
    await waitFor(() => expect(screen.getByText(/Compatibilidad está deshabilitada/)).toBeTruthy());
    expect(screen.getByText('Módulos habilitados')).toBeTruthy();
    const tabBloqueada = screen.getByRole('tab', { name: /Compatibilidad/ }) as HTMLButtonElement;
    expect(tabBloqueada.disabled).toBe(true);
    expect(tabBloqueada.getAttribute('aria-selected')).toBe('false');
    expect(screen.queryByText('off')).toBeNull();
    fireEvent.click(tabBloqueada);
    expect(screen.getByText('Módulos habilitados')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cargar CSV de ContaRJ' })).toBeNull();
    oculto.unmount();

    servicio.setEnabledModules({ modules: ['documents', 'conta-rj-import'] });
    renderizar('/system/config?tab=compatibilidad');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cargar CSV de ContaRJ' })).toBeTruthy());
    expect((screen.getByRole('tab', { name: /Compatibilidad/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('confirma antes de importar un respaldo y aísla la zona de peligro', async () => {
    renderizar('/system/config?tab=utilidades');

    await waitFor(() => expect(screen.getByText('Zona de peligro')).toBeTruthy());
    expect(screen.getByText('Respaldos')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Importar SQLite' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Se reemplazará la base de datos actual');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('mantiene Asientos Rápidos disponible y filtra sus opciones por módulo', async () => {
    servicio.setEnabledModules({ modules: ['documents'] });

    const inicio = renderizar('/');
    await waitFor(() => expect(inicio.container.textContent).toContain('1. Ingreso Manual'));
    expect(inicio.container.textContent).not.toContain('Ingresar nuevo asiento Rápidos');
    inicio.unmount();

    const indice = renderizar('/accounting/quick-journals');
    await waitFor(() => expect(indice.container.textContent).toContain('Sin asientos rápidos configurados'));
    expect(indice.container.textContent).not.toContain('Configurar UTM');
    expect(indice.container.textContent).not.toContain('Abrir centralización IVA');
    indice.unmount();

    renderizar('/accounting/quick-journals/iva');
    await waitFor(() => expect(screen.getByText('Módulo deshabilitado')).toBeTruthy());
  });

  it('muestra el detalle de impuestos y resta notas de crédito en el libro', async () => {
    const anio = servicio.getSnapshot().settings.workingYear;
    servicio.setEnabledModules({ modules: ['documents', 'document-book-detail'] });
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
      plusOthTax: 5000,
      minusOthTax: 0,
      total: 124000,
      otherTaxes: [{ code: '24', rate: 31.5, amount: 5000 }],
    });
    servicio.createDocument({
      monthRegister: 12,
      yearRegister: anio,
      typeVc: 'V',
      rut: '11111111-1',
      entityName: 'Cliente Prueba',
      documentTypeId: 61,
      folio: 2,
      date: `${anio}-12-02`,
      net: 100000,
      exempt: 0,
      vatRec: 19000,
      vatNoRec: 0,
      plusOthTax: 0,
      minusOthTax: 0,
      total: 119000,
    });

    const conDetalle = renderizar(`/accounting/documents/query?month=12&year=${anio}`);
    await waitFor(() => expect(conDetalle.container.textContent).toContain('Imp. 24'));
    expect(conDetalle.container.textContent).not.toContain('Otros impuestos (+)');

    const nota = screen.getByRole('link', { name: '2' }).closest('tr');
    expect(nota?.textContent).toContain('-$100.000');
    expect(nota?.textContent).toContain('-$19.000');
    expect(nota?.textContent).toContain('-$119.000');
    conDetalle.unmount();

    servicio.setEnabledModules({ modules: ['documents'] });
    const sinDetalle = renderizar(`/accounting/documents/query?month=12&year=${anio}`);
    await waitFor(() => expect(sinDetalle.container.textContent).toContain('Otros impuestos (+)'));
    expect(sinDetalle.container.textContent).not.toContain('Imp. 24');
  });

  it('deja la UTM solo en configuración aunque el módulo esté habilitado', async () => {
    servicio.setEnabledModules({ modules: ['utm'] });

    const indice = renderizar('/accounting/quick-journals');
    await waitFor(() => expect(indice.container.textContent).toContain('Sin asientos rápidos configurados'));
    expect(indice.container.textContent).not.toContain('Configurar UTM');
    expect(indice.container.textContent).not.toContain('Abrir centralización IVA');
    indice.unmount();

    renderizar('/system/config?tab=tributario&sub=utm');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Editar UTM' })).toBeTruthy());
  });

  it('no muestra la tarjeta UTM en Asientos Rápidos aunque IVA habilite el módulo UTM', async () => {
    servicio.setEnabledModules({ modules: ['quick-journals'] });

    const indice = renderizar('/accounting/quick-journals');
    await waitFor(() => expect(indice.container.textContent).toContain('Asiento de apertura'));
    expect(indice.container.textContent).not.toContain('IVA mensual');
    expect(indice.container.textContent).not.toContain('Abrir centralización IVA');
    expect(screen.queryByRole('link', { name: 'Configurar UTM' })).toBeNull();
  });

  it('oculta la UTM cuando otros módulos tributarios están activos sin el módulo UTM', async () => {
    servicio.setEnabledModules({ modules: ['documents'] });

    const { container } = renderizar('/system/config?tab=tributario&sub=utm');
    await waitFor(() => expect(container.textContent).toContain('Patrones configurados'));
    expect(screen.queryByRole('button', { name: 'Editar UTM' })).toBeNull();
  });

  it('abre Asientos Rápidos sin opciones cuando no hay módulos tributarios', async () => {
    servicio.setEnabledModules({ modules: ['manual-journals'] });

    const indice = renderizar('/accounting/quick-journals');
    await waitFor(() => expect(indice.container.textContent).toContain('Sin asientos rápidos configurados'));
    expect(indice.container.textContent).not.toContain('Configurar UTM');
    expect(indice.container.textContent).not.toContain('Abrir centralización IVA');
  });

  it('oculta accesos de módulos deshabilitados en el inicio y en reportes', async () => {
    servicio.setEnabledModules({ modules: ['manual-journals'] });
    const inicio = renderizar('/');

    await waitFor(() => expect(inicio.container.textContent).toContain('1. Asientos contables'));
    expect(inicio.container.textContent).toContain('Ingresar nuevo asiento contable manual');
    expect(inicio.container.textContent).not.toContain('Ingresar nuevo asiento Rápidos');
    expect(inicio.container.textContent).not.toContain('Importador');
    expect(inicio.container.textContent).not.toContain('Gestión, Reportes y Análisis');

    inicio.unmount();
    const hub = renderizar('/reports/analytics');
    await waitFor(() => expect(hub.container.textContent).toContain('No hay reportes habilitados'));
    expect(hub.container.textContent).not.toContain('Ratios financieros');
  });

  it('muestra el número y enlace del asiento de IVA generado', async () => {
    const inicial = servicio.getSnapshot() as Snapshot;
    const anio = inicial.settings.workingYear;
    servicio.createManualJournal({
      date: `${anio}-01-31`,
      description: 'IVA del mes',
      entries: [
        { accountCode: '1010101', debit: 1000, credit: 0 },
        { accountCode: '2010920', debit: 0, credit: 1000 },
      ],
    });
    const generado = servicio.createQuickJournal({ slug: 'iva-monthly', year: anio, month: 1 }) as Snapshot;
    const run = generado.quickJournalRuns!.find((item) => item.month === 1)!;
    const journal = generado.journals.find((item) => item.id === run.journalId)!;

    renderizar('/accounting/quick-journals/iva');

    const enlaceTabla = await screen.findByRole('link', { name: new RegExp(`Asiento N° ${journal.entryNumber}`) });
    expect(enlaceTabla.getAttribute('href')).toBe(`/accounting/journals/${journal.id}/detail`);

    fireEvent.click(enlaceTabla.closest('tr')!);

    await waitFor(() => {
      const enlaces = screen.getAllByRole('link', { name: new RegExp(`Asiento N° ${journal.entryNumber}`) });
      expect(enlaces.length).toBeGreaterThanOrEqual(2);
      expect(enlaces.every((enlace) => enlace.getAttribute('href') === `/accounting/journals/${journal.id}/detail`)).toBe(true);
    });
  });

  it('usa una plantilla de asiento rápido personalizada en el asiento manual', async () => {
    servicio.createJournalShortcut({
      name: 'Pago de arriendo',
      description: 'Arriendo mensual',
      glosa: 'Pago de arriendo oficina',
      scope: 'company',
      items: [
        { accountCode: '4010905', side: 'debit' },
        { accountCode: '1010102', side: 'credit' },
      ],
    });

    const { container } = renderizar('/accounting/quick-journals');
    await waitFor(() => expect(container.textContent).toContain('Pago de arriendo'));
    expect(container.textContent).not.toContain('Ver cuentas y usar');
    expect(container.textContent).toContain('Esta empresa');
    expect(container.textContent).toContain('Personalizado');
    const fila = screen.getByText('Pago de arriendo').closest('article')!;
    const simulacion = within(fila).getByRole('table');
    expect(within(simulacion).getByText('Debe')).toBeTruthy();
    expect(within(simulacion).getByText('Haber')).toBeTruthy();
    const celdasGasto = [...within(simulacion).getByText('4010905').closest('tr')!.querySelectorAll('td')]
      .map((celda) => celda.textContent?.trim());
    expect(celdasGasto[1]).toBe('×');
    expect(celdasGasto[2]).toBe('');
    const celdasBanco = [...within(simulacion).getByText('1010102').closest('tr')!.querySelectorAll('td')]
      .map((celda) => celda.textContent?.trim());
    expect(celdasBanco[1]).toBe('');
    expect(celdasBanco[2]).toBe('×');

    const monto = screen.getByRole('spinbutton', { name: /Monto de la plantilla/ });
    fireEvent.change(monto, { target: { value: '1500' } });
    const usar = screen.getByRole('button', { name: /Usar plantilla Pago de arriendo/ }) as HTMLButtonElement;
    await waitFor(() => expect(usar.disabled).toBe(false));
    fireEvent.click(usar);

    await waitFor(() => expect(container.textContent).toContain('Nuevo Asiento Contable Manual'));
    const glosa = container.querySelector('#glosa-input') as HTMLInputElement;
    await waitFor(() => expect(glosa.value).toBe('Pago de arriendo oficina'));
    const accountInputs = [...container.querySelectorAll('#entries-body [data-account-search]')] as HTMLInputElement[];
    expect(accountInputs.map((input) => input.value)).toEqual(['4010905', '1010102']);
    const debits = [...container.querySelectorAll('input.debit-input')] as HTMLInputElement[];
    const credits = [...container.querySelectorAll('input.credit-input')] as HTMLInputElement[];
    expect(debits[0].value).toBe('1500');
    expect(credits[1].value).toBe('1500');
  });

  it('etiqueta las plantillas del sistema y personalizadas y filtra con el buscador', async () => {
    servicio.createJournalShortcut({
      name: 'Pago de arriendo',
      glosa: 'Pago de arriendo oficina',
      scope: 'company',
      items: [
        { accountCode: '4010905', side: 'debit' },
        { accountCode: '1010102', side: 'credit' },
      ],
    });

    const { container } = renderizar('/accounting/quick-journals');
    await waitFor(() => expect(container.textContent).toContain('Pago de arriendo'));
    expect(container.textContent).toContain('Sistema');
    expect(container.textContent).toContain('Personalizado');
    expect(container.textContent).toContain('Depósito a Banco');
    expect(container.textContent).toContain('Centralizaciones del sistema (1)');
    expect(container.textContent).toContain('Plantillas rápidas del sistema (2)');
    expect(container.textContent).not.toContain('IVA mensual');
    expect(container.textContent).not.toContain('Abrir centralización IVA');

    const buscador = screen.getByRole('searchbox', { name: 'Buscar asientos rápidos' });
    fireEvent.change(buscador, { target: { value: 'deposito' } });
    expect(container.textContent).toContain('Depósito a Banco');
    expect(container.textContent).toContain('Plantillas rápidas del sistema (1)');
    expect(container.textContent).not.toContain('Centralizaciones del sistema (');
    expect(container.textContent).not.toContain('Pago de Patentes');
    expect(container.textContent).not.toContain('Pago de arriendo');

    fireEvent.change(buscador, { target: { value: 'arriendo' } });
    expect(container.textContent).toContain('Pago de arriendo');
    expect(container.textContent).not.toContain('Pago de Patentes');
    expect(container.textContent).not.toContain('Depósito a Banco');
    expect(container.textContent).not.toContain('Plantillas rápidas del sistema (');

    fireEvent.change(buscador, { target: { value: 'zzzz' } });
    expect(container.textContent).toContain('Sin plantillas que coincidan');
  });

  it('muestra la vista previa del asiento de apertura y lo genera al confirmar', async () => {
    const anioActual = new Date().getFullYear();
    const origen = anioActual - 1;
    const conEmpresa = servicio.createOwner({
      rut: '66666666-6',
      name: 'Empresa Apertura',
      startMonth: 1,
      startYear: origen,
    }) as Snapshot;
    const empresa = conEmpresa.owners.find((owner) => owner.rut === '66666666-6')!;
    servicio.activateOwner({ id: empresa.id });
    servicio.createManualJournal({
      date: `${origen}-03-31`,
      description: 'Movimientos del ejercicio anterior',
      entries: [
        { accountCode: '1010101', debit: 1200, credit: 0 },
        { accountCode: '4010210', debit: 300, credit: 0 },
        { accountCode: '2010201', debit: 0, credit: 300 },
        { accountCode: '3010100', debit: 0, credit: 500 },
        { accountCode: '4010110', debit: 0, credit: 700 },
      ],
    });

    const indice = renderizar('/accounting/quick-journals');
    await waitFor(() => expect(indice.container.textContent).toContain('Asiento de apertura'));
    expect(indice.container.textContent).toContain('Centralizaciones del sistema (1)');
    const enlace = screen.getByRole('link', { name: 'Abrir asiento de apertura' }) as HTMLAnchorElement;
    expect(enlace.getAttribute('href')).toBe('/accounting/quick-journals/opening');
    indice.unmount();

    servicio.closePeriod({ year: origen });
    const { container } = renderizar('/accounting/quick-journals/opening');
    await waitFor(() => expect(container.textContent).toContain(`Asiento de apertura ${anioActual}`));
    expect(container.textContent).toContain(`Traspaso resultado ejercicio ${origen} a resultados acumulados`);
    expect(container.textContent).toContain('Utilidad $400');
    expect(container.textContent).toContain('3020200');

    const selectorAnio = screen.getByRole('combobox', { name: 'Año del asiento de apertura' }) as HTMLSelectElement;
    expect(selectorAnio.value).toBe(String(anioActual));
    fireEvent.change(selectorAnio, { target: { value: String(anioActual + 1) } });
    await waitFor(() => expect(container.textContent).toContain(`Debes cerrar primero el año ${anioActual}`));
    expect(container.textContent).toContain(`la apertura generable es al 01/01/${anioActual}`);
    expect((screen.getByRole('button', { name: 'Generar asiento de apertura' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(selectorAnio, { target: { value: String(anioActual) } });
    await waitFor(() => expect(container.textContent).toContain(`Asiento de apertura ${anioActual}`));

    const generar = screen.getByRole('button', { name: 'Generar asiento de apertura' }) as HTMLButtonElement;
    await waitFor(() => expect(generar.disabled).toBe(false));
    fireEvent.click(generar);
    expect(await screen.findByText(/Se generarán el asiento de apertura/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Generar' }));

    await waitFor(() => expect(container.textContent).toContain('Ya existe el asiento de apertura'));
    const snapshot = servicio.getSnapshot() as Snapshot;
    expect(snapshot.journals.some((journal) => journal.description === `Asiento de apertura ${anioActual}`)).toBe(true);
    expect(snapshot.journals.some((journal) => journal.description === `Traspaso resultado ejercicio ${origen} a resultados acumulados`)).toBe(true);
  });

  it('mantiene solo compras y ventas en la vista de importadores', async () => {
    const { container } = renderizar('/ingress/import');

    await waitFor(() => expect(container.textContent).toContain('Importar compras'));
    expect(container.textContent).toContain('Importar ventas');
    expect(screen.getByRole('button', { name: 'Importar compras' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Importar ventas' })).toBeTruthy();
    expect(container.textContent).not.toContain('Importador genérico');
    expect(container.textContent).not.toContain('¿Usas el formato anterior?');
  });

  it('muestra el balance generado con la estética de 0.1.0', async () => {
    const inicial = servicio.getSnapshot() as Snapshot;
    const anio = inicial.settings.workingYear;
    const owner = inicial.owners.find((item) => item.id === inicial.settings.activeOwnerId);
    const month = owner?.startMonth ?? 1;
    const mes = String(month).padStart(2, '0');
    const periodEnd = monthEnd(anio, month);
    servicio.createManualJournal({
      date: `${anio}-${mes}-15`,
      description: 'Asiento para el balance',
      entries: [
        { accountCode: '1010101', debit: 500, credit: 0 },
        { accountCode: '4010110', debit: 0, credit: 500 },
      ],
    });
    servicio.createManualJournal({
      date: `${anio}-${mes}-16`,
      description: 'Aporte de capital para el balance',
      entries: [
        { accountCode: '1010101', debit: 500, credit: 0 },
        { accountCode: '3010100', debit: 0, credit: 500 },
      ],
    });

    const { container } = renderizar(`/vc-documents/balance-tributario?year=${anio}&month=${month}`);

    await waitFor(() => expect(container.textContent).toContain('Balance Tributario de 8 Columnas'));
    expect(container.textContent).toContain('Empresa:');
    expect(container.textContent).toContain('RUT:');
    expect(container.textContent).toContain(
      `Periodo Comercial: 01/01/${anio} al ${periodEnd.slice(8, 10)}/${mes}/${anio}`,
    );
    for (const texto of ['Cuenta Contable', 'Sumas', 'Saldos', 'Inventario', 'Resultados']) {
      expect(container.textContent).toContain(texto);
    }
    expect(container.textContent).toContain('Resultado del Ejercicio');
    expect(container.textContent).toContain('Sumas Iguales');
    expect(container.textContent).not.toContain('Categoría');
    expect(container.textContent).not.toContain('sistemas@tributacion-nacional.cl');
    const filasCuerpo = [...container.querySelectorAll('tbody tr')];
    const filaCapital = filasCuerpo.find((fila) => fila.textContent?.includes('3010100'));
    const celdasCapital = [...(filaCapital?.querySelectorAll('td') ?? [])].map((celda) => celda.textContent?.trim());
    expect(celdasCapital[7]).toBe('500');
    const filasPie = [...container.querySelectorAll('tfoot tr')];
    const celdasSumasIguales = [...(filasPie[filasPie.length - 1]?.querySelectorAll('td') ?? [])]
      .map((celda) => celda.textContent?.trim());
    expect(celdasSumasIguales[5]).toBe('1.000');
    expect(celdasSumasIguales[6]).toBe('1.000');
    expect(celdasSumasIguales[7]).toBe('500');
    expect(celdasSumasIguales[8]).toBe('500');
    expect(screen.getByRole('link', { name: 'Exportar CSV' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Volver/ })).toBeTruthy();
    expect(container.querySelector('[data-name="year"] [role="combobox"]')).toBeTruthy();
    expect(container.querySelector('[data-name="month"] [role="combobox"]')).toBeTruthy();
    expect(container.textContent).toContain(
      'Art. 100 del Código Tributario, los antecedentes fueron presentados ante mí como fidedignos.',
    );
  });

  it('oculta la glosa del Art. 100 en pantalla cuando withArt100 es 0', async () => {
    const inicial = servicio.getSnapshot() as Snapshot;
    const anio = inicial.settings.workingYear;

    const { container } = renderizar(`/vc-documents/balance-tributario?year=${anio}&month=1&withArt100=0`);

    await waitFor(() => expect(container.textContent).toContain('Balance Tributario de 8 Columnas'));
    expect(container.textContent).not.toContain('Art. 100 del Código Tributario');
    const exportarCsv = screen.getByRole('link', { name: 'Exportar CSV' }) as HTMLAnchorElement;
    expect(exportarCsv.getAttribute('href')).toContain('withArt100=0');
  });

  it('propaga el check desmarcado desde el periodo a la pantalla y al CSV', async () => {
    const { container } = renderizar('/reports/balance-context');

    await waitFor(() => expect(container.textContent).toContain('Selecciona el periodo'));
    const check = screen.getByRole('checkbox', {
      name: 'Incluir glosa del Art. 100 del Código Tributario',
    }) as HTMLInputElement;
    expect(check.checked).toBe(true);

    fireEvent.click(check);
    expect(check.checked).toBe(false);

    const verBalance = screen.getByRole('link', { name: /Ver balance tributario/ }) as HTMLAnchorElement;
    expect(verBalance.getAttribute('href')).toContain('withArt100=0');
    fireEvent.click(verBalance);

    await waitFor(() => expect(container.textContent).toContain('Balance Tributario de 8 Columnas'));
    expect(container.textContent).not.toContain('Art. 100 del Código Tributario');
    const exportarCsv = screen.getByRole('link', { name: 'Exportar CSV' }) as HTMLAnchorElement;
    expect(exportarCsv.getAttribute('href')).toContain('withArt100=0');
  });

  it.each(rutas.filter((ruta) => ruta !== '/'))(
    'la vista %s no muestra el footer de contacto inexistente',
    async (ruta) => {
      const { container } = renderizar(ruta);

      await waitFor(() => expect(container.textContent).not.toContain('Cargando…'));
      expect(container.textContent).not.toContain('soporte@plasticina.local');
      expect(container.textContent).not.toContain('sistemas@tributacion-nacional.cl');
    },
  );

  it.each(rutas)('renderiza la vista %s sin lanzar errores', async (ruta) => {
    let contenedor!: HTMLElement;
    expect(() => {
      contenedor = renderizar(ruta).container;
    }).not.toThrow();

    expect(contenedor.textContent?.trim()).not.toBe('');
    await waitFor(() => expect(contenedor.textContent).not.toContain('Cargando…'));
    expect(contenedor.textContent?.trim()).not.toBe('');
  });

  it('muestra el control de documentos en un acordeón colapsado', async () => {
    const { container } = renderizar('/reports/cash-book');

    await waitFor(() => expect(container.textContent).toContain('Libro de Caja 14D'));
    const summary = screen.getByText(/Control de documentos/);
    const details = summary.closest('details');
    expect(details).not.toBeNull();
    expect(details?.hasAttribute('open')).toBe(false);
  });

  it('define, edita y elimina la base imponible de asientos manuales en el libro de caja', async () => {
    const anio = servicio.getSnapshot().settings.workingYear;
    servicio.createManualJournal({
      date: `${anio}-12-10`,
      description: 'Aporte de capital',
      entries: [
        { accountCode: '1010101', debit: 5000, credit: 0 },
        { accountCode: '3010100', debit: 0, credit: 5000 },
      ],
    });
    const { container } = renderizar(`/reports/cash-book?year=${anio}&month=12`);
    const overrideGuardado = () => (servicio.getSnapshot() as Snapshot).journalEntries
      .find((entry) => entry.accountCode === '1010101')?.taxBaseOverride;

    await waitFor(() => expect(container.textContent).toContain('sin determinar su efecto en la base imponible'));
    const resumenCuentas = screen.getByText(/Se están usando 2 cuentas de efectivo/);
    expect(resumenCuentas.closest('details')?.hasAttribute('open')).toBe(false);
    expect(container.textContent).toContain('Acciones');
    expect(screen.queryByRole('link', { name: 'Exportar CSV' })).toBeNull();
    expect((screen.getByRole('button', { name: 'Descargar CSV' }) as HTMLButtonElement).disabled).toBe(true);

    const entrada = screen.getByRole('textbox', { name: 'Base imponible movimiento 1' });
    fireEvent.change(entrada, { target: { value: '5000.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar base imponible movimiento 1' }));
    expect(overrideGuardado()).toBeNull();
    await waitFor(() => expect(container.textContent).toContain('Ingresa un número entero válido para la base imponible'));
    fireEvent.change(entrada, { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar base imponible movimiento 1' }));

    await waitFor(() => expect(overrideGuardado()).toBe(5000));
    await waitFor(() => expect(container.textContent).not.toContain('sin determinar su efecto en la base imponible'));
    expect(screen.queryByRole('link', { name: 'Exportar CSV' })).not.toBeNull();
    expect((screen.getByRole('button', { name: 'Descargar CSV' }) as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Editar base imponible movimiento 1' }));
    const edicion = screen.getByRole('textbox', { name: 'Base imponible movimiento 1' });
    fireEvent.change(edicion, { target: { value: '4000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar base imponible movimiento 1' }));
    await waitFor(() => expect(overrideGuardado()).toBe(4000));

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar base imponible movimiento 1' }));
    await waitFor(() => expect(overrideGuardado()).toBeNull());
    await waitFor(() => expect(container.textContent).toContain('sin determinar su efecto en la base imponible'));
  });

  it('el asistente de atajos guarda la base imponible sin determinar en el libro de caja', async () => {
    const anio = servicio.getSnapshot().settings.workingYear;
    servicio.createManualJournal({
      date: `${anio}-12-10`,
      description: 'Aporte de capital',
      entries: [
        { accountCode: '1010101', debit: 5000, credit: 0 },
        { accountCode: '3010100', debit: 0, credit: 5000 },
      ],
    });
    const { container } = renderizar(`/reports/cash-book?year=${anio}&month=12`);
    const overrideGuardado = () => (servicio.getSnapshot() as Snapshot).journalEntries
      .find((entry) => entry.accountCode === '1010101')?.taxBaseOverride;
    const abrirAsistente = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Abrir asistente de base imponible movimiento 1' }));
      expect(screen.getByRole('dialog')).not.toBeNull();
    };
    const aplicarAsistente = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Aplicar y guardar' }));
    };
    const advertenciaVisible = () => screen.getByRole('dialog').textContent
      ?.includes('Estás a punto de guardar un valor mayor que el monto de flujo, ¿deseas proceder?') ?? false;
    const volverASinDeterminar = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Eliminar base imponible movimiento 1' }));
      await waitFor(() => expect(overrideGuardado()).toBeNull());
      await waitFor(() => expect(container.textContent).toContain('sin determinar su efecto en la base imponible'));
    };

    await waitFor(() => expect(container.textContent).toContain('sin determinar su efecto en la base imponible'));

    abrirAsistente();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(overrideGuardado()).toBeNull();

    abrirAsistente();
    fireEvent.click(screen.getByRole('radio', { name: /El valor es cero/ }));
    aplicarAsistente();
    await waitFor(() => expect(overrideGuardado()).toBe(0));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(container.textContent).not.toContain('sin determinar su efecto en la base imponible'));
    expect(screen.queryByRole('link', { name: 'Exportar CSV' })).not.toBeNull();

    await volverASinDeterminar();
    abrirAsistente();
    aplicarAsistente();
    await waitFor(() => expect(overrideGuardado()).toBe(5000));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await volverASinDeterminar();
    abrirAsistente();
    fireEvent.click(screen.getByRole('radio', { name: /^Otro valor\b/ }));
    aplicarAsistente();
    expect(overrideGuardado()).toBeNull();
    expect(screen.getByRole('dialog')).not.toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: 'Valor de base imponible movimiento 1' }), {
      target: { value: '1234.5' },
    });
    aplicarAsistente();
    expect(overrideGuardado()).toBeNull();
    expect(screen.getByRole('dialog')).not.toBeNull();
    await waitFor(() => expect(container.textContent).toContain('Ingresa un número entero válido para la base imponible'));
    fireEvent.change(screen.getByRole('textbox', { name: 'Valor de base imponible movimiento 1' }), {
      target: { value: '1235' },
    });
    aplicarAsistente();
    await waitFor(() => expect(overrideGuardado()).toBe(1235));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await volverASinDeterminar();
    abrirAsistente();
    fireEvent.click(screen.getByRole('radio', { name: /Con efecto tributario ampliado/ }));
    expect(screen.queryByText('Reservado')).toBeNull();
    const valorAmpliado = screen.getByRole('textbox', { name: 'Valor de base imponible movimiento 1' }) as HTMLInputElement;
    const contarErroresEntero = () => (container.textContent ?? '')
      .split('Ingresa un número entero válido').length - 1;
    const erroresAntes = contarErroresEntero();
    for (const paso of ['-', '-2', '-25', '-250', '-2500']) {
      fireEvent.change(valorAmpliado, { target: { value: paso } });
      expect(valorAmpliado.value).toBe(paso);
      expect(document.activeElement).toBe(valorAmpliado);
      expect(contarErroresEntero()).toBe(erroresAntes);
    }
    aplicarAsistente();
    expect(overrideGuardado()).toBeNull();
    expect(screen.getByRole('dialog')).not.toBeNull();
    await waitFor(() => expect(container.textContent).toContain('Selecciona el tipo de ajuste al cierre (art. 21)'));
    fireEvent.click(screen.getByRole('radio', { name: /^Art\. 21 inciso tercero/ }));
    aplicarAsistente();
    await waitFor(() => expect(overrideGuardado()).toBe(-2500));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const ajustes = () => (servicio.getSnapshot() as Snapshot).closingAdjustments;
    expect(ajustes()).toHaveLength(1);
    expect(ajustes()[0]).toMatchObject({ kind: 'd', amount: -2500, date: `${anio}-12-31` });
    const ajusteId = ajustes()[0].id;
    await waitFor(() => expect(container.textContent).toContain('Ajustes al cierre (art. 21)'));
    expect(container.textContent).toContain('Art. 21 inciso tercero');
    expect(container.textContent).toContain('$250');

    fireEvent.click(screen.getByRole('button', { name: `Editar ajuste al cierre ${ajusteId}` }));
    expect(screen.getByRole('dialog')).not.toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /^Art\. 21 afecto inciso primero/ }));
    fireEvent.change(screen.getByRole('textbox', { name: `Monto ajuste al cierre ${ajusteId}` }), {
      target: { value: '-3000' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar y guardar' }));
    await waitFor(() => expect(overrideGuardado()).toBe(-3000));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(ajustes()[0]).toMatchObject({ kind: 'b', amount: -3000 });
    await waitFor(() => expect(container.textContent).toContain('Impuesto adicional 40%: $1.200'));

    expect(screen.queryByRole('button', { name: 'Editar base imponible movimiento 1' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Eliminar base imponible movimiento 1' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Revertir ajuste al cierre movimiento 1' }));
    await waitFor(() => expect(overrideGuardado()).toBeNull());
    expect(ajustes()).toHaveLength(0);
    await waitFor(() => expect(container.textContent).toContain('Sin ajustes al cierre generados'));
    await waitFor(() => expect(container.textContent).toContain('sin determinar su efecto en la base imponible'));
    expect(screen.getByRole('button', { name: 'Abrir asistente de base imponible movimiento 1' })).not.toBeNull();
    abrirAsistente();
    fireEvent.click(screen.getByRole('radio', { name: /^Otro valor\b/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Valor de base imponible movimiento 1' }), {
      target: { value: '6000' },
    });
    aplicarAsistente();
    expect(overrideGuardado()).toBeNull();
    expect(advertenciaVisible()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Seguir editando' }));
    expect(advertenciaVisible()).toBe(false);
    expect(overrideGuardado()).toBeNull();
    aplicarAsistente();
    expect(advertenciaVisible()).toBe(true);
    expect(overrideGuardado()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sí, guardar' }));
    await waitFor(() => expect(overrideGuardado()).toBe(6000));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('muestra la cantidad de ajustes al cierre en la card del libro de caja', async () => {
    const anio = servicio.getSnapshot().settings.workingYear;
    servicio.createManualJournal({
      date: `${anio}-11-10`,
      description: 'Gasto rechazado',
      entries: [
        { accountCode: '4010810', debit: 5000, credit: 0 },
        { accountCode: '1010101', debit: 0, credit: 5000 },
      ],
    });
    const origen = (servicio.getSnapshot() as Snapshot).journalEntries
      .find((entry) => entry.accountCode === '1010101' && entry.credit === 5000)!;
    servicio.setCashBookTaxBaseExpanded({ entryId: origen.id, taxBase: -5000, kind: 'b' });

    const { container } = renderizar('/reports/analytics');
    await waitFor(() => expect(container.textContent).toContain('1 ajuste al cierre'));
    expect(screen.queryByText('Ajustes al cierre')).toBeNull();
    const tarjeta14D = screen.getByText('Libro de Caja 14D').closest('a');
    expect(tarjeta14D?.textContent).toContain('1 ajuste al cierre');
  });

  it('muestra guion en acciones de documentos e iconos visibles en asientos manuales guardados', async () => {
    const anio = servicio.getSnapshot().settings.workingYear;
    const documentoId = crearDocumentoPendiente();
    servicio.postDocument({ id: documentoId, netAccount: '4010110' });
    servicio.recordPayment({
      documentId: documentoId, bankAccountCode: '1010101', amount: 119000, date: `${anio}-12-05`,
    });
    servicio.createManualJournal({
      date: `${anio}-12-10`,
      description: 'Aporte de capital',
      entries: [
        { accountCode: '1010101', debit: 5000, credit: 0 },
        { accountCode: '3010100', debit: 0, credit: 5000 },
      ],
    });
    const manual = (servicio.getSnapshot() as Snapshot).journalEntries
      .find((entry) => entry.accountCode === '1010101' && entry.debit === 5000)!;
    servicio.setCashBookTaxBase({ entryId: manual.id, taxBase: 5000 });

    const { container } = renderizar(`/reports/cash-book?year=${anio}&month=12`);
    await waitFor(() => expect(container.textContent).toContain('Cobro a clientes'));

    const filaDocumento = screen.getByText('Cobro a clientes').closest('tr');
    expect(filaDocumento?.textContent).toContain('—');

    const filaManual = screen.getByText('Aporte de capital').closest('tr');
    expect(filaManual).not.toBeNull();
    const editar = within(filaManual as HTMLElement)
      .getByRole('button', { name: 'Editar base imponible movimiento 2' });
    const eliminar = within(filaManual as HTMLElement)
      .getByRole('button', { name: 'Eliminar base imponible movimiento 2' });
    expect(editar.querySelector('svg')?.getAttribute('class')).toContain('h-3.5');
    expect(eliminar.querySelector('svg')?.getAttribute('class')).toContain('w-3.5');
  });

  it('guarda las reglas del 14D desde la página de contexto, recalculando el histórico', async () => {
    renderizar('/reports/cash-book/context');
    expect(await screen.findByRole('heading', { name: 'Reglas del Libro de Caja 14D' })).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Compras' }));
    expect(screen.queryByLabelText('33 Compras: incluir en el 14D')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Ventas' }));

    expect(screen.queryByLabelText('33 Ventas: incluir en el 14D')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Editar regla 33 Ventas' }));
    expect(screen.getByRole('button', { name: 'Editar regla 34 Ventas' })).toHaveProperty('disabled', true);
    const incluirVenta = await screen.findByLabelText('33 Ventas: incluir en el 14D');
    fireEvent.click(incluirVenta);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar regla 33 Ventas' }));
    await waitFor(() => expect(document.body.textContent).toContain('1 regla modificada'));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar reglas' }));
    expect(await screen.findByRole('heading', { name: 'Guardar reglas del 14D' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sí, recalcular y guardar' }));

    await waitFor(() => {
      const reglas = servicio.getSnapshot().settings.cashBookRules;
      expect(reglas).toHaveLength(1);
      expect(reglas[0].effectiveFrom).toBeNull();
      expect(reglas[0].byKey['33:V'].incluir).toBe(false);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Editar regla 33 Ventas' }));
    fireEvent.click(await screen.findByLabelText('33 Ventas: incluir en el 14D'));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar regla 33 Ventas' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar reglas' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sí, recalcular y guardar' }));
    await waitFor(() => {
      const reglas = servicio.getSnapshot().settings.cashBookRules;
      expect(reglas).toHaveLength(2);
      expect(reglas[1].effectiveFrom).toBeNull();
      expect(reglas[1].byKey['33:V'].incluir).toBe(true);
    });
  });

  it('prueba una regla del 14D en el modal sin guardar cambios', async () => {
    renderizar('/reports/cash-book/context');
    expect(await screen.findByRole('heading', { name: 'Reglas del Libro de Caja 14D' })).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Compras' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Probar regla 33 Compras' }));
    expect(await screen.findByRole('heading', { name: 'Probar regla 33 Compras' })).toBeTruthy();
    expect(document.querySelector('.simulation-modal-panel')).not.toBeNull();
    expect(document.querySelector('.simulation-modal-body')).not.toBeNull();
    expect(document.body.textContent).toContain('$124.000');
    expect(document.body.textContent).toContain('-$105.000');

    const pagadoAhora = await screen.findByLabelText('Probar regla 33 Compras: pagado en este movimiento');
    fireEvent.change(pagadoAhora, { target: { value: '62000' } });
    await waitFor(() => expect(document.body.textContent).toContain('-$52.500'));
    expect(document.body.textContent).toContain('50,0%');

    fireEvent.click(screen.getByRole('radio', { name: /A activo/ }));
    await waitFor(() => expect(document.body.textContent).toContain('-$50.000'));

    fireEvent.click(screen.getByRole('radio', { name: /A gasto/ }));
    await waitFor(() => expect(document.body.textContent).toContain('-$52.500'));

    const cerrar = screen.getAllByRole('button', { name: 'Cerrar' });
    fireEvent.click(cerrar[cerrar.length - 1]);
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Probar regla 33 Compras' })).toBeNull());
    expect(document.body.textContent).toContain('Sin cambios');
    expect(screen.getByRole('button', { name: 'Guardar reglas' })).toHaveProperty('disabled', true);
  });

  it('redirige la ruta anterior de reportes al centro de análisis', async () => {
    expect(redireccion.destino).toBe('/reports/analytics');
    const { container } = renderizar(redireccion.ruta);

    expect(await screen.findByRole('heading', { name: 'Reportes y Análisis' })).toBeTruthy();
    expect(container.textContent).toContain('Sin contabilizar');
    expect(container.textContent).toContain('Saldos pendientes');
    expect(container.textContent).toContain('Asientos descuadrados');
    expect(container.textContent).toContain('Permanecen hasta cobrarse o pagarse');
    expect(container.textContent).toContain('en el Ejercicio');
    expect(container.textContent).not.toContain('Contexto');
    expect(screen.getByRole('button', { name: 'Libros y control' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tributario (Chile)' })).toBeTruthy();
    expect(container.textContent).toContain('Gestión de cobros y pagos');
    expect(container.textContent).toContain('Libros contables y control');
    expect(container.textContent).not.toContain('Comprobación tributaria');
    expect(container.textContent).toContain('Especiales Financieros');
    expect(container.textContent).toContain('Tributario (Chile)');
    expect(container.textContent).not.toContain('Especiales Tributarios');
    expect(container.textContent).not.toContain('Libro Diario');
    expect(container.textContent).toContain('Libro Mayor');
    expect(container.textContent).toContain('Libro de Caja 14D');
    expect(container.textContent).not.toContain('Reglas del Libro de Caja 14D');
    expect(container.textContent).toContain('Libro de Compras y Ventas');
    expect(container.textContent).toContain('Balance de 8 columnas');
    expect(container.textContent).toContain('Auditoría Ventas y Compras');
    expect(container.textContent).toContain('Modelos NIIF Pyme');
    expect(container.textContent).toContain('Estado de situación financiera');
    expect(container.textContent).toContain('Estado de resultados');

    const texto = container.textContent ?? '';
    const orden = [
      'Cobros y pagos',
      'Libro Mayor',
      'Libro de Compras y Ventas',
      'Libro diario (asientos del sistema)',
      'Auditoría Ventas y Compras',
      'Estado de situación financiera',
      'Estado de resultados',
      'Ratios financieros',
      'Balance de 8 columnas',
      'Libro de Caja 14D',
    ];
    let posicion = 0;
    orden.forEach((titulo) => {
      const indice = texto.indexOf(titulo, posicion);
      expect(indice).toBeGreaterThanOrEqual(0);
      posicion = indice + titulo.length;
    });
  });

  it('muestra los ratios financieros con reemplazo desde su contexto', async () => {
    const { container } = renderizar('/reports/financial-ratios/context');
    expect(await screen.findByRole('heading', { name: 'Ratios financieros' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Generar ratios financieros' }));

    expect(await screen.findByRole('heading', { name: 'Notas metodológicas' })).toBeTruthy();
    expect(container.textContent).toContain('Razón corriente');
    expect(container.textContent).toContain('Prueba ácida');
    expect(container.textContent).toContain('Cobertura de intereses');
    expect(container.textContent).toContain('Sin datos');
    expect(container.textContent).toContain('Reemplazo');
    expect(container.textContent).toContain('$0 ÷ $0');
    expect(container.textContent).not.toContain('Detalle de cálculo y fuentes');
    expect(container.textContent).not.toContain('Estado de situación financiera NIIF Pyme');
    expect(container.textContent).not.toContain('Estado de resultados por función NIIF Pyme');
    expect(screen.getByRole('button', { name: 'Exportar CSV' })).toBeTruthy();
  });

  it('no muestra la edición de un asiento manual de otra empresa', async () => {
    const inicial = servicio.getSnapshot() as Snapshot;
    const anio = inicial.settings.workingYear;
    const propio = inicial.settings.activeOwnerId!;
    const conEmpresa = servicio.createOwner({
      rut: '22222222-2', name: 'Empresa Ajena', startMonth: 1, startYear: anio,
    }) as Snapshot;
    const ajena = conEmpresa.owners.find((owner) => owner.rut === '22222222-2')!;
    servicio.activateOwner({ id: ajena.id });
    const creado = servicio.createManualJournal({
      date: `${anio}-01-15`,
      description: 'Asiento de otra empresa',
      entries: [
        { accountCode: '1010101', debit: 1000, credit: 0 },
        { accountCode: '3010100', debit: 0, credit: 1000 },
      ],
    }) as Snapshot;
    const asiento = creado.journals.find(
      (journal) => journal.ownerId === ajena.id && journal.description === 'Asiento de otra empresa',
    )!;
    servicio.activateOwner({ id: propio });

    const { container } = renderizar(`/accounting/manual-journals/${asiento.id}/edit`);
    await waitFor(() => expect(container.textContent).toContain('Asiento no encontrado.'));
    expect(container.textContent).not.toContain('Actualizar Asiento Manual');
  });

  it('no muestra la edición de un asiento de documento de otra empresa', async () => {
    const inicial = servicio.getSnapshot() as Snapshot;
    const anio = inicial.settings.workingYear;
    const propio = inicial.settings.activeOwnerId!;
    const conEmpresa = servicio.createOwner({
      rut: '33333333-3', name: 'Empresa Documento Ajena', startMonth: 1, startYear: anio,
    }) as Snapshot;
    const ajena = conEmpresa.owners.find((owner) => owner.rut === '33333333-3')!;
    servicio.activateOwner({ id: ajena.id });
    const documentoId = crearDocumentoPendiente(7);
    const contabilizado = servicio.postDocument({ id: documentoId, netAccount: '4010110' }) as Snapshot;
    const asiento = contabilizado.journals.find(
      (journal) => journal.ownerId === ajena.id && journal.vcDocumentId === documentoId,
    )!;
    servicio.activateOwner({ id: propio });

    const { container } = renderizar(`/accounting/journals/${asiento.id}/edit`);
    await waitFor(() => expect(container.textContent).toContain('Asiento no encontrado.'));
    expect(container.textContent).not.toContain('Actualizar Asiento');
  });

  it('redirige el libro diario a asientos del sistema conservando el rango', async () => {
    const anio = servicio.getSnapshot().settings.workingYear;
    const { container } = renderizar(`/reports/journal-book?date_from=${anio}-01-01&date_to=${anio}-12-31`);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Exportar PDF' })).toBeTruthy());
    expect(container.textContent).toContain('Asientos Contables del Sistema');
    expect(container.textContent).toContain('Exportar CSV');
    expect(container.textContent).not.toContain('Libro Diario Contable');
  });
});
