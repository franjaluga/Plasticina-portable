import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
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
import { formatTaxPatternRate, taxRateBpFromText } from '../../lib/otherTaxes';
import { accountsFor, activeOwner } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import type { TaxPattern } from '../../types/api';

const appliesOptions: SelectOption[] = [
  { value: 'both', label: 'Compras y ventas' },
  { value: 'C', label: 'Compras' },
  { value: 'V', label: 'Ventas' },
];

const appliesLabels: Record<string, string> = {
  both: 'Compras y ventas',
  C: 'Compras',
  V: 'Ventas',
};

export function OtherTaxPatternsPage() {
  const { snapshot, run, busy, flash } = useApp();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TaxPattern | null>(null);
  const [pattern, setPattern] = useState('');
  const [label, setLabel] = useState('');
  const [accountCode, setAccountCode] = useState('');
  const [appliesTo, setAppliesTo] = useState<'C' | 'V' | 'both'>('both');
  const [rate, setRate] = useState('');
  const [isActive, setIsActive] = useState(true);

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const owner = activeOwner(snapshot);

  if (!owner) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <EmptyState
          title="Sin empresa activa"
          description="Activa una empresa para configurar los patrones de otros impuestos."
          action={
            <Link
              to="/owners"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Ir a empresas
            </Link>
          }
        />
      </div>
    );
  }

  const accounts = accountsFor(snapshot, owner.id);
  const accountNames = new Map(accounts.map((account) => [account.code, account.name]));
  const accountOptions: SelectOption[] = accounts
    .slice()
    .sort((left, right) => left.code.localeCompare(right.code))
    .map((account) => ({ value: account.code, label: `${account.code} · ${account.name}` }));
  const patterns = (snapshot.taxPatterns ?? [])
    .filter((item) => item.ownerId === owner.id)
    .slice()
    .sort((left, right) => left.pattern.localeCompare(right.pattern, 'es', { numeric: true })
      || left.appliesTo.localeCompare(right.appliesTo)
      || left.rateBp - right.rateBp);

  const openCreate = () => {
    setEditing(null);
    setPattern('');
    setLabel('');
    setAccountCode(String(accountOptions[0]?.value ?? ''));
    setAppliesTo('both');
    setRate('');
    setIsActive(true);
    setModalOpen(true);
  };

  const openEdit = (item: TaxPattern) => {
    setEditing(item);
    setPattern(item.pattern);
    setLabel(item.label);
    setAccountCode(item.accountCode);
    setAppliesTo(item.appliesTo);
    setRate(item.rateBp < 0 ? '' : String(item.rateBp / 100).replace('.', ','));
    setIsActive(item.isActive);
    setModalOpen(true);
  };

  const save = () => {
    const rateBp = taxRateBpFromText(rate);
    if (rateBp === null) {
      flash('error', 'La tasa debe ser un porcentaje entre 0 y 100, o quedar vacía para cualquier tasa.');
      return;
    }
    const payload = { pattern, label, accountCode, appliesTo, rateBp, isActive };
    if (editing) {
      void run('updateTaxPattern', { id: editing.id, ...payload })
        .then(() => {
          flash('success', 'Patrón de impuestos actualizado.');
          setModalOpen(false);
        })
        .catch(() => {});
      return;
    }
    void run('createTaxPattern', payload)
      .then(() => {
        flash('success', 'Patrón de impuestos creado.');
        setModalOpen(false);
      })
      .catch(() => {});
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    save();
  };

  const restore = () => {
    void run('restoreTaxPatterns')
      .then(() => flash('success', 'Patrones propuestos restaurados.'))
      .catch(() => {});
  };

  const columns: DataTableColumn<TaxPattern>[] = [
    {
      key: 'pattern',
      label: 'Código',
      render: (row) => <span className="font-mono font-bold text-slate-700">{row.pattern}</span>,
    },
    {
      key: 'label',
      label: 'Descripción',
      render: (row) => <span className="font-medium text-slate-800">{row.label}</span>,
    },
    {
      key: 'appliesTo',
      label: 'Aplica a',
      render: (row) => (
        <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-bold uppercase text-slate-600">
          {appliesLabels[row.appliesTo] ?? row.appliesTo}
        </span>
      ),
    },
    {
      key: 'rateBp',
      label: 'Tasa',
      render: (row) => <span className="font-mono text-slate-700">{formatTaxPatternRate(row.rateBp)}</span>,
    },
    {
      key: 'accountCode',
      label: 'Cuenta',
      render: (row) => (
        <span className="text-slate-700">
          <span className="font-mono font-semibold">{row.accountCode}</span>
          {accountNames.has(row.accountCode) && <span className="text-slate-500"> · {accountNames.get(row.accountCode)}</span>}
        </span>
      ),
    },
    {
      key: 'isActive',
      label: 'Estado',
      render: (row) => (
        <span
          className={`rounded-lg border px-2.5 py-1 text-[10px] font-bold uppercase ${
            row.isActive
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'border-slate-200 bg-slate-50 text-slate-500'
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
          <button
            type="button"
            onClick={() => openEdit(row)}
            className="rounded-lg bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-600"
          >
            Editar
          </button>
          <ConfirmButton
            message="¿Está seguro de eliminar este patrón de impuestos?"
            onConfirm={() => {
              void run('deleteTaxPattern', { id: row.id })
                .then(() => flash('success', 'Patrón de impuestos eliminado.'))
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
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        title="Patrones de otros impuestos"
        subtitle={`Empresa: ${owner.name} · RUT: ${owner.rut}`}
        actions={
          <>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
            >
              + Nuevo patrón
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={restore}
              className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60"
            >
              Restaurar propuesta
            </button>
            <Link
              to="/system/config"
              className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
            >
              ← Volver
            </Link>
          </>
        }
      />

      <div className="mb-4 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-800">
        Los patrones relacionan el código y la tasa del impuesto con la cuenta contable usada al contabilizar.
        Puedes usar el comodín * y definir reglas distintas para compras y ventas; deja la tasa vacía para cualquier tasa.
      </div>

      <Card>
        <CardHeader title={`Patrones configurados (${patterns.length})`} />
        <CardBody className="p-0">
          <DataTable
            columns={columns}
            rows={patterns}
            keyOf={(row) => row.id}
            emptyMessage="No hay patrones configurados para esta empresa."
          />
        </CardBody>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar patrón de impuestos' : 'Nuevo patrón de impuestos'}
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
          <Field label="Código del impuesto" htmlFor="tax-pattern-code" required>
            <input
              id="tax-pattern-code"
              name="pattern"
              type="text"
              value={pattern}
              placeholder="Ej: 24 o 27*"
              className={inputClass}
              onChange={(event) => setPattern(event.currentTarget.value)}
              required
            />
          </Field>
          <Field label="Descripción" htmlFor="tax-pattern-label" required>
            <input
              id="tax-pattern-label"
              name="label"
              type="text"
              value={label}
              placeholder="Ej: Impuesto específico a los alcoholes"
              className={inputClass}
              onChange={(event) => setLabel(event.currentTarget.value)}
              required
            />
          </Field>
          <Field label="Cuenta contable" required>
            <Select
              name="accountCode"
              options={accountOptions}
              value={accountCode}
              onValueChange={setAccountCode}
            />
          </Field>
          <Field label="Tasa (%)" htmlFor="tax-pattern-rate">
            <input
              id="tax-pattern-rate"
              name="rate"
              type="text"
              inputMode="decimal"
              value={rate}
              placeholder="Ej: 19 o vacío para cualquier tasa"
              className={inputClass}
              onChange={(event) => setRate(event.currentTarget.value)}
            />
          </Field>
          <Field label="Aplica a" required>
            <Select
              name="appliesTo"
              options={appliesOptions}
              value={appliesTo}
              onValueChange={(value) => setAppliesTo(value as 'C' | 'V' | 'both')}
            />
          </Field>
          <label className="mb-4 flex items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(event) => setIsActive(event.currentTarget.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            Patrón activo
          </label>
        </form>
      </Modal>
    </div>
  );
}
