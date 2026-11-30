import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Card,
  CardBody,
  CardHeader,
  DataTable,
  Field,
  PageHeader,
  Select,
} from '../../components';
import type { DataTableColumn } from '../../components';
import { currentYear, date, money, monthOptions, yearOptions } from '../../lib/format';
import { documentRows } from '../../lib/selectors';
import type { DocumentRow } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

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

  const allRows = documentRows(snapshot);
  const rows = allRows.filter((row) => {
    if (typeVc && row.typeVc !== typeVc) return false;
    if (month && String(row.monthRegister) !== month) return false;
    if (year && String(row.yearRegister) !== year) return false;
    return true;
  });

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

  const columns: DataTableColumn<DocumentRow>[] = [
    { key: 'id', label: 'ID' },
    { key: 'typeVc', label: 'Tipo', render: (row) => (row.typeVc === 'V' ? 'Venta' : 'Compra') },
    { key: 'monthRegister', label: 'Mes' },
    { key: 'yearRegister', label: 'Año' },
    { key: 'entityRut', label: 'RUT' },
    { key: 'entityName', label: 'Razón social' },
    { key: 'documentTypeName', label: 'Tipo de documento' },
    { key: 'folio', label: 'Folio' },
    { key: 'date', label: 'Fecha', render: (row) => date(row.date) },
    { key: 'total', label: 'Total', className: 'text-right', render: (row) => money(row.total) },
    { key: 'posted', label: 'Estado', render: (row) => (row.posted ? 'Contabilizado' : 'Pendiente') },
    {
      key: 'detail',
      label: 'Detalle',
      render: (row) => (
        <Link
          to={`/accounting/documents/${row.id}`}
          className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
        >
          Ver
        </Link>
      ),
    },
  ];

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
        <CardHeader title={`Documentos encontrados: ${rows.length}`} />
        <CardBody>
          <DataTable
            columns={columns}
            rows={rows}
            keyOf={(row) => row.id}
            emptyMessage="No se encontraron documentos con los filtros seleccionados."
          />
        </CardBody>
      </Card>
    </div>
  );
}
