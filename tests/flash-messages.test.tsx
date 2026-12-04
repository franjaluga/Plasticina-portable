import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FlashMessages } from '../src/components/FlashMessages';
import { AppProvider, useApp } from '../src/state/AppContext';

const snapshot = {
  settings: { activeOwnerId: 1, workingYear: 2026, cashAccountCodes: [] },
  owners: [],
};

function Avisos() {
  const { messages, flash, dismiss } = useApp();
  const avisar = (texto: string) => flash('success', texto);

  return (
    <>
      <button type="button" onClick={() => avisar('Guardado')}>Avisar</button>
      <button type="button" onClick={() => flash('error', 'Falló')}>Avisar error</button>
      <button type="button" onClick={() => avisar('Primero')}>Avisar primero</button>
      <button type="button" onClick={() => avisar('Segundo')}>Avisar segundo</button>
      <FlashMessages messages={messages} onDismiss={dismiss} />
    </>
  );
}

describe('duración de los avisos', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.plasticina = {
      call: async (method) => {
        if (method === 'getSnapshot') return snapshot;
        return undefined;
      },
    };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function montar() {
    await act(async () => {
      render(
        <AppProvider>
          <Avisos />
        </AppProvider>,
      );
    });
  }

  it('oculta un aviso a los dos segundos', async () => {
    await montar();
    fireEvent.click(screen.getByRole('button', { name: 'Avisar' }));

    expect(screen.getByRole('alert').textContent).toContain('Guardado');
    act(() => {
      vi.advanceTimersByTime(1999);
    });
    expect(screen.getByRole('alert')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('mantiene los errores hasta cerrarlos manualmente', async () => {
    await montar();
    fireEvent.click(screen.getByRole('button', { name: 'Avisar error' }));

    expect(screen.getByRole('alert').textContent).toContain('Falló');
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByRole('alert').textContent).toContain('Falló');

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar mensaje' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('permite cerrar manualmente antes de los dos segundos', async () => {
    await montar();
    fireEvent.click(screen.getByRole('button', { name: 'Avisar' }));

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar mensaje' }));
    expect(screen.queryByRole('alert')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('no elimina el aviso equivocado cuando hay varios', async () => {
    await montar();
    fireEvent.click(screen.getByRole('button', { name: 'Avisar primero' }));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Avisar segundo' }));

    expect(screen.getAllByRole('alert')).toHaveLength(2);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    const restantes = screen.getAllByRole('alert');
    expect(restantes).toHaveLength(1);
    expect(restantes[0].textContent).toContain('Segundo');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
