import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { ClassNameProps } from './types';

export interface PageHeaderProps extends ClassNameProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  backHref?: string;
  backLabel?: string;
  onBack?: () => void;
}

export function PageHeader({
  title,
  subtitle,
  actions,
  backHref,
  backLabel = 'Volver',
  onBack,
  className = '',
}: PageHeaderProps) {
  return (
    <header className={`mb-6 ${className}`.trim()}>
      {backHref !== undefined && (
        backHref.startsWith('/') ? (
          <Link
            to={backHref}
            onClick={onBack}
            className="inline-block mb-3 text-xs font-semibold text-indigo-600 hover:underline"
          >
            ← {backLabel}
          </Link>
        ) : (
          <a
            href={backHref}
            onClick={onBack}
            className="inline-block mb-3 text-xs font-semibold text-indigo-600 hover:underline"
          >
            ← {backLabel}
          </a>
        )
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-gray-800">{title}</h1>
          {subtitle !== undefined && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
        </div>
        {actions !== undefined && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}
