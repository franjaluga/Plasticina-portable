import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Card, CardBody, CardHeader, Field, PageHeader, Select } from '../../components';
import { currentYear, date, money, monthName, monthOptions, yearOptions } from '../../lib/format';
import { isModuleEnabled } from '../../lib/modules';
import { exportPdfReport } from '../../lib/pdfReport';
import { documentBookGroups, documentRows, signedBookAmount } from '../../lib/selectors';
import type { DocumentBookGroup, DocumentBookTotals, DocumentRow } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

const BOOK_COLUMNS_BEFORE_TAX: Array<{ key: keyof DocumentBookTotals; label: string }> = [
  { key: 'net', label: 'Neto' },
  { key: 'exempt', label: 'Exento' },
  { key: 'vatRec', label: 'IVA recuperable' },
  { key: 'vatNoRec', label: 'IVA no recuperable' },
];

const BOOK_COLUMNS_AFTER_TAX: Array<{ key: keyof DocumentBookTotals; label: string }> = [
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

function BookAmountCells({
  columns,
  valueFor,
  className = 'px-4 py-2 text-right',
}: {
  columns: Array<{ key: keyof DocumentBookTotals; label: string }>;
  valueFor: (key: keyof DocumentBookTotals) => number;
  className?: string;
}) {
  return (
    <>
      {columns.map((column) => (
        <td key={column.key} className={className}>
          {money(valueFor(column.key))}
        </td>
      ))}
    </>
  );
}

function taxCodesFor(rows: DocumentRow[]): string[] {
  return Array.from(new Set(rows.flatMap((row) => (row.otherTaxes ?? []).map((tax) => tax.code))))
    .sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));
}

function otherTaxDetailTotal(row: DocumentRow): number {
  return (row.otherTaxes ?? []).reduce((sum, tax) => sum + tax.amount, 0);
}

function taxAmountFor(row: DocumentRow, code: string): number {
  const amount = (row.otherTaxes ?? [])
    .filter((tax) => tax.code === code)
    .reduce((sum, tax) => sum + tax.amount, 0);
  return signedBookAmount(row, amount);
}

function residualTaxFor(row: DocumentRow): number {
  return signedBookAmount(row, row.plusOthTax - otherTaxDetailTotal(row));
}

function hasResidualTaxes(rows: DocumentRow[]): boolean {
  return rows.some((row) => row.plusOthTax !== otherTaxDetailTotal(row));
}

function residualTaxesFor(rows: DocumentRow[]): number {
  return rows.reduce((sum, row) => sum + residualTaxFor(row), 0);
}

function TaxCells({
  rows,
  taxCodes,
  className = 'px-4 py-2 text-right',
}: {
  rows: DocumentRow[];
  taxCodes: string[];
  className?: string;
}) {
  return (
    <>
      {taxCodes.map((code) => (
        <td key={code} className={className}>
          {money(rows.reduce((sum, row) => sum + taxAmountFor(row, code), 0))}
        </td>
      ))}
    </>
  );
}

function TaxHeaders({ taxCodes, hasResidual }: { taxCodes: string[]; hasResidual: boolean }) {
  return (
    <>
      {taxCodes.map((code) => (
        <th key={code} className="px-4 py-3 text-right">
          Imp. {code}
        </th>
      ))}
      {hasResidual && <th className="px-4 py-3 text-right">Otros impuestos (sin detalle)</th>}
    </>
  );
}

