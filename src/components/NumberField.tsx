import type { ChangeEvent, InputHTMLAttributes } from 'react';
import { inputClass } from './Field';

export interface NumberFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: number | string;
  onValueChange: (value: number) => void;
}

export function NumberField({
  value,
  onValueChange,
  min,
  max,
  step,
  className = '',
  ...rest
}: NumberFieldProps) {
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.currentTarget.value;
    const parsed = Number(raw);
    onValueChange(raw === '' || !Number.isFinite(parsed) ? 0 : parsed);
  };

  return (
    <input
      {...rest}
      type="number"
      inputMode="decimal"
      value={value}
      min={min}
      max={max}
      step={step}
      className={`${inputClass} ${className}`.trim()}
      onChange={handleChange}
    />
  );
}
