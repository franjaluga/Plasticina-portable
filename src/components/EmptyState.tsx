import type { ReactNode } from 'react';
import type { ClassNameProps } from './types';

export interface EmptyStateProps extends ClassNameProps {
  title?: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({
  title = 'No hay registros',
  description,
  icon,
  action,
  className = '',
}: EmptyStateProps) {
  return (
    <div className={`p-8 text-center border border-dashed border-gray-300 rounded-lg bg-gray-50/50 ${className}`.trim()}>
      {icon !== undefined && <div className="mb-3 text-slate-400">{icon}</div>}
      <p className="text-sm font-semibold text-slate-700">{title}</p>
      {description !== undefined && <p className="mt-1 text-xs text-slate-500">{description}</p>}
      {action !== undefined && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}
