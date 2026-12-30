import type { ReactNode } from 'react';
import type { ClassNameProps } from './types';

export interface CardProps extends ClassNameProps {
  children: ReactNode;
}

export interface CardHeaderProps extends ClassNameProps {
  title?: ReactNode;
  subtitle?: string;
  actions?: ReactNode;
  children?: ReactNode;
}

export interface CardBodyProps extends ClassNameProps {
  children: ReactNode;
}

export function Card({ children, className = '' }: CardProps) {
  return (
    <section className={`bg-white border border-slate-200 rounded-xl shadow-sm ${className}`.trim()}>
      {children}
    </section>
  );
}

export function CardHeader({ title, subtitle, actions, children, className = '' }: CardHeaderProps) {
  return (
    <header className={`flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 ${className}`.trim()}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-3">
          {title !== undefined && <h2 className="text-sm font-bold text-slate-800">{title}</h2>}
          {children}
        </div>
        {subtitle !== undefined && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
      </div>
      {actions !== undefined && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function CardBody({ children, className = '' }: CardBodyProps) {
  return <div className={`p-5 ${className}`.trim()}>{children}</div>;
}
