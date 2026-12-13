import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { AccountPicker } from '../src/components/AccountPicker';
import { Modal } from '../src/components/Modal';
import { Select } from '../src/components/Select';
import type { AccountOption } from '../src/components/types';

const opciones = [
  { value: '1', label: 'Uno' },
  { value: 2, label: 'Dos' },
];

const cuentas: AccountOption[] = [
  { code: '4010110', name: 'Ventas afectas', ownerId: 1 },
  { code: '1010101', name: 'Caja', ownerId: 1 },
  { code: '6010101', name: 'Compras', ownerId: 2 },
];

function SelectControlado({ onCambio }: { onCambio?: (valor: string) => void }) {
  const [valor, setValor] = useState('');
  return (
    <Select
      name="tipo"
      options={opciones}
      value={valor}
      onValueChange={(siguiente) => {
        setValor(siguiente);
        onCambio?.(siguiente);
      }}
    />
  );
}

function PickerControlado({
  codeOnly = false,
  onCambio,
  onError,
}: {
  codeOnly?: boolean;
  onCambio?: (valor: string) => void;
  onError?: (mensaje: string) => void;
}) {
  const [valor, setValor] = useState('');
  return (
    <form>
      <AccountPicker
        name="cuenta"
        accounts={cuentas}
        ownerId={1}
        codeOnly={codeOnly}
        value={valor}
        onValueChange={(siguiente) => {
          setValor(siguiente);
          onCambio?.(siguiente);
        }}
        onError={onError}
      />
      <button type="submit">Guardar</button>
    </form>
  );
}

