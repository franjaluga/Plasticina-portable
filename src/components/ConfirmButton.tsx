import type { ButtonHTMLAttributes } from 'react';
import type { ClassNameProps } from './types';

export interface ConfirmButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'className'>,
    ClassNameProps {
  message?: string;
  onConfirm: () => void;
}

export function ConfirmButton({
  message = '¿Está seguro? Esta acción no se puede deshacer.',
  onConfirm,
  className = '',
  children,
  type = 'button',
  disabled = false,
  ...rest
}: ConfirmButtonProps) {
  const handleClick = () => {
    if (window.confirm(message)) onConfirm();
  };

  return (
    <button
      {...rest}
      type={type}
      disabled={disabled}
        className={`px-3 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg shadow-sm transition hover:bg-red-700 ${className}`.trim()}
      onClick={handleClick}
    >
      {children ?? 'Confirmar'}
    </button>
  );
}
