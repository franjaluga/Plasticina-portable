import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AccountPicker, Card, CardBody, CardHeader, Field, PageHeader, Select, inputClass } from '../../components';
import { builtinTemplateByKey } from '../../lib/journalTemplates';
import { accountsFor, activeOwner } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import type { JournalShortcutScope, JournalShortcutSide } from '../../types/api';

let shortcutLineCounter = 0;

function nextShortcutLineKey(): string {
  shortcutLineCounter += 1;
  return `shortcut-line-${shortcutLineCounter}`;
}

interface ShortcutLine {
  key: string;
  accountCode: string;
  side: JournalShortcutSide;
}

function emptyLine(): ShortcutLine {
  return { key: nextShortcutLineKey(), accountCode: '', side: 'debit' };
}

const SIDE_OPTIONS = [
  { value: 'debit', label: 'Debe' },
  { value: 'credit', label: 'Haber' },
];

const SCOPE_OPTIONS = [
  { value: 'company', label: 'Esta empresa' },
  { value: 'all', label: 'Todas las empresas' },
];

export function JournalShortcutEditPage() {
  const { snapshot, run, busy, flash } = useApp();
  const { id: idParam } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const cloneState = (location.state as { cloneTemplate?: string } | null) ?? null;
  const cloneKey = typeof cloneState?.cloneTemplate === 'string' ? cloneState.cloneTemplate : null;
  const appliedCloneRef = useRef<string | null>(null);
  const editingId = idParam ? Number(idParam) : null;
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [glosa, setGlosa] = useState('');
  const [scope, setScope] = useState<JournalShortcutScope>('company');
  const [lines, setLines] = useState<ShortcutLine[]>(() => [emptyLine(), emptyLine()]);
  const [loadedId, setLoadedId] = useState<number | null>(null);

  useEffect(() => {
    if (!snapshot || editingId === null || loadedId === editingId) return;
    const shortcut = (snapshot.journalShortcuts ?? []).find((item) => item.id === editingId);
    if (!shortcut) return;
    setName(shortcut.name);
    setDescription(shortcut.description ?? '');
    setGlosa(shortcut.glosa);
    setScope(shortcut.scope);
    const items = (snapshot.journalShortcutItems ?? [])
      .filter((item) => item.shortcutId === editingId)
      .sort((left, right) => left.lineOrder - right.lineOrder);
    setLines(items.length > 0
      ? items.map((item) => ({ key: `shortcut-item-${item.id}`, accountCode: item.accountCode, side: item.side }))
      : [emptyLine(), emptyLine()]);
    setLoadedId(editingId);
  }, [snapshot, editingId, loadedId]);

  useEffect(() => {
    if (!cloneKey || appliedCloneRef.current === cloneKey) return;
    const template = builtinTemplateByKey(cloneKey);
    if (!template) return;
    appliedCloneRef.current = cloneKey;
    setName(template.label);
    setDescription(template.description);
    setGlosa(template.glosa);
    setScope('company');
    setLines(template.items.map((item) => ({
      key: nextShortcutLineKey(),
      accountCode: item.accountCode,
      side: item.side,
    })));
  }, [cloneKey]);

  if (!snapshot) return <p className="p-8 text-sm text-slate-500">Cargando…</p>;

  const owner = activeOwner(snapshot);
  const accounts = accountsFor(snapshot);
  const shortcut = editingId === null
    ? null
    : (snapshot.journalShortcuts ?? []).find((item) => item.id === editingId) ?? null;

  if (editingId !== null && (!shortcut || !owner || shortcut.ownerId !== owner.id)) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-8">
        <PageHeader title="Editar plantilla de asiento rápido" backHref="/accounting/quick-journals/custom" />
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800">
          Plantilla no encontrada o creada por otra empresa.
          <div className="mt-4">
            <Link to="/accounting/quick-journals/custom" className="font-semibold text-indigo-600 hover:underline">
              ← Volver al listado de plantillas
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const filled = lines.filter((line) => line.accountCode.trim() !== '');
  const debitCount = filled.filter((line) => line.side === 'debit').length;
  const creditCount = filled.filter((line) => line.side === 'credit').length;
  const ready = filled.length >= 2 && debitCount > 0 && debitCount === creditCount;

  const updateLine = (key: string, patch: Partial<ShortcutLine>) => {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  };

  const addLine = () => setLines((current) => [...current, emptyLine()]);

  const removeLine = (key: string) => {
    setLines((current) => (current.length <= 2 ? current : current.filter((line) => line.key !== key)));
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ready) {
      flash('error', 'La plantilla necesita al menos dos cuentas y la misma cantidad de líneas al Debe y al Haber.');
      return;
    }
    const items = lines
      .filter((line) => line.accountCode.trim() !== '')
      .map((line) => ({ accountCode: line.accountCode, side: line.side }));
    const payload = {
      name,
      description: description.trim() === '' ? null : description,
      glosa,
      scope,
      items,
    };
    const promise = editingId === null
      ? run('createJournalShortcut', payload)
      : run('updateJournalShortcut', { id: editingId, ...payload });
    void promise
      .then(() => {
        flash('success', editingId === null ? 'Plantilla creada correctamente.' : 'Plantilla actualizada correctamente.');
        navigate('/accounting/quick-journals/custom');
      })
      .catch(() => {});
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
      <PageHeader
        title={editingId === null ? 'Nueva plantilla de asiento rápido' : 'Editar plantilla de asiento rápido'}
        subtitle="Las líneas reciben el monto que ingreses al usar la plantilla, en el lado que definas"
        backHref="/accounting/quick-journals/custom"
      />

      <Card>
        <CardHeader title="Datos de la plantilla" />
        <CardBody>
          <form onSubmit={submit}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Nombre" htmlFor="shortcut-name" required>
                <input
                  id="shortcut-name"
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.currentTarget.value)}
                  className={inputClass}
                  placeholder="Ej: Pago de arriendo"
                  required
                />
              </Field>
              <Field label="Visibilidad" required>
                <Select
                  name="scope"
                  options={SCOPE_OPTIONS}
                  value={scope}
                  onValueChange={(value) => setScope(value === 'all' ? 'all' : 'company')}
                />
              </Field>
              <Field label="Glosa prefabricada" htmlFor="shortcut-glosa" required className="sm:col-span-2">
                <input
                  id="shortcut-glosa"
                  type="text"
                  value={glosa}
                  onChange={(event) => setGlosa(event.currentTarget.value)}
                  className={inputClass}
                  placeholder="Ej: Pago de arriendo mensual oficina"
                  required
                />
              </Field>
              <Field label="Descripción de uso" htmlFor="shortcut-description" className="sm:col-span-2">
                <input
                  id="shortcut-description"
                  type="text"
                  value={description}
                  onChange={(event) => setDescription(event.currentTarget.value)}
                  className={inputClass}
                  placeholder="Opcional: cuándo conviene usarla"
                />
              </Field>
            </div>

            <h2 className="mb-2 mt-2 text-xs font-bold uppercase tracking-wider text-gray-700">Líneas del asiento</h2>
            <div className="overflow-x-auto">
              <table className="min-w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b-2 border-black text-[11px] font-bold uppercase text-gray-700">
                    <th className="px-2 py-2">Cuenta contable</th>
                    <th className="w-32 px-2 py-2">Lado</th>
                    <th className="w-16 px-2 py-2 text-center">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {lines.map((line, index) => (
                    <tr key={line.key}>
                      <td className="px-2 py-2">
                        <AccountPicker
                          name={`shortcutItems[${index}][account_code]`}
                          value={line.accountCode}
                          accounts={accounts}
                          required={false}
                          placeholder="Código o nombre"
                          onValueChange={(value) => updateLine(line.key, { accountCode: value })}
                        />
                      </td>
                      <td className="px-2 py-2">
                        <Select
                          name={`shortcutItems[${index}][side]`}
                          options={SIDE_OPTIONS}
                          value={line.side}
                          required={false}
                          onValueChange={(value) => updateLine(line.key, { side: value === 'credit' ? 'credit' : 'debit' })}
                        />
                      </td>
                      <td className="px-2 py-2 text-center">
                        <button
                          type="button"
                          aria-label={`Eliminar línea ${index + 1}`}
                          onClick={() => removeLine(line.key)}
                          disabled={lines.length <= 2}
                          className="rounded border border-red-200 bg-red-50 px-2 py-1 font-semibold text-red-700 hover:bg-red-100 disabled:opacity-40"
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={addLine}
                className="border border-gray-300 bg-gray-100 px-3 py-1.5 text-xs font-semibold text-black hover:bg-gray-200"
              >
                + Agregar línea
              </button>
              <p className={`text-xs font-semibold ${ready ? 'text-green-600' : 'text-amber-600'}`}>
                {debitCount} al Debe · {creditCount} al Haber
                {ready
                  ? ' · Cuadra con cualquier monto'
                  : debitCount !== creditCount
                    ? ' · Debe y Haber deben tener la misma cantidad de líneas'
                    : ' · Agrega al menos una línea al Debe y una al Haber'}
              </p>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
              <Link
                to="/accounting/quick-journals/custom"
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </Link>
              <button
                type="submit"
                disabled={busy || !ready}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold uppercase tracking-wider text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {editingId === null ? 'Guardar plantilla' : 'Actualizar plantilla'}
              </button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
