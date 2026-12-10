import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Card, CardBody, CardHeader, Field, PageHeader, Select } from '../../components';
import { currentYear, date, money, monthName, monthOptions, yearOptions } from '../../lib/format';
import { documentBookGroups, documentRows } from '../../lib/selectors';
import type { DocumentBookGroup, DocumentBookTotals, DocumentRow } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

const AMOUNT_COLUMNS: Array<{ key: keyof DocumentBookTotals; label: string }> = [
  { key: 'net', label: 'Neto' },
  { key: 'exempt', label: 'Exento' },
  { key: 'vatRec', label: 'IVA recuperable' },
  { key: 'vatNoRec', label: 'IVA no recuperable' },
  { key: 'plusOthTax', label: 'Otros impuestos (+)' },
  { key: 'minusOthTax', label: 'Impuestos retenidos (-)' },
  { key: 'total', label: 'Total' },
];

function downloadCsv(text: string, filename: string) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function PeriodoLabel({ month, year }: { month: string; year: string }) {
  const monthNumber = Number(month);
  const label = monthNumber >= 1 && monthNumber <= 12
    ? `${monthName(monthNumber).charAt(0).toUpperCase()}${monthName(monthNumber).slice(1)} / ${year}`
    : year || 'Todos los periodos';
  return <>{label}</>;
}

function SubtotalCells({ totals }: { totals: DocumentBookTotals }) {
  return (
    <>
      {AMOUNT_COLUMNS.map((column) => (
        <td key={column.key} className="px-4 py-2 text-right">
          {money(totals[column.key])}
        </td>
      ))}
    </>
  );
}

function taxCodesFor(rows: DocumentRow[]): string[] {
  return Array.from(new Set(rows.flatMap((row) => (row.otherTaxes ?? []).map((tax) => tax.code))))
    .sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));
}

function taxAmountFor(row: DocumentRow, code: string): number {
  return (row.otherTaxes ?? [])
    .filter((tax) => tax.code === code)
    .reduce((sum, tax) => sum + tax.amount, 0);
}

function TaxCells({ rows, taxCodes }: { rows: DocumentRow[]; taxCodes: string[] }) {
  return (
    <>
      {taxCodes.map((code) => (
        <td key={code} className="px-4 py-2 text-right">
          {money(rows.reduce((sum, row) => sum + taxAmountFor(row, code), 0))}
        </td>
      ))}
    </>
  );
}

function BookGroup({ group, taxCodes, columnCount }: { group: DocumentBookGroup; taxCodes: string[]; columnCount: number }) {
  return (
    <tbody className="divide-y divide-slate-200 bg-white">
      <tr className="bg-slate-100">
        <td colSpan={columnCount} className="px-4 py-2 text-xs font-bold uppercase tracking-wide text-slate-700">
          {group.documentTypeId} · {group.documentTypeName}
        </td>
      </tr>
      {group.rows.map((row) => (
        <tr key={row.id} className="hover:bg-gray-50">
          <td className="px-4 py-3">
            <Link
              to={`/accounting/documents/${row.id}`}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
            >
              {row.folio}
            </Link>
          </td>
          <td className="px-4 py-3 whitespace-nowrap text-slate-600">{date(row.date)}</td>
          <td className="px-4 py-3">
            <span className="font-semibold text-slate-800">{row.entityRut}</span>
            <span className="block max-w-[180px] truncate text-[11px] text-slate-500">
              {row.entityName}
            </span>
          </td>
          {AMOUNT_COLUMNS.map((column) => (
            <td key={column.key} className="px-4 py-3 text-right">
              {money(row[column.key])}
            </td>
          ))}
          {taxCodes.map((code) => (
            <td key={code} className="px-4 py-3 text-right">
              {money(taxAmountFor(row, code))}
            </td>
          ))}
        </tr>
      ))}
      <tr className="border-t border-slate-300 bg-slate-50 font-semibold text-slate-800">
        <td colSpan={3} className="px-4 py-2 text-right uppercase">
          Subtotal {group.documentTypeId}
        </td>
        <SubtotalCells totals={group.totals} />
        <TaxCells rows={group.rows} taxCodes={taxCodes} />
      </tr>
    </tbody>
  );
}

