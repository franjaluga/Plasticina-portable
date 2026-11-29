import type { ReactNode } from 'react';
import type { ClassNameProps } from './types';

export interface CardProps extends ClassNameProps {
  children: ReactNode;
}

export interface CardHeaderProps extends ClassNameProps {
  title?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}

export interface CardBodyProps extends ClassNameProps {
  children: ReactNode;
}

export function Card({ children, className = '' }: CardProps) {
  return (
    <section className={`bg-white border border-gray-200 rounded-lg shadow-sm ${className}`.trim()}>
      {children}
    </section>
  );
}

export function CardHeader({ title, actions, children, className = '' }: CardHeaderProps) {
  return (
    <header className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-gray-200 ${className}`.trim()}>
      <div className="flex items-center gap-2">
        {title !== undefined && <h2 className="text-sm font-semibold text-slate-900">{title}</h2>}
        {children}
      </div>
      {actions !== undefined && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  );
}

export function CardBody({ children, className = '' }: CardBodyProps) {
  return <div className={`p-4 ${className}`.trim()}>{children}</div>;
}
