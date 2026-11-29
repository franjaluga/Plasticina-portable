import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Card,
  CardBody,
  CardHeader,
  DataTable,
  EmptyState,
  Field,
  FormActions,
  PageHeader,
  Select,
  inputClass,
} from '../../components';
import type { DataTableColumn, SelectOption } from '../../components';
import { templateItemsFor } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import type { Category } from '../../types/api';

interface EditableItem {
  key: string;
  id?: number;
  code: string;
  name: string;
  category: Category;
}

const categoryOptions: SelectOption[] = [
  { value: 'activo', label: 'Activo' },
  { value: 'pasivo', label: 'Pasivo' },
  { value: 'patrimonio', label: 'Patrimonio' },
  { value: 'perdida', label: 'Pérdida' },
  { value: 'ganancia', label: 'Ganancia' },
];

export function TemplatesEditPage() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const { accountTemplate } = useParams();
  const parsedId = Number(accountTemplate);
  const templateId = Number.isFinite(parsedId) ? parsedId : null;
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [rows, setRows] = useState<EditableItem[]>([]);
  const [nextNewId, setNextNewId] = useState(1);

  useEffect(() => {
    if (!snapshot || templateId === null) return;
    const template = snapshot.templates.find((item) => item.id === templateId);
    if (!template) return;
    setName(template.name);
    setDescription(template.description ?? '');
    setRows(
      templateItemsFor(snapshot, templateId).map((item) => ({
        key: String(item.id),
        id: item.id,
        code: item.code,
        name: item.name,
        category: item.category,
      })),
    );
  }, [snapshot, templateId]);

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const template = snapshot.templates.find((item) => item.id === templateId);

  if (!template) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <EmptyState
          title="Plan maestro no encontrado"
          description="El plan solicitado no existe o fue eliminado."
          action={
            <Link
              to="/masters/account-templates"
              className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700"
            >
              Volver a los planes
            </Link>
          }
        />
      </div>
    );
  }

  function addRow() {
    const key = `new-${nextNewId}`;
    setNextNewId(nextNewId + 1);
    setRows((current) => [...current, { key, code: '', name: '', category: 'activo' }]);
  }

  function removeRow(key: string) {
    setRows((current) => current.filter((row) => row.key !== key));
  }

  function updateRow(key: string, field: 'code' | 'name' | 'category', value: string) {
    setRows((current) =>
      current.map((row) => {
        if (row.key !== key) return row;
        if (field === 'category') return { ...row, category: value as Category };
        if (field === 'code') return { ...row, code: value };
        return { ...row, name: value };
      }),
    );
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run('updateTemplate', {
      id: template.id,
      name,
      description,
      items: rows.map((row) => ({
        ...(row.id === undefined ? {} : { id: row.id }),
        code: row.code,
        name: row.name,
        category: row.category,
      })),
    })
      .then(() => {
        flash('success', 'Plan maestro actualizado correctamente.');
        navigate('/masters/account-templates');
      })
      .catch(() => {});
  };

  const columns: DataTableColumn<EditableItem>[] = [
    {
      key: 'code',
      label: 'Código',
      className: 'w-36',
      render: (row) => (
        <input
          type="text"
          name={`items[${row.key}][code]`}
          value={row.code}
          placeholder={row.id === undefined ? 'Ej: 1010199' : undefined}
          className={inputClass}
          onChange={(event) => updateRow(row.key, 'code', event.currentTarget.value)}
          required
        />
      ),
    },
    {
      key: 'name',
      label: 'Nombre de la Cuenta',
      render: (row) => (
        <input
          type="text"
          name={`items[${row.key}][name]`}
          value={row.name}
          placeholder={row.id === undefined ? 'Nombre de cuenta' : undefined}
          className={inputClass}
          onChange={(event) => updateRow(row.key, 'name', event.currentTarget.value)}
          required
        />
      ),
    },
    {
      key: 'category',
      label: 'Categoría',
      className: 'w-40',
      render: (row) => (
        <Select
          name={`items[${row.key}][category]`}
          options={categoryOptions}
          value={row.category}
          onValueChange={(value) => updateRow(row.key, 'category', value)}
        />
      ),
    },
    {
      key: 'actions',
      label: 'Acción',
      className: 'w-12 text-center',
      render: (row) => (
        <button
          type="button"
          aria-label="Quitar cuenta"
          onClick={() => removeRow(row.key)}
          className="text-rose-600 font-bold text-base"
        >
          ×
        </button>
      ),
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <PageHeader
        title={`Editar Plan: ${template.name}`}
        subtitle={template.description ?? undefined}
        actions={
          <Link
            to="/masters/account-templates"
            className="inline-flex items-center text-xs font-semibold bg-white border border-slate-300 text-slate-700 px-3.5 py-2 rounded-lg shadow-sm hover:bg-slate-50"
          >
            ← Volver
          </Link>
        }
      />

      <form onSubmit={handleSubmit}>
        <Card>
          <CardHeader
            title="Datos del Plan"
            actions={
              <button
                type="button"
                onClick={addRow}
                className="px-3 py-1.5 bg-slate-800 text-white rounded-lg text-xs font-semibold hover:bg-slate-700"
              >
                + Añadir Cuenta
              </button>
            }
          />
          <CardBody>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6 pb-4 border-b border-slate-100">
              <Field label="Nombre del Plan" htmlFor="template-edit-name" required>
                <input
                  id="template-edit-name"
                  name="name"
                  type="text"
                  value={name}
                  className={inputClass}
                  onChange={(event) => setName(event.currentTarget.value)}
                  required
                />
              </Field>
              <Field label="Descripción" htmlFor="template-edit-description">
                <input
                  id="template-edit-description"
                  name="description"
                  type="text"
                  value={description}
                  className={inputClass}
                  onChange={(event) => setDescription(event.currentTarget.value)}
                />
              </Field>
            </div>

            <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
              Elementos / Cuentas del Plan
            </h2>
            <div className="max-h-[500px] overflow-y-auto">
              <DataTable
                columns={columns}
                rows={rows}
                keyOf={(row) => row.key}
                emptyMessage="Este plan todavía no tiene cuentas."
              />
            </div>
          </CardBody>
        </Card>
        <FormActions
          saveLabel="Guardar Cambios del Plan"
          saving={busy}
          className="justify-end"
        />
      </form>
    </div>
  );
}
