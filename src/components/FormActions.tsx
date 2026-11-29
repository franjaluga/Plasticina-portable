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
    <div className={`mt-4 flex flex-wrap items-center justify-end gap-2 ${className}`.trim()}>
      {children}
      {onCancel !== undefined && (
        <button
          type="button"
          className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-slate-50"
          onClick={onCancel}
          disabled={disabled}
        >
          {cancelLabel}
        </button>
      )}
      <button
        type={onSave !== undefined ? 'button' : 'submit'}
        className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700"
        onClick={onSave}
        disabled={disabled || saving}
      >
        {saving ? 'Guardando…' : saveLabel}
      </button>
    </div>
  );
}
