import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Card, CardBody, CardHeader, ConfirmButton, EmptyState, PageHeader } from '../../components';
import { activeOwner } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import type {
  JournalShortcut,
  JournalShortcutItem,
  JournalShortcutValidation,
} from '../../types/api';

const SIDE_LABELS: Record<JournalShortcutItem['side'], string> = {
  debit: 'Debe',
  credit: 'Haber',
};

export function JournalShortcutsPage() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const [validations, setValidations] = useState<JournalShortcutValidation[]>([]);
  const [amounts, setAmounts] = useState<Record<number, string>>({});

  const owner = snapshot ? activeOwner(snapshot) : null;
  const ownerId = owner?.id ?? null;

  useEffect(() => {
    if (!ownerId) {
      setValidations([]);
      return;
    }
    let cancelled = false;
    run('validateJournalShortcuts')
      .then((next) => {
        if (!cancelled) setValidations(next);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [ownerId, snapshot]);

  if (!snapshot) return <p className="p-8 text-sm text-slate-500">Cargando…</p>;

  const shortcuts = (snapshot.journalShortcuts ?? [])
    .filter((shortcut) => owner && (shortcut.scope === 'all' || shortcut.ownerId === owner.id))
    .sort((left, right) => left.name.localeCompare(right.name));
  const itemsByShortcut = new Map<number, JournalShortcutItem[]>();
  (snapshot.journalShortcutItems ?? []).forEach((item) => {
    const current = itemsByShortcut.get(item.shortcutId) ?? [];
    current.push(item);
    itemsByShortcut.set(item.shortcutId, current);
  });
  itemsByShortcut.forEach((items) => items.sort((left, right) => left.lineOrder - right.lineOrder));
  const validationById = new Map(validations.map((validation) => [validation.shortcutId, validation]));
  const ownerNames = new Map(snapshot.owners.map((item) => [item.id, item.name]));

  const useShortcut = (shortcut: JournalShortcut) => {
    const raw = (amounts[shortcut.id] ?? '').trim();
    if (raw !== '' && !/^\d+$/.test(raw)) {
      flash('error', 'El monto de la plantilla debe ser un entero en pesos.');
      return;
    }
    navigate('/accounting/manual-journals/create', {
      state: { shortcutId: shortcut.id, amount: raw === '' ? 0 : Number(raw) },
    });
  };

  const removeShortcut = (shortcut: JournalShortcut) => {
    void run('deleteJournalShortcut', { id: shortcut.id })
      .then(() => flash('success', 'Plantilla eliminada correctamente.'))
      .catch(() => {});
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Asientos Rápidos Personalizados"
        subtitle={
          owner
            ? `Plantillas propias de la empresa ${owner.name}`
            : 'Selecciona una empresa activa para administrar sus plantillas'
        }
        backHref="/accounting/quick-journals"
        actions={
          owner ? (
            <Link
              to="/accounting/quick-journals/custom/new"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Nueva plantilla
            </Link>
          ) : undefined
        }
      />

      {!owner ? (
        <EmptyState
          title="Sin empresa activa"
          description="Activa una empresa desde el inicio para crear o usar asientos rápidos personalizados."
        />
      ) : shortcuts.length === 0 ? (
        <EmptyState
          title="Todavía no hay plantillas"
          description="Crea tu primera plantilla con cuentas, Debe/Haber y una glosa para reutilizarla en el asiento contable manual."
          action={
            <Link
              to="/accounting/quick-journals/custom/new"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Crear plantilla
            </Link>
          }
        />
      ) : (
        <Card>
          <CardHeader title="Plantillas de asientos rápidos" />
          <CardBody className="divide-y divide-slate-200 p-0">
            {shortcuts.map((shortcut) => {
              const items = itemsByShortcut.get(shortcut.id) ?? [];
              const validation = validationById.get(shortcut.id);
              const usable = validation ? validation.usable : true;
              const issues = validation?.issues ?? [];
              const isMine = shortcut.ownerId === owner.id;
              return (
                <article key={shortcut.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-800">{shortcut.name}</h3>
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                          {shortcut.scope === 'all' ? 'Todas las empresas' : 'Esta empresa'}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-400">
                          {items.length} línea(s)
                        </span>
                      </div>
                      {shortcut.description && (
                        <p className="mt-1 text-xs text-slate-500">{shortcut.description}</p>
                      )}
                      {shortcut.scope === 'all' && (
                        <p className="mt-1 text-[11px] text-slate-400">
                          Creada por {ownerNames.get(shortcut.ownerId) ?? 'otra empresa'}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {isMine && (
                        <>
                          <Link
                            to={`/accounting/quick-journals/custom/${shortcut.id}/edit`}
                            className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 hover:bg-amber-100"
                          >
                            Editar
                          </Link>
                          <ConfirmButton
                            message={`¿Borrar la plantilla «${shortcut.name}»?`}
                            onConfirm={() => removeShortcut(shortcut)}
                            disabled={busy}
                            className="px-2.5 py-1"
                          >
                            Eliminar
                          </ConfirmButton>
                        </>
                      )}
                    </div>
                  </div>

                  <details className="mt-3 rounded-lg border border-slate-200 bg-slate-50">
                    <summary className="cursor-pointer select-none px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-slate-600 hover:text-slate-800">
                      Ver asiento y cuentas usadas
                    </summary>
                    <div className="border-t border-slate-200 bg-white px-3 py-3">
                      <p className="mb-2 text-xs text-slate-600">
                        <span className="font-semibold text-slate-700">Glosa:</span> {shortcut.glosa}
                      </p>
                      <div className="overflow-x-auto rounded-lg border border-slate-200">
                        <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                          <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            <tr>
                              <th className="px-3 py-2">Cuenta</th>
                              <th className="px-3 py-2">Nombre</th>
                              <th className="px-3 py-2">Lado</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 bg-white">
                            {items.map((item) => (
                              <tr key={item.id}>
                                <td className="px-3 py-2 font-mono font-semibold text-slate-700">{item.accountCode}</td>
                                <td className="px-3 py-2 text-slate-600">{item.accountName}</td>
                                <td className="px-3 py-2">
                                  <span className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                                    item.side === 'debit'
                                      ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                                      : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                  }`}>
                                    {SIDE_LABELS[item.side]}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {issues.length > 0 && (
                        <ul className="mt-3 space-y-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                          {issues.map((issue) => (
                            <li key={`${issue.kind}-${issue.accountCode}`}>
                              {issue.kind === 'missing'
                                ? `Te falta la cuenta ${issue.accountCode}${issue.expectedName ? ` – ${issue.expectedName}` : ''}.`
                                : `La cuenta ${issue.accountCode} se llama «${issue.actualName}», pero la plantilla espera «${issue.expectedName}».`}
                            </li>
                          ))}
                        </ul>
                      )}

                      <div className="mt-3 flex flex-wrap items-end gap-2">
                        <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Monto (opcional)
                          <input
                            type="number"
                            min="0"
                            step="1"
                            aria-label={`Monto de la plantilla ${shortcut.name}`}
                            value={amounts[shortcut.id] ?? ''}
                            onChange={(event) => {
                              const value = event.currentTarget.value;
                              setAmounts((current) => ({ ...current, [shortcut.id]: value }));
                            }}
                            className="mt-1 block w-36 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
                            placeholder="Entero CLP"
                          />
                        </label>
                        <button
                          type="button"
                          disabled={!usable}
                          onClick={() => useShortcut(shortcut)}
                          className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Usar como plantilla
                        </button>
                        {!usable && (
                          <span className="text-[11px] font-semibold text-red-600">
                            No disponible para esta empresa
                          </span>
                        )}
                      </div>
                    </div>
                  </details>
                </article>
              );
            })}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
