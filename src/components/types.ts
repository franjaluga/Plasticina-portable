import type { ReactNode } from 'react';

export interface ClassNameProps {
  className?: string;
}

export interface FieldBaseProps extends ClassNameProps {
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  htmlFor?: string;
  name?: string;
}

export interface SelectOption {
  value: string | number;
  label: string;
}

export interface AccountOption {
  code: string;
  name: string;
  ownerId?: number | string | null;
}

export interface DataTableColumn<T> {
  key: string;
  label: string;
  render?: (row: T) => ReactNode;
  className?: string;
}

export type FlashMessageType = 'success' | 'error' | 'warning' | 'info';

export interface FlashMessage {
  id: number;
  type: FlashMessageType | (string & {});
  text: string;
}
