import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ConfirmButton, DataTable, Field, PageHeader, Select, inputClass } from '../../components';
import type { DataTableColumn, SelectOption } from '../../components';
import { date } from '../../lib/format';
import { exportPdfReport, fechaDiaMesAnio, prepararFilasLibroDiarioPdf } from '../../lib/pdfReport';
import { activeOwner, systemJournals } from '../../lib/selectors';
import type { JournalRow } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

interface Filters {
  entry_from: string;
  entry_to: string;
  date_from: string;
  date_to: string;
  folio_from: string;
  folio_to: string;
  rut: string;
  document_type_id: string;
  folio_ref: string;
}

const emptyFilters: Filters = {
  entry_from: '',
  entry_to: '',
  date_from: '',
  date_to: '',
  folio_from: '',
  folio_to: '',
  rut: '',
  document_type_id: '',
  folio_ref: '',
};

function filtersFromQuery(query: string): Filters {
  const params = new URLSearchParams(query);
  return {
    entry_from: params.get('entry_from') ?? '',
    entry_to: params.get('entry_to') ?? '',
    date_from: params.get('date_from') ?? '',
    date_to: params.get('date_to') ?? '',
    folio_from: params.get('folio_from') ?? '',
    folio_to: params.get('folio_to') ?? '',
    rut: params.get('rut') ?? '',
    document_type_id: params.get('document_type_id') ?? '',
    folio_ref: params.get('folio_ref') ?? '',
  };
}