export function DocumentQueryPage() {
  const { snapshot, run, busy, flash } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [typeVc, setTypeVc] = useState('');
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');

  useEffect(() => {
    setTypeVc(searchParams.get('type_vc') ?? searchParams.get('typeVc') ?? '');
    setMonth(searchParams.get('month') ?? '');
    setYear(searchParams.get('year') ?? '');
  }, [searchParams]);

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const activeOwnerId = snapshot.settings.activeOwnerId;
  const rows = documentRows(snapshot).filter((row) => {
    if (activeOwnerId !== null && row.ownerId !== activeOwnerId) return false;
    if (typeVc && row.typeVc !== typeVc) return false;
    if (month && String(row.monthRegister) !== month) return false;
    if (year && String(row.yearRegister) !== year) return false;
    return true;
  });
  const book = documentBookGroups(rows);
  const taxCodes = taxCodesFor(rows);
  const columnCount = 3 + AMOUNT_COLUMNS.length + taxCodes.length;
  const typeLabel = typeVc === 'C' ? 'Compras' : typeVc === 'V' ? 'Ventas' : 'Compras y Ventas';

  const handleDownload = () => {
    const params: Record<string, string> = {};
    if (typeVc) params.typeVc = typeVc;
    if (month) params.month = month;
    if (year) params.year = year;
    void run('exportCsv', { kind: 'documents', params })
      .then((text) => {
        downloadCsv(text, 'documentos.csv');
        flash('success', 'CSV de documentos generado correctamente.');
      })
      .catch(() => {});
  };

  const syncParams = (next: { typeVc: string; month: string; year: string }) => {
    const params = new URLSearchParams();
    if (next.typeVc) params.set('type_vc', next.typeVc);
    if (next.month) params.set('month', next.month);
    if (next.year) params.set('year', next.year);
    setSearchParams(params);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Libro de Compras y Ventas"
        subtitle="Consulta documentos registrados por tipo, mes y año"
        backHref="/accounting/analytics"
        backLabel="Volver"
        actions={
          <button
            type="button"
            disabled={busy}
            onClick={handleDownload}
            className="px-3 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-60"
          >
            Exportar CSV
          </button>
        }
      />

      <Card className="mb-4">
        <CardHeader title="Filtros" />
        <CardBody>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Tipo V/C" htmlFor="queryTypeVc">
              <Select
                name="typeVc"
                options={[
                  { value: '', label: 'Todos' },
                  { value: 'V', label: 'Venta' },
                  { value: 'C', label: 'Compra' },
                ]}
                value={typeVc}
                required={false}
                onValueChange={(value) => {
                  setTypeVc(value);
                  syncParams({ typeVc: value, month, year });
                }}
              />
            </Field>
            <Field label="Mes" htmlFor="queryMonth">
              <Select
                name="month"
                options={[{ value: '', label: 'Todos' }, ...monthOptions()]}
                value={month}
                required={false}
                onValueChange={(value) => {
                  setMonth(value);
                  syncParams({ typeVc, month: value, year });
                }}
              />
            </Field>
            <Field label="Año" htmlFor="queryYear">
              <Select
                name="year"
                options={[
                  { value: '', label: 'Todos' },
                  ...yearOptions(currentYear() - 5, currentYear() + 1),
                ]}
                value={year}
                required={false}
                onValueChange={(value) => {
                  setYear(value);
                  syncParams({ typeVc, month, year: value });
                }}
              />
            </Field>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title={
            <>
              Registro de {typeLabel} · Periodo: <PeriodoLabel month={month} year={year} />
            </>
          }
        />
        <CardBody>
          <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white shadow-sm">
            <table className="table-auto min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-gray-800 text-[11px] font-bold uppercase tracking-wider text-white">
                <tr>
                  <th className="px-4 py-3 text-left">Folio</th>
                  <th className="px-4 py-3 text-left">Fecha</th>
                  <th className="px-4 py-3 text-left">RUT / Entidad</th>
                  {AMOUNT_COLUMNS.map((column) => (
                    <th key={column.key} className="px-4 py-3 text-right">
                      {column.label}
                    </th>
                  ))}
                  {taxCodes.map((code) => (
                    <th key={code} className="px-4 py-3 text-right">
                      Imp. {code}
                    </th>
                  ))}
                </tr>
              </thead>
              {book.groups.length > 0 ? (
                <>
                  {book.groups.map((group) => (
                    <BookGroup
                      key={group.documentTypeId}
                      group={group}
                      taxCodes={taxCodes}
                      columnCount={columnCount}
                    />
                  ))}
                  <tfoot>
                    <tr className="border-t-2 border-slate-800 bg-gray-800 font-bold text-white">
                      <td colSpan={3} className="px-4 py-3 text-right uppercase">
                        Total general
                      </td>
                      <SubtotalCells totals={book.totals} />
                      <TaxCells rows={rows} taxCodes={taxCodes} />
                    </tr>
                  </tfoot>
                </>
              ) : (
                <tbody>
                  <tr>
                    <td colSpan={columnCount} className="px-4 py-8 text-center text-sm text-slate-500">
                      No se encontraron documentos con los filtros seleccionados.
                    </td>
                  </tr>
                </tbody>
              )}
            </table>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
