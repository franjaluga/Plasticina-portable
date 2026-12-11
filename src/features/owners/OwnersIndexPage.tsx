import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Card,
  CardBody,
  CardHeader,
  ConfirmButton,
  DataTable,
  Field,
  FormActions,
  Modal,
  NumberField,
  PageHeader,
  Select,
  inputClass,
} from '../../components';
import type { DataTableColumn, SelectOption } from '../../components';
import { currentYear, monthOptions } from '../../lib/format';
import { activeOwner } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import type { Owner } from '../../types/api';

export function OwnersIndexPage() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const [rut, setRut] = useState('');
  const [name, setName] = useState('');
  const [accountPlanType, setAccountPlanType] = useState('pdc-base');
  const [startMonth, setStartMonth] = useState<number>(new Date().getMonth() + 1);
  const [startYear, setStartYear] = useState<number>(currentYear());
  const [editingOwner, setEditingOwner] = useState<Owner | null>(null);
  const [editRut, setEditRut] = useState('');
  const [editName, setEditName] = useState('');

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const owner = activeOwner(snapshot);
  const maxStartYear = currentYear() + 1;
  const templateOptions: SelectOption[] = snapshot.templates
    .filter((template) => template.slug !== 'standard_pyme')
    .map((template) => ({ value: template.slug, label: template.name }));
  const planOptions: SelectOption[] = templateOptions.some((option) => option.value === 'pdc-base')
    ? templateOptions
    : [{ value: 'pdc-base', label: 'PDC Base' }, ...templateOptions];

  function planLabel(value: string): string {
    const templateLabel = snapshot?.templates.find((template) => template.slug === value)?.name;
    if (templateLabel) return templateLabel;
    if (value === 'standard_pyme') return 'Plan Estándar PyME';
    if (value === 'pdc-otro-ejemplo') return 'PDC Otro Ejemplo';
    if (value === 'pdc-base') return 'PDC Base';
    return value;
  }

  function startLabel(row: Owner): string {
    return `${String(row.startMonth).padStart(2, '0')}/${row.startYear}`;
  }

  function openEdit(row: Owner) {
    setEditingOwner(row);
    setEditRut(row.rut);
    setEditName(row.name);
  }

  function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run('createOwner', { rut, name, accountPlanType, startMonth, startYear })
      .then(() => {
        flash('success', 'Empresa creada correctamente.');
        setRut('');
        setName('');
      })
      .catch(() => {});
  }

  function handleUpdate() {
    if (!editingOwner) return;
    void run('updateOwner', { id: editingOwner.id, rut: editRut, name: editName })
      .then(() => {
        flash('success', 'Empresa actualizada correctamente.');
        setEditingOwner(null);
      })
      .catch(() => {});
  }

  function handleDelete(row: Owner) {
    void run('deleteOwner', { id: row.id })
      .then(() => {
        flash('success', 'Empresa eliminada correctamente.');
        navigate('/owners');
      })
      .catch(() => {});
  }

  function handleActivate(row: Owner) {
    void run('activateOwner', { id: row.id })
      .then(() => flash('success', 'Empresa activada correctamente.'))
      .catch(() => {});
  }

  const columns: DataTableColumn<Owner>[] = [
    {
      key: 'id',
      label: 'ID',
      render: (row) => <span className="font-bold text-slate-700">{row.id}</span>,
    },
    { key: 'rut', label: 'RUT' },
    {
      key: 'name',
      label: 'Nombre',
      render: (row) => <span className="font-semibold text-slate-800">{row.name}</span>,
    },
    {
      key: 'plan',
      label: 'Plan',
      render: (row) => (
        <span className="px-2.5 py-1 bg-indigo-50 text-indigo-700 rounded-md text-[11px] font-semibold border border-indigo-200">
          {planLabel(row.accountPlanType)}
        </span>
      ),
    },
    { key: 'start', label: 'Inicio', render: (row) => startLabel(row) },
    {
      key: 'status',
      label: 'Estado',
      render: (row) => (
        <span
          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border ${
            row.isActive
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-slate-100 text-slate-600 border-slate-200'
          }`}
        >
          {row.isActive ? 'Activo' : 'Inactivo'}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Acciones',
      className: 'text-right',
      render: (row) => (
        <div className="flex justify-end gap-1 whitespace-nowrap">
          <Link
            to={`/owners/${row.id}`}
            className="px-2.5 py-1 bg-indigo-600 text-white rounded-md text-xs font-semibold hover:bg-indigo-700"
          >
            Ver
          </Link>
          {!row.isActive && (
            <button
              type="button"
              disabled={busy}
              onClick={() => handleActivate(row)}
              className="px-2.5 py-1 bg-emerald-600 text-white rounded-md text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
            >
              Activar
            </button>
          )}
          <button
            type="button"
            onClick={() => openEdit(row)}
            className="px-2.5 py-1 bg-amber-500 text-white rounded-md text-xs font-semibold hover:bg-amber-600"
          >
            Editar
          </button>
          <ConfirmButton
            message="¿Está seguro de eliminar esta empresa?"
            onConfirm={() => handleDelete(row)}
            disabled={busy}
            className="px-2.5 py-1"
          >
            Eliminar
          </ConfirmButton>
        </div>
      ),
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <PageHeader
        title="Gestión de Empresas"
        subtitle="Administra las empresas y sus planes de cuentas."
        actions={
          <Link
            to="/"
            className="inline-flex items-center text-xs font-semibold bg-white border border-slate-300 text-slate-700 px-3.5 py-2 rounded-lg shadow-sm hover:bg-slate-50"
          >
            ← Volver
          </Link>
        }
      />

      <div className="mb-6 bg-indigo-50 border border-indigo-200 text-indigo-900 p-4 rounded-xl text-xs font-medium shadow-sm flex items-center justify-between">
        <div>
          <span className="font-bold uppercase tracking-wider text-indigo-700">Empresa Activa Actual:</span>
          <span className="font-semibold text-indigo-900 ml-1">
            {owner ? `${owner.name} (${owner.rut})` : 'Ninguno activo'}
          </span>
        </div>
      </div>

      <Card className="mb-6">
        <CardHeader title="Agregar Nueva Empresa y Plan de Cuentas Inicial" />
        <CardBody>
          <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <Field label="RUT" htmlFor="owner-rut" required className="md:col-span-2">
              <input
                id="owner-rut"
                name="rut"
                type="text"
                value={rut}
                maxLength={10}
                placeholder="Ej: 12345678-9"
                className={inputClass}
                onChange={(event) => setRut(event.currentTarget.value)}
                required
              />
            </Field>
            <Field label="Nombre / Empresa" htmlFor="owner-name" required className="md:col-span-3">
              <input
                id="owner-name"
                name="name"
                type="text"
                value={name}
                maxLength={100}
                className={inputClass}
                onChange={(event) => setName(event.currentTarget.value)}
                required
              />
            </Field>
            <Field label="Plan de Cuentas Inicial" required className="md:col-span-2">
              <Select
                name="account_plan_type"
                options={planOptions}
                value={accountPlanType}
                onValueChange={setAccountPlanType}
              />
            </Field>
            <Field label="Mes de Inicio" htmlFor="owner-start-month" required className="md:col-span-2">
              <Select
                name="start_month"
                options={monthOptions().map((option) => ({
                  value: option.value,
                  label: `${String(option.value).padStart(2, '0')} - ${option.label}`,
                }))}
                value={startMonth}
                onValueChange={(value) => setStartMonth(Number(value))}
              />
            </Field>
            <Field label="Año de Inicio" htmlFor="owner-start-year" required className="md:col-span-2">
              <NumberField
                id="owner-start-year"
                name="start_year"
                value={startYear}
                min={2000}
                max={maxStartYear}
                step={1}
                onValueChange={setStartYear}
                required
              />
            </Field>
            <div className="md:col-span-1">
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2 bg-indigo-600 text-white rounded-lg text-xs font-semibold shadow-sm hover:bg-indigo-700 disabled:opacity-50"
              >
                Guardar
              </button>
            </div>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Listado de Empresas" />
        <CardBody className="p-0">
          <DataTable
            columns={columns}
            rows={snapshot.owners}
            keyOf={(row) => row.id}
            emptyMessage="No hay empresas registradas."
          />
        </CardBody>
      </Card>

      <Modal
        open={editingOwner !== null}
        onClose={() => setEditingOwner(null)}
        title="Editar Empresa"
        footer={
          <FormActions
            onCancel={() => setEditingOwner(null)}
            onSave={handleUpdate}
            saveLabel="Actualizar"
            saving={busy}
          />
        }
      >
        <form onSubmit={(event) => { event.preventDefault(); handleUpdate(); }}>
          <Field label="RUT" htmlFor="edit-owner-rut" required>
            <input
              id="edit-owner-rut"
              name="rut"
              type="text"
              value={editRut}
              maxLength={10}
              className={inputClass}
              onChange={(event) => setEditRut(event.currentTarget.value)}
              required
            />
          </Field>
          <Field label="Nombre" htmlFor="edit-owner-name" required>
            <input
              id="edit-owner-name"
              name="name"
              type="text"
              value={editName}
              maxLength={100}
              className={inputClass}
              onChange={(event) => setEditName(event.currentTarget.value)}
              required
            />
          </Field>
          <Field label="Plan de Cuentas (Inalterable)">
            <input
              type="text"
              value={planLabel(editingOwner?.accountPlanType ?? '')}
              className={`${inputClass} bg-slate-100 text-slate-500`}
              disabled
              readOnly
            />
          </Field>
          <Field label="Inicio de Actividades (Inalterable)">
            <input
              type="text"
              value={editingOwner ? startLabel(editingOwner) : ''}
              className={`${inputClass} bg-slate-100 text-slate-500`}
              disabled
              readOnly
            />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
