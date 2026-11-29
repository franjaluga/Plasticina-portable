import type { ReactNode } from 'react';
import type { ClassNameProps } from './types';

export type StatTone = 'indigo' | 'emerald' | 'amber' | 'red' | 'slate';

const toneClass: Record<StatTone, string> = {
  indigo: 'text-indigo-600',
  emerald: 'text-emerald-600',
  amber: 'text-amber-600',
  red: 'text-red-600',
  slate: 'text-slate-900',
};

export interface StatCardProps extends ClassNameProps {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  tone?: StatTone;
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'slate',
  className = '',
}: StatCardProps) {
  return (
    <div className={`bg-white border border-gray-200 rounded-lg shadow-sm p-4 ${className}`.trim()}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</span>
        {icon !== undefined && <span className="text-slate-400">{icon}</span>}
      </div>
      <div className={`mt-2 text-2xl font-bold tracking-tight ${toneClass[tone]}`}>{value}</div>
      {hint !== undefined && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}