export function SystemJournalsPage() {
  const { snapshot, run, busy, flash } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryString = searchParams.toString();
  const [filters, setFilters] = useState<Filters>(() => filtersFromQuery(queryString));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  useEffect(() => {
    setFilters(filtersFromQuery(queryString));
    setPage(1);
  }, [queryString]);

  if (!snapshot) return <p className="p-8 text-sm text-slate-500">Cargando…</p>;

  const documentTypeOptions: SelectOption[] = [
    { value: '', label: '-- Todos --' },
    ...snapshot.documentTypes.map((type) => ({ value: String(type.doctype), label: type.name })),
  ];
  const applied = filtersFromQuery(queryString);
  const numeric = (key: keyof Filters): number | null => {
    const raw = applied[key];
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) && value !== 0 ? value : null;
  };
  const entryFrom = numeric('entry_from');
  const entryTo = numeric('entry_to');
  const folioFrom = numeric('folio_from');
  const folioTo = numeric('folio_to');

  const owner = activeOwner(snapshot);
  const workingYear = Number(snapshot.settings.workingYear);
  const hasDateFilter = Boolean(applied.date_from || applied.date_to);
  const rows = systemJournals(snapshot).filter((row) => {
    if (!owner || row.ownerId !== owner.id) return false;
    if (!hasDateFilter && row.year !== workingYear) return false;
    if (entryFrom !== null && row.entryNumber < entryFrom) return false;
    if (entryTo !== null && row.entryNumber > entryTo) return false;
    if (applied.date_from && row.effectiveDate < applied.date_from) return false;
    if (applied.date_to && row.effectiveDate > applied.date_to) return false;
    const folio = row.refDocPayed !== null ? null : row.folio;
    if (folioFrom !== null && (folio === null || folio < folioFrom)) return false;
    if (folioTo !== null && (folio === null || folio > folioTo)) return false;
    if (applied.rut && !row.entityRut.toLowerCase().includes(applied.rut.toLowerCase())) return false;
    if (applied.document_type_id) {
      const document = snapshot.documents.find((item) => item.id === row.vcDocumentId);
      if (String(document?.documentTypeId ?? '') !== applied.document_type_id) return false;
    }
    if (applied.folio_ref) {
      const paid = snapshot.documents.find((item) => item.id === row.refDocPayed);
      const folioRef = row.refDocPayed !== null ? String(paid?.folio ?? '') : String(row.folioRef ?? '');
      if (!folioRef.toLowerCase().includes(applied.folio_ref.toLowerCase())) return false;
    }
    return true;
  });

  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * pageSize;
  const pageRows = rows.slice(pageStart, pageStart + pageSize);
  const firstVisible = total === 0 ? 0 : pageStart + 1;
  const lastVisible = Math.min(pageStart + pageSize, total);
  const navButtonClass = (disabled: boolean) =>
    `rounded-lg border px-2.5 py-1.5 font-semibold shadow-sm ${
      disabled
        ? 'cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400'
        : 'border-gray-300 bg-white text-slate-700 hover:bg-slate-50'
    }`;

  const columns: DataTableColumn<JournalRow>[] = [
    {
      key: 'entryNumber',
      label: 'N° Asiento',
      className: 'text-center',
      render: (row) => (
        <Link to={`/accounting/journals/${row.id}/detail`} className="font-bold text-indigo-600 hover:underline">
          {row.entryNumber} →
        </Link>
      ),
    },
    { key: 'effectiveDate', label: 'Fecha Centralización', render: (row) => date(row.effectiveDate) },
    {
      key: 'folio',
      label: 'Folio',
      render: (row) => (row.refDocPayed !== null ? '-' : (row.folio ?? 'N/A (Manual)')),
    },
    {
      key: 'description',
      label: 'Glosa / Descripción',
      render: (row) => (
        <span title={row.description ?? ''}>
          {row.description || 'Asiento automatizado'}
          {row.imported ? (
            <span className="ml-2 inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700">
              Importado
            </span>
          ) : null}
        </span>
      ),
    },
    { key: 'entityRut', label: 'RUT', render: (row) => row.entityRut || 'N/A' },
    { key: 'documentTypeName', label: 'Tipo Documento', render: (row) => row.documentTypeName || 'Asiento Manual' },
    {
      key: 'folioRef',
      label: 'Folio Ref.',
      render: (row) => {
        if (row.refDocPayed !== null) {
          const paid = snapshot.documents.find((item) => item.id === row.refDocPayed);
          return (
            <span className="inline-flex rounded-full bg-gray-100 px-2.5 py-0.5 text-[10px] font-semibold text-gray-800">
              Pago Doc. Folio: {paid?.folio ?? '-'}
            </span>
          );
        }
        return <span className="text-slate-500">{row.folioRef ?? '-'}</span>;
      },
    },
    {
      key: 'actions',
      label: 'Acciones',
      className: 'text-center',
      render: (row) => {
        const editHref = row.hasDocument
          ? `/accounting/journals/${row.id}/edit`
          : `/accounting/manual-journals/${row.id}/edit`;
        return (
          <div className="flex items-center justify-center gap-2">
            <Link
              to={editHref}
              className="rounded bg-blue-50 px-2 py-1 text-xs font-bold text-blue-600 hover:bg-blue-100"
            >
              Editar
            </Link>
            <ConfirmButton
              title={row.hasDocument ? 'Eliminar asiento y documento' : 'Eliminar asiento'}
              message="¿Está seguro de eliminar este asiento y su documento asociado?"
              onConfirm={() => {
                void run('deleteJournal', { id: row.id, withDocument: row.hasDocument }).catch(() => {});
              }}
            >
              ×
            </ConfirmButton>
          </div>
        );
      },
    },
  ];

  const updateFilter = (key: keyof Filters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const applyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value.trim() !== '') next.set(key, value.trim());
    });
    setSearchParams(next);
    flash('info', 'Filtros aplicados.');
  };

  const handleDownloadPdf = () => {
    const fechas = [applied.date_from, applied.date_to].filter((valor) => valor.trim() !== '');
    const filename = [...fechas, 'libro-diario'].join('-') + '.pdf';
    const rango = fechas.map((valor) => fechaDiaMesAnio(valor)).join(' - ');
    const title = rango ? `Libro diario ${rango}` : 'Libro diario';
    void exportPdfReport(run, flash, {
      kind: 'system-journals-pdf',
      params: Object.fromEntries(searchParams.entries()),
      filename,
      title,
      successMessage: 'PDF de asientos del sistema generado correctamente.',
      amountColumns: [4, 5],
      columnAlign: ['center', 'center', 'center', 'left', 'right', 'right'],
      groupBySeparator: true,
      blockSpacingRows: 1,
      delimitedRowLabel: 'Subtotal',
      spanGroupRows: true,
      groupRowFont: 'F3',
      orientation: 'portrait',
      showGeneratedDate: false,
      transformRows: prepararFilasLibroDiarioPdf,
    }).catch(() => {});
  };

  const refresh = () => {
    flash('info', 'Actualizando datos…');
    void run('getSnapshot').catch(() => {});
  };

  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <PageHeader
        title="Asientos Contables del Sistema"
        subtitle={`Periodo tributario año: ${snapshot.settings.workingYear}`}
        actions={
          <>
            <Link
              to={`/accounting/system-journals/export-csv${queryString ? `?${queryString}` : ''}`}
              className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
            >
              Exportar CSV
            </Link>
            <button
              type="button"
              disabled={busy}
              onClick={handleDownloadPdf}
              className="rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3 py-2 text-xs font-semibold text-white shadow-sm disabled:opacity-60"
            >
              Exportar PDF
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={refresh}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
            >
              {busy ? 'Actualizando…' : 'Actualizar'}
            </button>
          </>
        }
      />

      <div className="mb-6 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <h3 className="mb-4 text-sm font-bold uppercase tracking-wider text-gray-700">Filtros de Búsqueda</h3>
        <form onSubmit={applyFilters}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="N° Asiento (Desde - Hasta)">
              <div className="flex gap-2">
                <input
                  type="number"
                  name="entry_from"
                  value={filters.entry_from}
                  placeholder="Desde"
                  onChange={(event) => updateFilter('entry_from', event.currentTarget.value)}
                  className={inputClass}
                />
                <input
                  type="number"
                  name="entry_to"
                  value={filters.entry_to}
                  placeholder="Hasta"
                  onChange={(event) => updateFilter('entry_to', event.currentTarget.value)}
                  className={inputClass}
                />
              </div>
            </Field>
            <Field label="Fecha Centralización (Desde - Hasta)">
              <div className="flex gap-2">
                <input
                  type="date"
                  name="date_from"
                  value={filters.date_from}
                  onChange={(event) => updateFilter('date_from', event.currentTarget.value)}
                  className={inputClass}
                />
                <input
                  type="date"
                  name="date_to"
                  value={filters.date_to}
                  onChange={(event) => updateFilter('date_to', event.currentTarget.value)}
                  className={inputClass}
                />
              </div>
            </Field>
            <Field label="Folio Doc. (Desde - Hasta)">
              <div className="flex gap-2">
                <input
                  type="number"
                  name="folio_from"
                  value={filters.folio_from}
                  placeholder="Desde"
                  onChange={(event) => updateFilter('folio_from', event.currentTarget.value)}
                  className={inputClass}
                />
                <input
                  type="number"
                  name="folio_to"
                  value={filters.folio_to}
                  placeholder="Hasta"
                  onChange={(event) => updateFilter('folio_to', event.currentTarget.value)}
                  className={inputClass}
                />
              </div>
            </Field>
            <Field label="RUT Entidad">
              <input
                type="text"
                name="rut"
                value={filters.rut}
                placeholder="Ej: 12.345.678-9"
                onChange={(event) => updateFilter('rut', event.currentTarget.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Tipo Documento">
              <Select
                name="document_type_id"
                options={documentTypeOptions}
                value={filters.document_type_id}
                required={false}
                placeholder="-- Todos --"
                onValueChange={(value) => updateFilter('document_type_id', value)}
              />
            </Field>
            <Field label="Folio de Referencia">
              <input
                type="text"
                name="folio_ref"
                value={filters.folio_ref}
                placeholder="Ref..."
                onChange={(event) => updateFilter('folio_ref', event.currentTarget.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            <Link
              to="/accounting/system-journals"
              onClick={() => setFilters(emptyFilters)}
              className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Limpiar
            </Link>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-blue-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700"
            >
              {busy ? 'Filtrando…' : 'Filtrar'}
            </button>
          </div>
        </form>
      </div>

      <DataTable
        columns={columns}
        rows={pageRows}
        keyOf={(row) => row.id}
        emptyMessage="No se encontraron asientos contables con los filtros seleccionados."
      />

      {total > 0 && (
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3 text-slate-600">
            <span aria-live="polite">
              Mostrando <strong>{firstVisible}</strong>–<strong>{lastVisible}</strong> de <strong>{total}</strong>{' '}
              {total === 1 ? 'asiento' : 'asientos'}
            </span>
            <label className="flex items-center gap-2 text-slate-500">
              <span>Filas</span>
              <select
                aria-label="Filas por página"
                className={`${inputClass} w-20`}
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.currentTarget.value));
                  setPage(1);
                }}
              >
                {[25, 50, 100].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage(1)}
              className={navButtonClass(safePage <= 1)}
            >
              Primera
            </button>
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage(Math.max(1, safePage - 1))}
              className={navButtonClass(safePage <= 1)}
            >
              Anterior
            </button>
            <span className="px-2 font-semibold text-slate-600">
              Página {safePage} de {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage(Math.min(totalPages, safePage + 1))}
              className={navButtonClass(safePage >= totalPages)}
            >
              Siguiente
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage(totalPages)}
              className={navButtonClass(safePage >= totalPages)}
            >
              Última
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