function ModalConEntrada({ onCerrar }: { onCerrar?: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState('');
  return (
    <>
      <button type="button" onClick={() => setAbierto(true)}>Abrir modal</button>
      <Modal
        open={abierto}
        title="Prueba"
        onClose={() => {
          setAbierto(false);
          onCerrar?.();
        }}
      >
        <input
          aria-label="Texto modal"
          value={texto}
          onChange={(event) => setTexto(event.currentTarget.value)}
        />
      </Modal>
    </>
  );
}

describe('Modal', () => {
  it('no roba el foco del input mientras se digita y Escape sigue cerrando', () => {
    const cierre = vi.fn();
    render(<ModalConEntrada onCerrar={cierre} />);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir modal' }));
    const entrada = screen.getByRole('textbox', { name: 'Texto modal' }) as HTMLInputElement;
    entrada.focus();
    for (const paso of ['-', '-2', '-25', '-250']) {
      fireEvent.change(entrada, { target: { value: paso } });
      expect(entrada.value).toBe(paso);
      expect(document.activeElement).toBe(entrada);
    }
    fireEvent.keyDown(entrada, { key: 'Escape' });
    expect(cierre).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('componentes de selección', () => {
  it('selecciona una opción con el mouse y actualiza el campo oculto', () => {
    const cambio = vi.fn();
    const { container } = render(<SelectControlado onCambio={cambio} />);
    const disparador = screen.getByRole('combobox');
    const oculto = container.querySelector('input[name="tipo"]') as HTMLInputElement;

    expect(oculto.value).toBe('');
    fireEvent.click(disparador);
    expect(disparador.getAttribute('aria-expanded')).toBe('true');
    fireEvent.mouseDown(screen.getByRole('option', { name: 'Dos' }));

    expect(cambio).toHaveBeenCalledWith('2');
    expect(oculto.value).toBe('2');
    expect(disparador.getAttribute('aria-expanded')).toBe('false');
    expect(disparador.textContent).toContain('Dos');
  });

  it('selecciona una opción con el teclado', () => {
    const cambio = vi.fn();
    const { container } = render(<SelectControlado onCambio={cambio} />);
    const disparador = screen.getByRole('combobox');

    fireEvent.keyDown(disparador, { key: 'ArrowDown' });
    fireEvent.keyDown(disparador, { key: 'ArrowDown' });
    fireEvent.keyDown(disparador, { key: 'Enter' });

    expect(cambio).toHaveBeenCalledWith('1');
    expect((container.querySelector('input[name="tipo"]') as HTMLInputElement).value).toBe('1');
  });

  it('exige un valor válido cuando el selector es obligatorio', () => {
    const setCustomValidity = vi.spyOn(HTMLInputElement.prototype, 'setCustomValidity');
    const { container, rerender } = render(
      <Select name="tipo" options={opciones} value="" onValueChange={() => {}} />,
    );
    const oculto = container.querySelector('input[name="tipo"]') as HTMLInputElement;

    expect(oculto.required).toBe(true);
    expect(oculto.readOnly).toBe(true);
    expect(setCustomValidity).toHaveBeenCalledWith('Seleccione una opción válida.');

    rerender(<Select name="tipo" options={opciones} value="1" onValueChange={() => {}} />);
    expect(setCustomValidity).toHaveBeenLastCalledWith('');
    setCustomValidity.mockRestore();
  });

  it('elige una cuenta con un clic y escribe su código en el campo oculto', () => {
    const cambio = vi.fn();
    const { container } = render(<PickerControlado onCambio={cambio} />);
    const entrada = screen.getByRole('combobox');
    const oculto = container.querySelector('input[name="cuenta"]') as HTMLInputElement;

    fireEvent.change(entrada, { target: { value: 'Ventas' } });
    fireEvent.keyDown(entrada, { key: 'ArrowDown' });
    fireEvent.mouseDown(screen.getByRole('option', { name: /4010110/ }));

    expect(cambio).toHaveBeenLastCalledWith('4010110');
    expect(oculto.value).toBe('4010110');
    expect(entrada.getAttribute('aria-expanded')).toBe('false');
  });

  it('elige una cuenta con las flechas y Enter', () => {
    const cambio = vi.fn();
    const { container } = render(<PickerControlado onCambio={cambio} />);
    const entrada = screen.getByRole('combobox');

    fireEvent.change(entrada, { target: { value: 'Caja' } });
    fireEvent.keyDown(entrada, { key: 'ArrowDown' });
    fireEvent.keyDown(entrada, { key: 'Enter' });

    expect(cambio).toHaveBeenLastCalledWith('1010101');
    expect((container.querySelector('input[name="cuenta"]') as HTMLInputElement).value).toBe('1010101');
  });

  it('prioriza las cuentas de la empresa indicada antes de deduplicar por código', () => {
    const compartidas: AccountOption[] = [
      { code: '1010101', name: 'Caja empresa uno', ownerId: 1 },
      { code: '1010101', name: 'Caja empresa dos', ownerId: 2 },
      { code: '6010101', name: 'Compras empresa dos', ownerId: 2 },
    ];
    render(
      <form>
        <AccountPicker name="cuenta" accounts={compartidas} ownerId={2} onValueChange={() => {}} />
      </form>,
    );
    const entrada = screen.getByRole('combobox');

    fireEvent.change(entrada, { target: { value: '1010101' } });

    expect(screen.getByText('Caja empresa dos')).toBeTruthy();
    expect(screen.queryByText('Caja empresa uno')).toBeNull();
  });

  it('valida que se escriba una cuenta cuando el campo es obligatorio', () => {
    render(
      <form>
        <AccountPicker name="cuenta" accounts={cuentas} required onValueChange={() => {}} />
      </form>,
    );
    const entrada = screen.getByRole('combobox') as HTMLInputElement;

    expect(entrada.hasAttribute('required')).toBe(true);
    expect(entrada.checkValidity()).toBe(false);
    fireEvent.change(entrada, { target: { value: '4010110' } });
    expect(entrada.checkValidity()).toBe(true);
  });

  it('oculta las sugerencias y normaliza el nombre de la cuenta al enviar en modo codeOnly', () => {
    const cambio = vi.fn();
    const { container } = render(<PickerControlado codeOnly onCambio={cambio} />);
    const entrada = screen.getByRole('combobox');
    const oculto = container.querySelector('input[name="cuenta"]') as HTMLInputElement;

    expect(container.querySelector('[role="listbox"]')).toBeNull();
    fireEvent.change(entrada, { target: { value: 'Ventas afectas' } });
    fireEvent.keyDown(entrada, { key: 'ArrowDown' });
    expect(container.querySelector('[role="listbox"]')).toBeNull();

    fireEvent.submit(container.querySelector('form')!);
    expect(cambio).toHaveBeenLastCalledWith('4010110');
    expect(oculto.value).toBe('4010110');
  });

  it('informa el error al enviar una cuenta inexistente en modo codeOnly', () => {
    const onError = vi.fn();
    const { container } = render(<PickerControlado codeOnly onError={onError} />);
    const entrada = screen.getByRole('combobox') as HTMLInputElement;

    fireEvent.change(entrada, { target: { value: 'Cuenta inexistente' } });
    fireEvent.submit(container.querySelector('form')!);

    expect(onError).toHaveBeenCalledWith(expect.stringContaining('No existe una cuenta contable'));
    expect(entrada.validationMessage).toContain('No existe una cuenta contable');
  });

  it('muestra las sugerencias de cuenta en un panel flotante fuera del contenedor', () => {
    const { container } = render(<PickerControlado />);
    const entrada = screen.getByRole('combobox');

    fireEvent.mouseDown(entrada);

    const panel = document.body.querySelector('[role="listbox"]') as HTMLElement;
    expect(panel).toBeTruthy();
    expect(container.querySelector('[role="listbox"]')).toBeNull();
    expect(panel.style.position).toBe('fixed');
    expect(panel.getAttribute('data-placement')).toBe('bottom');
  });

  it('abre las sugerencias hacia arriba cuando no hay espacio debajo del campo', () => {
    render(<PickerControlado />);
    const entrada = screen.getByRole('combobox');
    entrada.getBoundingClientRect = () => ({
      top: 700,
      bottom: 730,
      left: 20,
      right: 320,
      width: 300,
      height: 30,
      x: 20,
      y: 700,
      toJSON: () => ({}),
    }) as DOMRect;

    fireEvent.mouseDown(entrada);

    const panel = document.body.querySelector('[role="listbox"]') as HTMLElement;
    expect(panel.getAttribute('data-placement')).toBe('top');
    expect(panel.style.bottom).not.toBe('');
  });

  it('abre el menú del Select en un panel flotante y permite elegir', () => {
    const cambio = vi.fn();
    const { container } = render(<SelectControlado onCambio={cambio} />);
    const disparador = screen.getByRole('combobox');

    fireEvent.click(disparador);

    const menu = document.body.querySelector('[role="listbox"]') as HTMLElement;
    expect(menu).toBeTruthy();
    expect(container.querySelector('[role="listbox"]')).toBeNull();
    expect(menu.style.position).toBe('fixed');

    fireEvent.mouseDown(screen.getByRole('option', { name: 'Dos' }));

    expect(cambio).toHaveBeenCalledWith('2');
    expect(document.body.querySelector('[role="listbox"]')).toBeNull();
  });
});
