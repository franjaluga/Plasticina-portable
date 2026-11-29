import { useMemo } from 'react';
import type { ClassNameProps } from './types';

export interface CurrencyProps extends ClassNameProps {
  value: number | string | null | undefined;
  currency?: string;
  fractionDigits?: number;
}

export function Currency({
  value,
  currency = 'CLP',
  fractionDigits,
  className = '',
}: CurrencyProps) {
  const formatted = useMemo(() => {
    const numeric = typeof value === 'number' ? value : Number(value ?? 0);
    const safe = Number.isFinite(numeric) ? numeric : 0;
    const options: Intl.NumberFormatOptions = {
      style: 'currency',
      currency,
      ...(fractionDigits === undefined
        ? {}
        : { minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits }),
    };
    return new Intl.NumberFormat('es-CL', options).format(safe);
  }, [value, currency, fractionDigits]);

  return <span className={className}>{formatted}</span>;
}
