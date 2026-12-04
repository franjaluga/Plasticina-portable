import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AccountPicker,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  Field,
  FormActions,
  PageHeader,
  inputClass,
} from '../../components';
import type { DataTableColumn } from '../../components';
import { date, money } from '../../lib/format';
import { documentRows, filterDocuments, pendingDocuments } from '../../lib/selectors';
import type { DocumentRow } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

interface Filters {
  rut: string;
  documentTypeId: string;
  date: string;
  folio: string;
}

export function DocumentPendingPage() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const [filters, setFilters] = useState<Filters>({ rut: '', documentTypeId: '', date: '', folio: '' });
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [netAccounts, setNetAccounts] = useState<Record<number, string>>({});
  const [description, setDescription] = useState('');
  const [postMode, setPostMode] = useState<'individual' | 'lote'>('individual');
  const [batchAccount, setBatchAccount] = useState('');
  const activeOwnerId = snapshot?.settings.activeOwnerId ?? null;
  const activeOwner = snapshot?.owners.find((owner) => owner.id === activeOwnerId) ?? null;
  const rows = useMemo(
    () => (snapshot
      ? filterDocuments(
        pendingDocuments(snapshot).filter(
          (row) => activeOwnerId === null || row.ownerId === activeOwnerId,
        ),
        filters,
      )
      : []),
    [snapshot, filters, activeOwnerId],
  );
  const hiddenDocuments = useMemo(() => {
    if (!snapshot || !activeOwner) return [];
    const since = activeOwner.startYear * 12 + activeOwner.startMonth;
    return documentRows(snapshot).filter(
      (row) => row.ownerId === activeOwner.id
        && !row.posted
        && row.yearRegister * 12 + row.monthRegister < since,
    );
  }, [snapshot, activeOwner]);

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const selectedRows = rows.filter((row) => selectedIds.includes(row.id));
  const allSelected = rows.length > 0 && rows.every((row) => selectedIds.includes(row.id));

  const updateFilter = (key: keyof Filters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const toggleAll = () => {
    setSelectedIds(allSelected ? [] : rows.map((row) => row.id));
  };

  const toggleRow = (id: number) => {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (selectedRows.length === 0) {
      flash('warning', 'Seleccione al menos un documento para contabilizar.');
      return;
    }
    const ids = selectedRows.map((row) => row.id);
    const accounts: Record<number, string> = {};
    if (postMode === 'lote') {
      const sharedAccount = String(batchAccount).trim();
      if (sharedAccount === '') {
        flash('error', 'Debe indicar la cuenta contable del lote.');
        return;
      }
      ids.forEach((id) => {
        accounts[id] = sharedAccount;
      });
    } else {
      ids.forEach((id) => {
        accounts[id] = String(netAccounts[id] ?? '').trim();
      });
      if (ids.some((id) => accounts[id] === '')) {
        flash('error', 'Debe indicar la cuenta contable del Neto en cada documento seleccionado.');
        return;
      }
    }
    void run('batchPostDocuments', { ids, netAccounts: accounts, description })
      .then(({ result }) => {
        sessionStorage.setItem('plasticina.batchProcessed', String(result.processed.length));
        if (result.errors.length > 0) {
          flash('warning', `${result.processed.length} documentos contabilizados y ${result.errors.length} con errores.`);
        } else {
          flash('success', `${result.processed.length} documentos contabilizados correctamente.`);
        }
        navigate(`/vc-documents/contabilizados?processed=${result.processed.length}`);
      })
      .catch(() => {});
  };

  const columns: DataTableColumn<DocumentRow>[] = [
    {
      key: 'select',
      label: '',
      render: (row) => (
        <input
          type="checkbox"
          name={`selected[${row.id}]`}
          aria-label={`Seleccionar documento ${row.folio}`}
          checked={selectedIds.includes(row.id)}
          onChange={() => toggleRow(row.id)}
        />
      ),
    },
    { key: 'id', label: 'ID' },
    { key: 'entityRut', label: 'RUT' },
    { key: 'entityName', label: 'Razón social' },
    { key: 'documentTypeName', label: 'Tipo' },
    { key: 'folio', label: 'Folio' },
    { key: 'date', label: 'Fecha', render: (row) => date(row.date) },
    { key: 'total', label: 'Total', className: 'text-right', render: (row) => money(row.total) },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Documentos pendientes"
        subtitle="Contabilización en lote de documentos registrados"
        actions={
          <Link
            to="/vc-documents/create"
            className="px-3 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700"
          >
            Nuevo documento
          </Link>
        }
      />

      {hiddenDocuments.length > 0 && activeOwner && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-4">
          <p className="text-xs font-bold text-amber-800">
            {hiddenDocuments.length} documento{hiddenDocuments.length === 1 ? '' : 's'} anterior
            {hiddenDocuments.length === 1 ? '' : 'es'} al inicio de actividades no se muestra
            {hiddenDocuments.length === 1 ? '' : 'n'} en esta lista.
          </p>
          <p className="mt-1 text-xs text-amber-700">
            Inicio de actividades: {String(activeOwner.startMonth).padStart(2, '0')}/{activeOwner.startYear}.
            Revísalos o elimínalos desde el libro de documentos.
          </p>
          <Link
            to={`/accounting/documents/query?month=${hiddenDocuments[0].monthRegister}&year=${hiddenDocuments[0].yearRegister}`}
            className="mt-2 inline-block text-xs font-semibold text-amber-800 underline hover:text-amber-900"
          >
            Ver documentos del periodo
          </Link>
        </div>
      )}

      <Card className="mb-4">
        <CardHeader title="Filtros" />
        <CardBody>
          <form
            onSubmit={(event) => event.preventDefault()}
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <Field label="RUT" htmlFor="filterRut">
              <input
                id="filterRut"
                name="rut"
                type="text"
                value={filters.rut}
                onChange={(event) => updateFilter('rut', event.currentTarget.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Tipo de documento" htmlFor="filterDocumentTypeId">
              <input
                id="filterDocumentTypeId"
                name="documentTypeId"
                type="number"
                value={filters.documentTypeId}
                onChange={(event) => updateFilter('documentTypeId', event.currentTarget.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Fecha" htmlFor="filterDate">
              <input
                id="filterDate"
                name="date"
                type="date"
                value={filters.date}
                onChange={(event) => updateFilter('date', event.currentTarget.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Folio" htmlFor="filterFolio">
              <input
                id="filterFolio"
                name="folio"
                type="number"
                value={filters.folio}
                onChange={(event) => updateFilter('folio', event.currentTarget.value)}
                className={inputClass}
              />
            </Field>
          </form>
        </CardBody>
      </Card>

      <form onSubmit={handleSubmit}>
        <Card className="mb-4">
          <CardHeader
            title="Documentos por contabilizar"
            actions={
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  name="selectAll"
                  aria-label="Seleccionar todos los documentos"
                  checked={allSelected}
                  disabled={rows.length === 0}
                  onChange={toggleAll}
                />
                Seleccionar todo
              </label>
            }
          />
          <CardBody>
            <div className="mb-4 flex flex-wrap items-center gap-4 border-b border-slate-200 pb-3 text-xs text-slate-700">
              <span className="font-semibold">Modo de contabilización</span>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="postMode"
                  value="individual"
                  checked={postMode === 'individual'}
                  onChange={() => setPostMode('individual')}
                />
                Individual
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="postMode"
                  value="lote"
                  checked={postMode === 'lote'}
                  onChange={() => setPostMode('lote')}
                />
                Por lote
              </label>
            </div>
            <DataTable
              columns={columns}
              rows={rows}
              keyOf={(row) => row.id}
              emptyMessage="No hay documentos pendientes para el periodo activo."
            />
          </CardBody>
        </Card>

        {selectedRows.length > 0 && postMode === 'individual' && (
          <Card className="mb-4">
            <CardHeader title="Cuentas contables del Neto" />
            <CardBody>
              <div className="space-y-3">
                {selectedRows.map((row) => (
                  <div key={row.id} className="grid items-center gap-2 sm:grid-cols-[1fr,minmax(0,2fr)]">
                    <p className="text-xs text-slate-700">
                      <span className="font-semibold">{row.entityName || 'Sin razón social'}</span>
                      <span className="block text-slate-500">
                        {row.documentTypeName} · Folio {row.folio} · {money(row.total)}
                      </span>
                    </p>
                    <AccountPicker
                      name={`custom_net_account[${row.id}][code]`}
                      value={netAccounts[row.id] ?? ''}
                      accounts={snapshot.accounts}
                      ownerId={row.ownerId}
                      placeholder="Código o nombre de cuenta"
                      onError={(mensaje) => flash('error', mensaje)}
                      onValueChange={(value) =>
                        setNetAccounts((current) => ({ ...current, [row.id]: value }))
                      }
                    />
                  </div>
                ))}
              </div>
              <Field label="Glosa" htmlFor="description" className="mt-4">
                <input
                  id="description"
                  name="description"
                  type="text"
                  value={description}
                  onChange={(event) => setDescription(event.currentTarget.value)}
                  placeholder="Glosa para los asientos contables"
                  className={inputClass}
                />
              </Field>
            </CardBody>
          </Card>
        )}

        {selectedRows.length > 0 && postMode === 'lote' && (
          <Card className="mb-4">
            <CardHeader title="Contabilización por lote" />
            <CardBody>
              <p className="mb-4 text-xs text-slate-500">
                La cuenta y la glosa se aplicarán a los {selectedRows.length} documento(s) seleccionado(s).
              </p>
              <Field label="Cuenta contable del Neto">
                <AccountPicker
                  name="batch_net_account[code]"
                  value={batchAccount}
                  accounts={snapshot.accounts}
                  ownerId={activeOwnerId}
                  placeholder="Código o nombre de cuenta"
                  onError={(mensaje) => flash('error', mensaje)}
                  onValueChange={setBatchAccount}
                />
              </Field>
              <Field label="Glosa" htmlFor="batchDescription">
                <input
                  id="batchDescription"
                  name="batch_description"
                  type="text"
                  value={description}
                  onChange={(event) => setDescription(event.currentTarget.value)}
                  placeholder="Glosa para los asientos contables"
                  className={inputClass}
                />
              </Field>
            </CardBody>
          </Card>
        )}

        <FormActions
          saving={busy}
          disabled={selectedRows.length === 0}
          saveLabel="Contabilizar seleccionados"
          cancelLabel="Volver"
          onCancel={() => navigate('/vc-documents/create')}
        />
      </form>
    </div>
  );
}
