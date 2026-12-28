import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { ClassNameProps } from './types';

export interface ModalProps extends ClassNameProps {
  open: boolean;
  onClose: () => void;
  dismissible?: boolean;
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
  bodyClassName?: string;
}

export function Modal({ open, onClose, dismissible = true, title, children, footer, className = '', bodyClassName }: ModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus({ preventScroll: true });
    const handler = (event: KeyboardEvent) => {
      if (dismissible && event.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', handler);
    return () => {
      document.removeEventListener('keydown', handler);
      previous?.focus({ preventScroll: true });
    };
  }, [open, dismissible]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={(event) => {
        if (dismissible && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title !== undefined ? titleId : undefined}
        tabIndex={-1}
        className={`w-full max-w-2xl max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden bg-white rounded-2xl shadow-xl border border-slate-200 ${className}`.trim()}
        onClick={(event) => event.stopPropagation()}
      >
        {title !== undefined && (
          <div className="flex shrink-0 items-center justify-between gap-4 px-6 py-5 border-b border-slate-200">
            <h2 id={titleId} className="text-base font-bold text-slate-900">{title}</h2>
            {dismissible && (
              <button
                type="button"
                className="text-2xl leading-none text-slate-400 hover:text-slate-600"
                aria-label="Cerrar"
                onClick={onClose}
              >
                ×
              </button>
            )}
          </div>
        )}
        <div className={bodyClassName ?? 'p-6 overflow-y-auto min-h-0'}>{children}</div>
        {footer !== undefined && (
          <div className="flex shrink-0 justify-end gap-3 px-6 py-4 border-t border-slate-200">{footer}</div>
        )}
      </div>
    </div>,
    document.body,
  );
}