function BookGroup({
  group,
  taxCodes,
  showTaxDetail,
  hasResidual,
  columnCount,
}: {
  group: DocumentBookGroup;
  taxCodes: string[];
  showTaxDetail: boolean;
  hasResidual: boolean;
  columnCount: number;
}) {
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
          <BookAmountCells
            columns={BOOK_COLUMNS_BEFORE_TAX}
            valueFor={(key) => signedBookAmount(row, row[key])}
            className="px-4 py-3 text-right"
          />
          {showTaxDetail ? (
            <>
              <TaxCells rows={[row]} taxCodes={taxCodes} className="px-4 py-3 text-right" />
              {hasResidual && (
                <td className="px-4 py-3 text-right">{money(residualTaxFor(row))}</td>
              )}
            </>
          ) : (
            <td className="px-4 py-3 text-right">{money(signedBookAmount(row, row.plusOthTax))}</td>
          )}
          <BookAmountCells
            columns={BOOK_COLUMNS_AFTER_TAX}
            valueFor={(key) => signedBookAmount(row, row[key])}
            className="px-4 py-3 text-right"
          />
        </tr>
      ))}
      <tr className="border-t border-slate-300 bg-slate-50 font-semibold text-slate-800">
        <td colSpan={3} className="px-4 py-2 text-right uppercase">
          Subtotal {group.documentTypeId}
        </td>
        <BookAmountCells columns={BOOK_COLUMNS_BEFORE_TAX} valueFor={(key) => group.totals[key]} />
        {showTaxDetail ? (
          <>
            <TaxCells rows={group.rows} taxCodes={taxCodes} />
            {hasResidual && (
              <td className="px-4 py-2 text-right">{money(residualTaxesFor(group.rows))}</td>
            )}
          </>
        ) : (
          <td className="px-4 py-2 text-right">{money(group.totals.plusOthTax)}</td>
        )}
        <BookAmountCells columns={BOOK_COLUMNS_AFTER_TAX} valueFor={(key) => group.totals[key]} />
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
  const showTaxDetail = isModuleEnabled(snapshot.settings, 'document-book-detail');
  const taxCodes = showTaxDetail ? taxCodesFor(rows) : [];
  const hasResidual = showTaxDetail && hasResidualTaxes(rows);
  const taxColumnCount = showTaxDetail ? taxCodes.length + (hasResidual ? 1 : 0) : 1;
  const columnCount = 3 + BOOK_COLUMNS_BEFORE_TAX.length + taxColumnCount + BOOK_COLUMNS_AFTER_TAX.length;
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

  const handleDownloadPdf = () => {
    const params: Record<string, string> = {};
    if (typeVc) params.typeVc = typeVc;
    if (month) params.month = month;
    if (year) params.year = year;
    void exportPdfReport(run, flash, {
      kind: 'documents',
      params,
      filename: 'documentos.pdf',
      title: 'Libro de compras y ventas',
      successMessage: 'PDF de documentos generado correctamente.',
    }).catch(() => {});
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
          <>
            <button
              type="button"
              disabled={busy}
              onClick={handleDownload}
              className="px-3 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-60"
            >
              Exportar CSV
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleDownloadPdf}
              className="px-3 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg disabled:opacity-60"
            >
              Exportar PDF
            </button>
          </>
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
                  {BOOK_COLUMNS_BEFORE_TAX.map((column) => (
                    <th key={column.key} className="px-4 py-3 text-right">
                      {column.label}
                    </th>
                  ))}
                  {showTaxDetail ? (
                    <TaxHeaders taxCodes={taxCodes} hasResidual={hasResidual} />
                  ) : (
                    <th className="px-4 py-3 text-right">Otros impuestos (+)</th>
                  )}
                  {BOOK_COLUMNS_AFTER_TAX.map((column) => (
                    <th key={column.key} className="px-4 py-3 text-right">
                      {column.label}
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
                      showTaxDetail={showTaxDetail}
                      hasResidual={hasResidual}
                      columnCount={columnCount}
                    />
                  ))}
                  <tfoot>
                    <tr className="border-t-2 border-slate-800 bg-gray-800 font-bold text-white">
                      <td colSpan={3} className="px-4 py-3 text-right uppercase">
                        Total general
                      </td>
                      <BookAmountCells
                        columns={BOOK_COLUMNS_BEFORE_TAX}
                        valueFor={(key) => book.totals[key]}
                        className="px-4 py-3 text-right"
                      />
                      {showTaxDetail ? (
                        <>
                          <TaxCells rows={rows} taxCodes={taxCodes} className="px-4 py-3 text-right" />
                          {hasResidual && (
                            <td className="px-4 py-3 text-right">{money(residualTaxesFor(rows))}</td>
                          )}
                        </>
                      ) : (
                        <td className="px-4 py-3 text-right">{money(book.totals.plusOthTax)}</td>
                      )}
                      <BookAmountCells
                        columns={BOOK_COLUMNS_AFTER_TAX}
                        valueFor={(key) => book.totals[key]}
                        className="px-4 py-3 text-right"
                      />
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
