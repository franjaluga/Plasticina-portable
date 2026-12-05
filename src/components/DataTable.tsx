import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { ClassNameProps, DataTableColumn } from './types';

export interface DataTableProps<T> extends ClassNameProps {
  columns: readonly DataTableColumn<T>[];
  rows: readonly T[];
  emptyMessage?: string;
  onRowClick?: (row: T) => void;
  rowClassName?: (row: T, index: number) => string;
  keyOf?: (row: T, index: number) => string | number;
}

export function DataTable<T>({
  columns,
  rows,
  emptyMessage = 'No hay datos para mostrar.',
  onRowClick,
  rowClassName,
  keyOf,
  className = '',
}: DataTableProps<T>) {
  const renderCell = (row: T, column: DataTableColumn<T>) => {
    if (column.render) return column.render(row);
    const value = (row as Record<string, unknown>)[column.key];
    if (value === null || value === undefined) return '';
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
    return String(value);
  };

  const handleRowKeyDown = (event: ReactKeyboardEvent<HTMLTableRowElement>, row: T) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onRowClick?.(row);
    }
  };

  return (
    <div className={`overflow-x-auto border border-slate-200 rounded-xl bg-white shadow-sm ${className}`.trim()}>
      <table className="table-auto min-w-full divide-y divide-slate-200 text-left text-xs">
        <thead className="bg-gray-800 text-[11px] font-bold uppercase tracking-wider text-white">
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                className={`px-4 py-3 text-left ${column.className ?? ''}`.trim()}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 bg-white">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-4 py-8 text-center text-sm text-slate-500">
                {emptyMessage}
              </td>
            </tr>
          ) : (
            rows.map((row, index) => (
              <tr
                key={keyOf ? keyOf(row, index) : index}
                className={`${onRowClick ? 'cursor-pointer hover:bg-gray-50' : ''} ${rowClassName ? rowClassName(row, index) : ''}`.trim()}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                onKeyDown={onRowClick ? (event) => handleRowKeyDown(event, row) : undefined}
                tabIndex={onRowClick ? 0 : undefined}
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={`px-4 py-3 text-slate-700 ${column.className ?? ''}`.trim()}
                  >
                    {renderCell(row, column)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
