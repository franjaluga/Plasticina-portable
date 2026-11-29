import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { ClassNameProps } from './types';

export interface ModalProps extends ClassNameProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function Modal({ open, onClose, title, children, footer, className = '' }: ModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return () => {
      document.removeEventListener('keydown', handler);
      previous?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title !== undefined ? titleId : undefined}
        tabIndex={-1}
        className={`w-full max-w-xl bg-white rounded-xl shadow-xl border border-gray-200 ${className}`.trim()}
        onClick={(event) => event.stopPropagation()}
      >
        {title !== undefined && (
          <div className="flex items-center justify-between gap-2 px-5 py-3 border-b border-gray-200">
            <h2 id={titleId} className="text-base font-semibold text-slate-900">{title}</h2>
            <button
              type="button"
              className="text-slate-500 hover:text-slate-900"
              aria-label="Cerrar"
              onClick={onClose}
            >
              ×
            </button>
          </div>
        )}
        <div className="p-5">{children}</div>
        {footer !== undefined && (
          <div className="flex justify-end gap-2 px-5 py-3 border-t border-gray-200">{footer}</div>
        )}
      </div>
    </div>,
    document.body,
  );
}
