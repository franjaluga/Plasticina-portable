import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Card,
  CardBody,
  CardHeader,
  ConfirmButton,
  DataTable,
  Field,
  PageHeader,
  inputClass,
} from '../../components';
import type { DataTableColumn } from '../../components';
import { useApp } from '../../state/AppContext';
import type { Template } from '../../types/api';

export function TemplatesIndexPage() {
  const { snapshot, run, busy, flash } = useApp();
  const [slug, setSlug] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  function itemCount(template: Template): number {
    return snapshot?.templateItems.filter((item) => item.templateId === template.id).length ?? 0;
  }

  function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run('createTemplate', { slug, name, description })
      .then(() => {
        flash('success', 'Plan maestro creado correctamente.');
        setSlug('');
        setName('');
        setDescription('');
      })
      .catch(() => {});
  }

  const columns: DataTableColumn<Template>[] = [
    {
      key: 'name',
      label: 'Nombre del Plan',
      render: (row) => (
        <div>
          <span className="font-bold text-slate-800">{row.name}</span>
          {row.description && <span className="block font-normal text-slate-400">{row.description}</span>}
        </div>
      ),
    },
    {
      key: 'slug',
      label: 'Slug Identificador',
      render: (row) => <span className="font-mono text-indigo-600">{row.slug}</span>,
    },
    {
      key: 'items',
      label: 'Total Cuentas',
      className: 'text-center',
      render: (row) => <span className="font-semibold">{itemCount(row)} cuentas</span>,
    },
    {
      key: 'actions',
      label: 'Acciones',
      className: 'text-center',
      render: (row) => (
        <div className="flex justify-center gap-2 whitespace-nowrap">
          <Link
            to={`/masters/account-templates/${row.id}/edit`}
            className="px-2.5 py-1 bg-amber-500 text-white rounded-md text-xs font-semibold hover:bg-amber-600"
          >
            Editar Cuentas
          </Link>
          <ConfirmButton
            message="¿Borrar este plan maestro?"
            onConfirm={() => {
              void run('deleteTemplate', { id: row.id })
                .then(() => flash('success', 'Plan maestro eliminado correctamente.'))
                .catch(() => {});
            }}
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
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <PageHeader
        title="Planes de Cuentas Maestros"
        subtitle="Crea nuevos planes personalizados clonando la base estándar del sistema."
        actions={
          <Link
            to="/"
            className="inline-flex items-center text-xs font-semibold bg-white border border-slate-300 text-slate-700 px-3.5 py-2 rounded-lg shadow-sm hover:bg-slate-50"
          >
            ← Volver
          </Link>
        }
      />

      <Card className="mb-6">
        <CardHeader title="Crear Nuevo Plan Clonando Base" />
        <CardBody>
          <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
            <Field label="Slug" htmlFor="template-slug" required>
              <input
                id="template-slug"
                name="slug"
                type="text"
                value={slug}
                placeholder="Ej: plan_constructoras"
                className={inputClass}
                onChange={(event) => setSlug(event.currentTarget.value)}
                required
              />
            </Field>
            <Field label="Nombre del Plan" htmlFor="template-name" required>
              <input
                id="template-name"
                name="name"
                type="text"
                value={name}
                placeholder="Ej: Plan Constructoras 2026"
                className={inputClass}
                onChange={(event) => setName(event.currentTarget.value)}
                required
              />
            </Field>
            <Field label="Descripción / Rubro" htmlFor="template-description">
              <input
                id="template-description"
                name="description"
                type="text"
                value={description}
                placeholder="Opcional"
                className={inputClass}
                onChange={(event) => setDescription(event.currentTarget.value)}
              />
            </Field>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2 bg-indigo-600 text-white rounded-lg text-xs font-semibold shadow-sm hover:bg-indigo-700 disabled:opacity-50"
            >
              Generar y Clonar Plan Base
            </button>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Planes Registrados" />
        <CardBody className="p-0">
          <DataTable
            columns={columns}
            rows={snapshot.templates}
            keyOf={(row) => row.id}
            emptyMessage="No hay planes personalizados creados."
          />
        </CardBody>
      </Card>
    </div>
  );
}
