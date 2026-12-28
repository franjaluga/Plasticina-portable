import { useState } from 'react';
import { Icon, Modal } from '../../components';
import type { CountryCode } from '../../lib/modules';
import { useApp } from '../../state/AppContext';

interface CountryOption {
  value: CountryCode;
  label: string;
  flag?: string;
}

const COUNTRY_OPTIONS: CountryOption[] = [
  { value: 'CL', label: 'Chile', flag: '🇨🇱' },
  { value: 'other', label: 'Otro país' },
];

export interface CountrySelectorProps {
  initialCountry?: CountryCode | null;
  dismissible?: boolean;
  onClose?: () => void;
}

export function CountrySelector({ initialCountry = null, dismissible = false, onClose }: CountrySelectorProps = {}) {
  const { run, busy, flash } = useApp();
  const [selected, setSelected] = useState<CountryCode | null>(initialCountry);

  const confirm = () => {
    if (!selected || busy) return;
    void run('setCountry', { country: selected })
      .then(() => {
        flash('success', 'País guardado. Los módulos se ajustaron para tu caso.');
        onClose?.();
      })
      .catch(() => {});
  };

  const confirmManual = () => {
    if (busy) return;
    setSelected('manual');
    void run('setCountry', { country: 'manual' })
      .then(() => {
        flash('success', 'Modo manual activado: todos los módulos están habilitados. Ajústalos en Configuración → Módulos.');
        onClose?.();
      })
      .catch(() => {});
  };

  return (
    <Modal
      open
      dismissible={dismissible}
      onClose={() => onClose?.()}
      title="¿Qué configuración de región aplicarás?"
      footer={(
        <button
          type="button"
          disabled={!selected || busy}
          onClick={confirm}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? 'Guardando…' : 'Confirmar y continuar'}
        </button>
      )}
    >
      <p className="mb-5 text-sm leading-relaxed text-slate-600">
        Esto te ayudará a seleccionar los mejores módulos para tu caso. Aunque también puedes
        configurarlo a tus necesidades. En caso de que no sepas, puedes dejar la configuración
        por defecto y cambiarla luego sin problemas.
      </p>
      <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label="País de uso">
        {COUNTRY_OPTIONS.map((option) => {
          const isSelected = selected === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={isSelected}
              disabled={busy}
              onClick={() => setSelected(option.value)}
              className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 ${
                isSelected
                  ? 'border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500'
                  : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50'
              }`}
            >
              {option.flag ? (
                <span aria-hidden="true" className="flex h-10 w-10 flex-none items-center justify-center text-[22px] leading-none">
                  {option.flag}
                </span>
              ) : (
                <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-xl ${isSelected ? 'bg-indigo-600 text-on-accent' : 'bg-indigo-50 text-indigo-600'}`}>
                  <Icon name="globe" className="h-5 w-5" />
                </span>
              )}
              <span className={`flex-1 text-base font-bold ${isSelected ? 'text-indigo-800' : 'text-slate-800'}`}>
                {option.label}
              </span>
              {isSelected && (
                <span
                  aria-hidden="true"
                  className="ml-auto flex h-6 w-6 flex-none items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white"
                >
                  ✓
                </span>
              )}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={confirmManual}
        className={`mt-3 flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
          selected === 'manual'
            ? 'border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500'
            : 'border-slate-300 bg-white hover:border-indigo-300 hover:bg-indigo-50'
        }`}
      >
        <span className={`flex h-9 w-9 flex-none items-center justify-center rounded-lg ${selected === 'manual' ? 'bg-indigo-600 text-on-accent' : 'bg-slate-100 text-slate-600'}`}>
          <Icon name="settings" className="h-5 w-5" />
        </span>
        <span>
          <span className={`block text-sm font-semibold ${selected === 'manual' ? 'text-indigo-800' : 'text-slate-700'}`}>
            Prefiero configurar el sistema por mí mismo
          </span>
          <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">
            Sin configuración de región: se habilitarán todos los módulos y los ajustas a tu manera en Configuración → Módulos.
          </span>
        </span>
      </button>
      {!dismissible && (
        <p className="mt-4 text-xs text-slate-400">
          Una vez confirmado, no volveremos a preguntar en aperturas siguientes.
        </p>
      )}
    </Modal>
  );
}
