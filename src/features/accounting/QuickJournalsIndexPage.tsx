import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Card, CardBody, ConfirmButton, EmptyState, PageHeader } from '../../components';
import { BUILTIN_JOURNAL_TEMPLATES, missingTemplateAccounts } from '../../lib/journalTemplates';
import type { BuiltinJournalTemplate } from '../../lib/journalTemplates';
import { isModuleEnabled } from '../../lib/modules';
import { accountsFor, activeOwner } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import type {
  JournalShortcut,
  JournalShortcutItem,
  JournalShortcutValidation,
} from '../../types/api';

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function matchesSearch(values: Array<string | null | undefined>, needle: string): boolean {
  if (!needle) return true;
  return values.some((value) => normalizeSearch(String(value ?? '')).includes(needle));
}

function SourceBadge({ source }: { source: 'system' | 'custom' }) {
  const system = source === 'system';
  return (
    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
      system
        ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
        : 'border-slate-300 bg-slate-100 text-slate-700'
    }`}>
      {system ? 'Sistema' : 'Personalizado'}
    </span>
  );
}

function SectionHeading({
  title,
  count,
  description,
  tone,
}: {
  title: string;
  count: number;
  description: string;
  tone: 'system' | 'custom';
}) {
  return (
    <div className={`mb-4 border-l-4 px-3 py-2 ${
      tone === 'system' ? 'border-indigo-500 bg-indigo-50' : 'border-slate-300 bg-slate-50'
    }`}>
      <h2 className="text-sm font-bold text-slate-800">
        {title} <span className="text-[11px] font-semibold text-slate-400">({count})</span>
      </h2>
      <p className="mt-1 text-[11px] text-slate-500">{description}</p>
    </div>
  );
}

function SubgroupHeading({ title, count }: { title: string; count: number }) {
  return (
    <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-600">
      {title} <span className="font-semibold text-slate-400">({count})</span>
    </h3>
  );
}

interface BuiltinTemplateRowProps {
  template: BuiltinJournalTemplate;
  accounts: ReadonlyArray<{ code: string; name: string }>;
  hasOwner: boolean;
  onUse: (amount: number) => void;
  onClone: () => void;
}

interface SimulationItem {
  accountCode: string;
  side: JournalShortcutItem['side'];
}

function JournalSimulation({
  items,
  accountNames,
}: {
  items: SimulationItem[];
  accountNames: ReadonlyMap<string, string>;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200">
      <table className="min-w-full text-left text-[11px]">
        <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
          <tr>
            <th className="px-2 py-1.5">Cuenta</th>
            <th className="w-12 px-2 py-1.5 text-center">Debe</th>
            <th className="w-12 px-2 py-1.5 text-center">Haber</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {items.map((item, index) => (
            <tr key={`${item.accountCode}-${index}`}>
              <td className="px-2 py-1.5">
                <span className="font-mono font-semibold text-slate-700">{item.accountCode}</span>
                {accountNames.get(item.accountCode) && (
                  <span className="ml-1 text-slate-500">{accountNames.get(item.accountCode)}</span>
                )}
              </td>
              <td className="px-2 py-1.5 text-center font-bold text-indigo-600">
                {item.side === 'debit' ? '×' : ''}
              </td>
              <td className="px-2 py-1.5 text-center font-bold text-emerald-600">
                {item.side === 'credit' ? '×' : ''}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BuiltinTemplateRow({ template, accounts, hasOwner, onUse, onClone }: BuiltinTemplateRowProps) {
  const [amount, setAmount] = useState('');
  const accountNames = new Map(accounts.map((account) => [String(account.code), account.name]));
  const missing = missingTemplateAccounts(template, accounts);
  const amountValid = /^\d+$/.test(amount.trim()) && Number(amount) > 0;
  const canClone = hasOwner && missing.length === 0;
  const canUse = canClone && amountValid;

  return (
    <article className="px-4 py-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 lg:flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-800">{template.label}</h3>
            <SourceBadge source="system" />
          </div>
          <p className="mt-1 text-[11px] text-slate-500">{template.description}</p>
          {!hasOwner ? (
            <p className="mt-1.5 text-[11px] font-semibold text-amber-700">
              Selecciona una empresa activa para usar esta plantilla.
            </p>
          ) : missing.length > 0 ? (
            <p className="mt-1.5 text-[11px] font-semibold text-red-600">
              Te falta {missing.length === 1 ? 'la cuenta' : 'las cuentas'} {missing.join(', ')} en esta empresa.
            </p>
          ) : null}
          {amount.trim() !== '' && !amountValid && (
            <p className="mt-1.5 text-[11px] font-semibold text-red-600">
              El monto debe ser un entero mayor a 0.
            </p>
          )}
        </div>
        <div className="w-full lg:w-96 lg:flex-none">
          <JournalSimulation items={template.items} accountNames={accountNames} />
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Monto
              <input
                type="number"
                min="1"
                step="1"
                aria-label={`Monto de ${template.label}`}
                value={amount}
                onChange={(event) => setAmount(event.currentTarget.value)}
                className="w-24 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-800"
                placeholder="CLP"
              />
            </label>
            <button
              type="button"
              aria-label={`Usar plantilla ${template.label}`}
              disabled={!canUse}
              onClick={() => onUse(Number(amount))}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Usar plantilla
            </button>
            <button
              type="button"
              aria-label={`Clonar plantilla ${template.label}`}
              disabled={!canClone}
              onClick={onClone}
              className="rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Clonar
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

interface CustomShortcutRowProps {
  shortcut: JournalShortcut;
  items: JournalShortcutItem[];
  accountNames: ReadonlyMap<string, string>;
  validation?: JournalShortcutValidation;
  isMine: boolean;
  creatorName?: string;
  busy: boolean;
  onUse: (amount: number) => void;
  onRemove: () => void;
}

function CustomShortcutRow({
  shortcut,
  items,
  accountNames,
  validation,
  isMine,
  creatorName,
  busy,
  onUse,
  onRemove,
}: CustomShortcutRowProps) {
  const [amount, setAmount] = useState('');
  const usable = validation ? validation.usable : true;
  const issues = validation?.issues ?? [];
  const amountValid = amount.trim() === '' || /^\d+$/.test(amount.trim());
  const canUse = usable && amountValid;
  const simulationNames = new Map<string, string>();
  items.forEach((item) => {
    simulationNames.set(item.accountCode, accountNames.get(item.accountCode) ?? item.accountName);
  });

  return (
    <article className="px-4 py-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 lg:flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-800">{shortcut.name}</h3>
            <SourceBadge source="custom" />
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
              {shortcut.scope === 'all' ? 'Todas las empresas' : 'Esta empresa'}
            </span>
            {!usable && (
              <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-700">
                No disponible
              </span>
            )}
          </div>
          {shortcut.description && (
            <p className="mt-1 text-[11px] text-slate-500">{shortcut.description}</p>
          )}
          <p className="mt-1 text-[11px] text-slate-600">
            <span className="font-semibold text-slate-700">Glosa:</span> {shortcut.glosa}
          </p>
          {shortcut.scope === 'all' && creatorName && (
            <p className="mt-0.5 text-[10px] text-slate-400">Creada por {creatorName}</p>
          )}
          {isMine && (
            <div className="mt-2 flex flex-wrap items-center gap-1">
              <Link
                to={`/accounting/quick-journals/custom/${shortcut.id}/edit`}
                aria-label={`Editar ${shortcut.name}`}
                className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-100"
              >
                Editar
              </Link>
              <ConfirmButton
                message={`¿Borrar la plantilla «${shortcut.name}»?`}
                onConfirm={onRemove}
                disabled={busy}
                className="px-2 py-1 text-[11px]"
              >
                Eliminar
              </ConfirmButton>
            </div>
          )}
        </div>
        <div className="w-full lg:w-96 lg:flex-none">
          <JournalSimulation items={items} accountNames={simulationNames} />
          {issues.length > 0 && (
            <ul className="mt-2 space-y-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1.5 text-[11px] font-semibold text-red-700">
              {issues.map((issue) => (
                <li key={`${issue.kind}-${issue.accountCode}`}>
                  {issue.kind === 'missing'
                    ? `Te falta la cuenta ${issue.accountCode}${issue.expectedName ? ` – ${issue.expectedName}` : ''}.`
                    : `La cuenta ${issue.accountCode} se llama «${issue.actualName}», pero la plantilla espera «${issue.expectedName}».`}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Monto (opcional)
              <input
                type="number"
                min="0"
                step="1"
                aria-label={`Monto de la plantilla ${shortcut.name}`}
                value={amount}
                onChange={(event) => setAmount(event.currentTarget.value)}
                className="mt-1 block w-24 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-800"
                placeholder="CLP"
              />
            </label>
            <button
              type="button"
              aria-label={`Usar plantilla ${shortcut.name}`}
              disabled={!canUse}
              onClick={() => onUse(amount.trim() === '' ? 0 : Number(amount))}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Usar como plantilla
            </button>
          </div>
          {!usable && (
            <p className="mt-1 text-[11px] font-semibold text-red-600">
              No disponible para esta empresa
            </p>
          )}
          {!amountValid && (
            <p className="mt-1 text-[11px] font-semibold text-red-600">
              El monto debe ser un entero en pesos.
            </p>
          )}
        </div>
      </div>
    </article>
  );
}

export function QuickJournalsIndexPage() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [validations, setValidations] = useState<JournalShortcutValidation[]>([]);

  const owner = snapshot ? activeOwner(snapshot) : null;
  const ownerId = owner?.id ?? null;
  const moduleEnabled = snapshot ? isModuleEnabled(snapshot.settings, 'quick-journals') : true;

  useEffect(() => {
    if (!ownerId || !moduleEnabled) {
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
  }, [ownerId, moduleEnabled, snapshot]);

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const accounts = accountsFor(snapshot);
  const accountNames = new Map(accounts.map((account) => [String(account.code), account.name]));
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

  const needle = normalizeSearch(search);
  const currentCalendarYear = new Date().getFullYear();
  const aperturaMatches = matchesSearch([
    'Asiento de apertura',
    'apertura',
    'saldo inicial',
    'resultados acumulados',
    'pérdidas y ganancias',
    String(currentCalendarYear),
    String(currentCalendarYear - 1),
  ], needle);
  const builtinMatches = BUILTIN_JOURNAL_TEMPLATES.filter((template) => matchesSearch([
    template.label,
    template.description,
    template.glosa,
    ...template.items.map((item) => item.accountCode),
    ...template.items.map((item) => accountNames.get(item.accountCode) ?? ''),
  ], needle));
  const shortcutMatches = shortcuts.filter((shortcut) => matchesSearch([
    shortcut.name,
    shortcut.description ?? '',
    shortcut.glosa,
    ...(itemsByShortcut.get(shortcut.id) ?? []).flatMap((item) => [item.accountCode, item.accountName]),
  ], needle));
  const centralCount = aperturaMatches ? 1 : 0;
  const systemCount = centralCount + builtinMatches.length;
  const customCount = shortcutMatches.length;
  const noResults = needle !== '' && systemCount === 0 && customCount === 0;

  const useBuiltin = (template: BuiltinJournalTemplate, amount: number) => {
    navigate('/accounting/manual-journals/create', {
      state: { builtinTemplate: template.key, amount },
    });
  };

  const cloneBuiltin = (template: BuiltinJournalTemplate) => {
    navigate('/accounting/quick-journals/custom/new', {
      state: { cloneTemplate: template.key },
    });
  };

  const useShortcut = (shortcut: JournalShortcut, amount: number) => {
    navigate('/accounting/manual-journals/create', {
      state: { shortcutId: shortcut.id, amount },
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
        title="Asientos Rápidos"
        subtitle="Centralizaciones del sistema y plantillas propias"
        backHref="/"
        actions={owner ? (
          <Link
            to="/accounting/quick-journals/custom/new"
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            Nueva plantilla
          </Link>
        ) : undefined}
      />

      {!moduleEnabled ? (
        <EmptyState
          title="Sin asientos rápidos configurados"
          description="Activa «Centralización IVA» en Módulos para ver sus asientos rápidos."
          action={
            <Link
              to="/system/config?tab=modulos"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Abrir Configuración
            </Link>
          }
        />
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.currentTarget.value)}
              aria-label="Buscar asientos rápidos"
              placeholder="Buscar por nombre, glosa o cuenta…"
              className="w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs shadow-sm"
            />
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              {systemCount + customCount} plantilla(s)
            </span>
          </div>

          {noResults ? (
            <EmptyState
              title="Sin plantillas que coincidan"
              description={`No hay asientos rápidos para «${search.trim()}».`}
            />
          ) : (
            <div className="space-y-6">
              <section>
                <SectionHeading
                  title="Sistema"
                  count={systemCount}
                  description="Asientos generados por el sistema y plantillas incorporadas."
                  tone="system"
                />
                {centralCount > 0 && (
                  <div>
                    <SubgroupHeading title="Centralizaciones del sistema" count={centralCount} />
                    <div className="space-y-3">
                      {aperturaMatches && (
                        <Card>
                          <CardBody className="p-0">
                            <article className="flex flex-wrap items-center gap-2 px-4 py-4">
                              <h3 className="text-sm font-semibold text-slate-800">Asiento de apertura</h3>
                              <SourceBadge source="system" />
                              <p className="w-full text-[11px] text-slate-500 sm:w-auto sm:flex-1">
                                Arrastra los saldos al cierre del {currentCalendarYear - 1} al 01/01/{currentCalendarYear}, con el resultado por pérdidas y ganancias y luego a resultados acumulados.
                              </p>
                              <Link
                                to="/accounting/quick-journals/opening"
                                className="rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                              >
                                Abrir asiento de apertura
                              </Link>
                            </article>
                          </CardBody>
                        </Card>
                      )}
                    </div>
                  </div>
                )}
                {builtinMatches.length > 0 && (
                  <div className="mt-6">
                    <SubgroupHeading title="Plantillas rápidas del sistema" count={builtinMatches.length} />
                    <div className="space-y-3">
                      {builtinMatches.map((template) => (
                        <Card key={template.key}>
                          <CardBody className="p-0">
                            <BuiltinTemplateRow
                              template={template}
                              accounts={accounts}
                              hasOwner={owner !== null}
                              onUse={(amount) => useBuiltin(template, amount)}
                              onClone={() => cloneBuiltin(template)}
                            />
                          </CardBody>
                        </Card>
                      ))}
                    </div>
                  </div>
                )}
                {systemCount === 0 && (
                  <div className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-xs text-slate-500">
                    Sin coincidencias en el sistema.
                  </div>
                )}
              </section>

              <section>
                <SectionHeading
                  title="Personalizados"
                  count={customCount}
                  description="Plantillas creadas por tu empresa para reutilizar asientos frecuentes."
                  tone="custom"
                />
                {!owner ? (
                  <div className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-xs text-slate-500">
                    Selecciona una empresa activa para ver tus plantillas.
                  </div>
                ) : shortcuts.length === 0 ? (
                  <Card>
                    <CardBody className="p-0">
                      <div className="px-4 py-8 text-center">
                        <p className="text-sm font-semibold text-slate-700">Aún no hay plantillas personalizadas</p>
                        <p className="mt-1 text-xs text-slate-500">
                          Crea una con cuentas, Debe/Haber y una glosa reutilizable.
                        </p>
                        <Link
                          to="/accounting/quick-journals/custom/new"
                          className="mt-3 inline-block rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                        >
                          Crear la primera
                        </Link>
                      </div>
                    </CardBody>
                  </Card>
                ) : customCount === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-xs text-slate-500">
                    Sin coincidencias en tus plantillas.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {shortcutMatches.map((shortcut) => (
                      <Card key={shortcut.id}>
                        <CardBody className="p-0">
                          <CustomShortcutRow
                            shortcut={shortcut}
                            items={itemsByShortcut.get(shortcut.id) ?? []}
                            accountNames={accountNames}
                            validation={validationById.get(shortcut.id)}
                            isMine={owner !== null && shortcut.ownerId === owner.id}
                            creatorName={ownerNames.get(shortcut.ownerId)}
                            busy={busy}
                            onUse={(amount) => useShortcut(shortcut, amount)}
                            onRemove={() => removeShortcut(shortcut)}
                          />
                        </CardBody>
                      </Card>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
