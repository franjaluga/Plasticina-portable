import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { AccountPicker } from '../src/components/AccountPicker';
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
});
