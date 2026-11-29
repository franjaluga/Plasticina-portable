import type { ReactNode } from 'react';
import type { ClassNameProps } from './types';

export interface FormActionsProps extends ClassNameProps {
  onCancel?: () => void;
  onSave?: () => void;
  saveLabel?: string;
  cancelLabel?: string;
  saving?: boolean;
  disabled?: boolean;
  children?: ReactNode;
}

export function FormActions({
  onCancel,
  onSave,
  saveLabel = 'Guardar',
  cancelLabel = 'Cancelar',
  saving = false,
  disabled = false,
  children,
  className = '',
}: FormActionsProps) {
  return (
    <div className={`mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4 ${className}`.trim()}>
      {children}
      {onCancel !== undefined && (
        <button
          type="button"
          className="px-4 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-300 rounded-lg shadow-sm transition hover:bg-gray-50"
          onClick={onCancel}
          disabled={disabled}
        >
          {cancelLabel}
        </button>
      )}
      <button
        type={onSave !== undefined ? 'button' : 'submit'}
        className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 border border-transparent rounded-lg shadow-sm transition hover:bg-indigo-700 ring-2 ring-indigo-500 ring-offset-2"
        onClick={onSave}
        disabled={disabled || saving}
      >
        {saving ? 'Guardando…' : saveLabel}
      </button>
    </div>
  );
}
