import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Card,
  CardBody,
  CardHeader,
  ConfirmButton,
  DataTable,
  EmptyState,
  Field,
  FormActions,
  Modal,
  PageHeader,
  Select,
  inputClass,
} from '../../components';
import type { DataTableColumn, SelectOption } from '../../components';
import { accountsFor, ownerById } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import type { Account, Category } from '../../types/api';

const categoryOptions: SelectOption[] = [
  { value: 'activo', label: 'Activo' },
  { value: 'pasivo', label: 'Pasivo' },
  { value: 'patrimonio', label: 'Patrimonio' },
  { value: 'perdida', label: 'Pérdida' },
  { value: 'ganancia', label: 'Ganancia' },
];

const badgeClasses: Record<Category, string> = {
  activo: 'bg-blue-50 text-blue-700 border-blue-200',
  pasivo: 'bg-amber-50 text-amber-700 border-amber-200',
  patrimonio: 'bg-purple-50 text-purple-700 border-purple-200',
  perdida: 'bg-rose-50 text-rose-700 border-rose-200',
  ganancia: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

export function OwnersAccountsPage() {
  const { snapshot, run, busy, flash } = useApp();
  const { owner: ownerParam } = useParams();
  const parsedId = Number(ownerParam);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [code, setCode] = useState('');
  const [accountName, setAccountName] = useState('');
  const [category, setCategory] = useState<Category>('activo');

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const owner = ownerById(snapshot, Number.isFinite(parsedId) ? parsedId : null);

  if (!owner) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <EmptyState
          title="Empresa no encontrada"
          description="No es posible administrar el plan de cuentas de una empresa inexistente."
          action={
            <Link
              to="/owners"
              className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700"
            >
              Volver al Listado
            </Link>
          }
        />
      </div>
    );
  }

  const accounts = accountsFor(snapshot, owner.id);

  function openCreate() {
    setEditingAccount(null);
    setCode('');
    setAccountName('');
    setCategory('activo');
    setModalOpen(true);
  }

  function openEdit(account: Account) {
    setEditingAccount(account);
    setCode(account.code);
    setAccountName(account.name);
    setCategory(account.category);
    setModalOpen(true);
  }

  const save = () => {
    if (editingAccount) {
      void run('updateAccount', {
        id: editingAccount.id,
        code,
        name: accountName,
        category,
      })
        .then(() => {
          flash('success', 'Cuenta actualizada correctamente.');
          setModalOpen(false);
        })
        .catch(() => {});
      return;
    }
    void run('createAccount', {
      ownerId: owner.id,
      code,
      name: accountName,
      category,
    })
      .then(() => {
        flash('success', 'Cuenta creada correctamente.');
        setModalOpen(false);
      })
      .catch(() => {});
  };

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save();
  }

  const columns: DataTableColumn<Account>[] = [
    {
      key: 'code',
      label: 'Código',
      render: (row) => <span className="font-mono font-bold text-slate-700">{row.code}</span>,
    },
    {
      key: 'name',
      label: 'Nombre',
      render: (row) => <span className="font-medium text-slate-800">{row.name}</span>,
    },
    {
      key: 'category',
      label: 'Categoría',
      render: (row) => (
        <span
          className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase border ${badgeClasses[row.category] ?? badgeClasses.activo}`}
        >
          {row.category}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Acciones',
      className: 'text-right',
      render: (row) => (
        <div className="flex justify-end gap-1 whitespace-nowrap">
          <button
            type="button"
            onClick={() => openEdit(row)}
            className="px-2.5 py-1.5 bg-slate-100 text-slate-700 hover:bg-indigo-50 hover:text-indigo-600 rounded-lg font-semibold"
          >
            Editar
          </button>
          <ConfirmButton
            message="¿Está seguro de eliminar esta cuenta?"
            onConfirm={() => {
              void run('deleteAccount', { id: row.id })
                .then(() => flash('success', 'Cuenta eliminada correctamente.'))
                .catch(() => {});
            }}
            disabled={busy}
            className="px-2.5 py-1.5"
          >
            Eliminar
          </ConfirmButton>
        </div>
      ),
    },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <PageHeader
        title={`Plan de Cuentas: ${owner.name}`}
        subtitle={`RUT: ${owner.rut}`}
        actions={
          <>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center text-xs font-semibold bg-indigo-600 text-white px-4 py-2.5 rounded-xl shadow-sm hover:bg-indigo-700"
            >
              + Nueva Cuenta
            </button>
            <Link
              to="/owners"
              className="inline-flex items-center text-xs font-semibold bg-white border border-slate-300 text-slate-700 px-4 py-2.5 rounded-xl shadow-sm hover:bg-slate-50"
            >
              ← Volver
            </Link>
          </>
        }
      />

      <Card>
        <CardHeader title={`Cuentas Registradas (${accounts.length})`} />
        <CardBody className="p-0">
          <DataTable
            columns={columns}
            rows={accounts}
            keyOf={(row) => row.id}
            emptyMessage="No hay cuentas registradas para esta empresa."
          />
        </CardBody>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingAccount ? 'Editar Cuenta Contable' : 'Añadir Nueva Cuenta'}
        footer={
          <FormActions
            onCancel={() => setModalOpen(false)}
            onSave={save}
            saveLabel="Guardar"
            saving={busy}
          />
        }
      >
        <form onSubmit={handleSubmit}>
          <Field label="Código de Cuenta" htmlFor="account-code" required>
            <input
              id="account-code"
              name="code"
              type="text"
              value={code}
              placeholder="Ej: 110101"
              className={inputClass}
              onChange={(event) => setCode(event.currentTarget.value)}
              required
            />
          </Field>
          <Field label="Nombre de la Cuenta" htmlFor="account-name" required>
            <input
              id="account-name"
              name="name"
              type="text"
              value={accountName}
              placeholder="Ej: Caja Chica"
              className={inputClass}
              onChange={(event) => setAccountName(event.currentTarget.value)}
              required
            />
          </Field>
          <Field label="Categoría" required>
            <Select
              name="category"
              options={categoryOptions}
              value={category}
              onValueChange={(value) => setCategory(value as Category)}
            />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
