import type { ReactNode } from 'react';
import type { FieldBaseProps } from './types';

export const inputClass = 'w-full text-xs border border-gray-300 rounded-md px-3 py-2 bg-white';
export const textAreaClass = 'w-full text-xs border border-gray-300 rounded-md px-3 py-2 bg-white';

export interface FieldProps extends FieldBaseProps {
  children: ReactNode;
}

export function Field({
  label,
  hint,
  error,
  required = false,
  disabled = false,
  htmlFor,
  children,
  className = '',
}: FieldProps) {
  return (
    <div className={`mb-3 ${disabled ? 'opacity-75' : ''} ${className}`.trim()}>
      {label !== undefined && (
        <label htmlFor={htmlFor} className="block mb-1 text-xs font-semibold text-slate-700">
          {label}
          {required && <span className="ml-1 text-red-500">*</span>}
        </label>
      )}
      {children}
      {error !== undefined && error !== '' ? (
        <p className="mt-1 text-xs text-red-600">{error}</p>
      ) : hint !== undefined && hint !== '' ? (
        <p className="mt-1 text-xs text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}
