import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardBody, CardHeader, EmptyState, Modal, PageHeader } from '../../components';
import { money, monthName, yearOptions } from '../../lib/format';
import { isModuleEnabled } from '../../lib/modules';
import { activeOwner, accountsFor } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import type { QuickJournalMonth, QuickJournalOverview, QuickJournalPreview } from '../../types/api';

const SLUG = 'iva-monthly';

const STATUS_LABELS: Record<QuickJournalMonth['status'], string> = {
  generada: 'Generado',
  pendiente: 'Pendiente',
  sin_movimiento: 'Sin movimiento',
  desincronizado: 'Desincronizado',
  bloqueado: 'Bloqueado por mes anterior',
  falta_utm: 'Falta UTM',
  cerrado: 'Período cerrado',
};

const STATUS_CLASSES: Record<QuickJournalMonth['status'], string> = {
  generada: 'bg-green-50 text-green-700 border-green-200',
  pendiente: 'bg-amber-50 text-amber-800 border-amber-200',
  sin_movimiento: 'bg-slate-50 text-slate-600 border-slate-200',
  desincronizado: 'bg-red-50 text-red-700 border-red-200',
  bloqueado: 'bg-red-50 text-red-700 border-red-200',
  falta_utm: 'bg-rose-50 text-rose-700 border-rose-200',
  cerrado: 'bg-slate-100 text-slate-700 border-slate-300',
};

type ActionKind = 'create' | 'regenerate' | 'delete';

interface PendingAction {
  kind: ActionKind;
  month: QuickJournalMonth;
}

export function QuickJournalIvaPage() {
  const { snapshot, run, busy } = useApp();
  const [year, setYear] = useState<number | null>(null);
  const [overview, setOverview] = useState<QuickJournalOverview | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [preview, setPreview] = useState<QuickJournalPreview | null>(null);
  const [action, setAction] = useState<PendingAction | null>(null);

  const owner = snapshot ? activeOwner(snapshot) : null;
  const moduleEnabled = snapshot ? isModuleEnabled(snapshot.settings, 'quick-journals') : true;
  const selectedYear = year ?? snapshot?.settings.workingYear ?? new Date().getFullYear();

  useEffect(() => {
    if (!owner || !moduleEnabled) {
      setOverview(null);
      return;
    }
    let cancelled = false;
    run('quickJournalOverview', { slug: SLUG, year: selectedYear })
      .then((next) => {
        if (!cancelled) setOverview(next);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [owner?.id, selectedYear, moduleEnabled]);

  useEffect(() => {
    if (!owner || !overview || selectedMonth === null) {
      setPreview(null);
      return;
    }
    let cancelled = false;
    setPreview(null);
    run('previewQuickJournal', { slug: SLUG, year: selectedYear, month: selectedMonth })
      .then((next) => {
        if (!cancelled) setPreview(next);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [owner?.id, overview, selectedMonth, selectedYear]);

  if (!snapshot) return <p className="p-8 text-sm text-slate-500">Cargando…</p>;

  if (!moduleEnabled) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        <EmptyState
          title="Centralización IVA no configurada"
          description="Habilita el módulo Centralización IVA en Configuración para usar este asiento rápido."
          action={
            <Link
              to="/system/config?tab=modulos"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Abrir Configuración
            </Link>
          }
        />
      </div>
    );
  }

  const minYear = owner?.startYear ?? selectedYear;
  const maxYear = Math.max(selectedYear, snapshot.settings.workingYear, new Date().getFullYear(), minYear);
  const years = yearOptions(minYear, maxYear).reverse();
  const selected = overview?.months.find((month) => month.month === selectedMonth) ?? null;
  const accountNames = new Map(accountsFor(snapshot).map((account) => [account.code, account.name]));
  const journalsById = new Map(snapshot.journals.map((journal) => [journal.id, journal]));
  const selectedJournal = selected?.run ? journalsById.get(selected.run.journalId) ?? null : null;

  const refreshOverview = async () => {
    if (!owner) return;
    const next = await run('quickJournalOverview', { slug: SLUG, year: selectedYear });
    setOverview(next);
  };

  const executeAction = () => {
    if (!action) return;
    const { kind, month } = action;
    const promise = kind === 'create'
      ? run('createQuickJournal', { slug: SLUG, year: month.year, month: month.month })
      : kind === 'regenerate' && month.run
        ? run('regenerateQuickJournal', { id: month.run.id })
        : month.run
          ? run('deleteQuickJournal', { id: month.run.id })
          : Promise.resolve(null);
    void promise
      .then(() => {
        setAction(null);
        return refreshOverview();
      })
      .catch(() => {});
  };

  const actionText = action
    ? action.kind === 'create'
      ? `Se generará el asiento de IVA de ${monthName(action.month.month)} ${action.month.year}.`
      : action.kind === 'regenerate'
        ? `Se regenerará el asiento de IVA de ${monthName(action.month.month)} ${action.month.year} con los movimientos actuales.`
        : `Se eliminará el asiento de IVA de ${monthName(action.month.month)} ${action.month.year}.`
    : '';

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Centralización IVA mensual"
        subtitle="Un asiento por mes, con reajuste del remanente anterior por UTM"
        backHref="/accounting/quick-journals"
      />

      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Ejercicio
          <select
            aria-label="Año del asiento rápido"
            className="mt-1 block w-32 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800"
            value={selectedYear}
            onChange={(event) => {
              setYear(Number(event.currentTarget.value));
              setSelectedMonth(null);
              setOverview(null);
            }}
          >
            {years.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
        <Link
          to="/system/config?tab=tributario&sub=utm"
          className="px-3 py-2 text-xs font-semibold text-indigo-600 border border-indigo-200 rounded-lg hover:bg-indigo-50"
        >
          Configurar UTM
        </Link>
      </div>

      <Card>
        <CardHeader title="Meses del ejercicio" />
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="table-auto min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-gray-800 text-[11px] font-bold uppercase tracking-wider text-white">
                <tr>
                  <th className="px-4 py-3">Mes</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3 text-right">IVA débito</th>
                  <th className="px-4 py-3 text-right">IVA crédito</th>
                  <th className="px-4 py-3 text-right">Remanente anterior</th>
                  <th className="px-4 py-3 text-right">Reajuste</th>
                  <th className="px-4 py-3">Resultado</th>
                  <th className="px-4 py-3">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {(overview?.months ?? []).map((month) => {
                  const active = selectedMonth === month.month;
                  const journal = month.run ? journalsById.get(month.run.journalId) ?? null : null;
                  return (
                    <tr
                      key={month.month}
                      className={`cursor-pointer align-top ${active ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}
                      onClick={() => setSelectedMonth(month.month)}
                    >
                      <td className="px-4 py-3 font-semibold capitalize text-slate-800">{monthName(month.month)}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-block rounded-full border px-2 py-0.5 font-semibold ${STATUS_CLASSES[month.status]}`}>
                          {STATUS_LABELS[month.status]}
                        </span>
                        {month.pendingCount > 0 && (
                          <span className="mt-1 block text-[11px] font-semibold text-red-600">
                            [!] {month.pendingCount} documento(s) a sincronizar
                          </span>
                        )}
                        {journal && (
                          <Link
                            to={`/accounting/journals/${journal.id}/detail`}
                            onClick={(event) => event.stopPropagation()}
                            className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline"
                          >
                            Asiento N° {journal.entryNumber} →
                          </Link>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-700">{money(month.ivaDebito)}</td>
                      <td className="px-4 py-3 text-right text-slate-700">{money(month.ivaCredito)}</td>
                      <td className="px-4 py-3 text-right text-slate-700">{money(month.previousRemanente)}</td>
                      <td className={`px-4 py-3 text-right font-semibold ${month.reajuste < 0 ? 'text-red-600' : 'text-slate-700'}`}>
                        {money(month.reajuste)}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{resultLabel(month)}</td>
                      <td className="px-4 py-3" onClick={(event) => event.stopPropagation()}>
                        <MonthActions
                          month={month}
                          busy={busy}
                          onCreate={() => setAction({ kind: 'create', month })}
                          onRegenerate={() => setAction({ kind: 'regenerate', month })}
                          onDelete={() => setAction({ kind: 'delete', month })}
                        />
                      </td>
                    </tr>
                  );
                })}
                {!owner && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-500">
                      Selecciona una empresa activa para generar asientos rápidos.
                    </td>
                  </tr>
                )}
                {owner && !overview && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-500">
                      Cargando meses…
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      {selected && (
        <div className="mt-6">
          <Card>
            <CardHeader
              title={`Detalle ${monthName(selected.month)} ${selected.year}`}
              actions={(
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-semibold ${STATUS_CLASSES[selected.status]}`}>
                    {STATUS_LABELS[selected.status]}
                  </span>
                  {selectedJournal && (
                    <Link
                      to={`/accounting/journals/${selectedJournal.id}/detail`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
                    >
                      Asiento N° {selectedJournal.entryNumber} →
                    </Link>
                  )}
                </div>
              )}
            />
            <CardBody>
              {selected.blockedReason && (
                <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                  {selected.blockedReason}
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Detail label="IVA débito" value={money(selected.ivaDebito)} />
                <Detail label="IVA crédito" value={money(selected.ivaCredito)} />
                <Detail label="Remanente anterior" value={money(selected.previousRemanente)} />
                <Detail label="Remanente aplicado" value={money(selected.remanenteApplied)} />
                <Detail label="UTM anterior" value={utmText(selected.utmPreviousKey, selected.utmPrevious)} />
                <Detail label="UTM actual" value={utmText(selected.utmCurrentKey, selected.utmCurrent)} />
                <Detail label="Reajuste" value={money(selected.reajuste)} />
                <Detail label="Resultado" value={resultLabel(selected)} />
              </div>

              {preview && preview.entries.length > 0 && (
                <div className="mt-5 overflow-x-auto rounded-lg border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Cuenta</th>
                        <th className="px-3 py-2">Componente</th>
                        <th className="px-3 py-2 text-right">Debe</th>
                        <th className="px-3 py-2 text-right">Haber</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {preview.entries.map((entry, index) => (
                        <tr key={`${entry.accountCode}-${index}`}>
                          <td className="px-3 py-2 text-slate-700">
                            <span className="font-semibold">{entry.accountCode}</span>
                            {accountNames.get(entry.accountCode) && (
                              <span className="block text-[11px] text-slate-500">{accountNames.get(entry.accountCode)}</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-slate-500">{entry.componentName ?? ''}</td>
                          <td className="px-3 py-2 text-right text-slate-700">{entry.debit ? money(entry.debit) : ''}</td>
                          <td className="px-3 py-2 text-right text-slate-700">{entry.credit ? money(entry.credit) : ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {preview?.stale && (
                <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  El asiento guardado está desincronizado. Regenéralo para aplicar los cambios.
                </p>
              )}

              {selected.status === 'pendiente' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setAction({ kind: 'create', month: selected })}
                  className="mt-5 px-3 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60"
                >
                  Generar asiento de {monthName(selected.month)}
                </button>
              )}
              {(selected.status === 'generada' || selected.status === 'desincronizado') && (
                <div className="mt-5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setAction({ kind: 'regenerate', month: selected })}
                    className="px-3 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60"
                  >
                    Regenerar asiento
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setAction({ kind: 'delete', month: selected })}
                    className="px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-60"
                  >
                    Eliminar asiento
                  </button>
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      )}

      <Modal
        open={action !== null}
        title={action?.kind === 'delete' ? 'Eliminar asiento rápido' : action?.kind === 'regenerate' ? 'Regenerar asiento rápido' : 'Generar asiento rápido'}
        onClose={() => setAction(null)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setAction(null)}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={executeAction}
              className={`px-3 py-2 text-xs font-semibold text-white rounded-lg disabled:opacity-60 ${action?.kind === 'delete' ? 'bg-red-600 hover:bg-red-700' : 'bg-indigo-600 hover:bg-indigo-700'}`}
            >
              {action?.kind === 'delete' ? 'Eliminar' : action?.kind === 'regenerate' ? 'Regenerar' : 'Generar'}
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-700">{actionText}</p>
      </Modal>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
      <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</span>
      <span className="mt-1 block text-sm font-bold text-slate-800">{value}</span>
    </div>
  );
}

function utmText(key: string, value: string): string {
  if (!key) return 'No aplica';
  if (!value) return `Falta ${key}`;
  return `${value} (${key})`;
}

function resultLabel(month: QuickJournalMonth): string {
  if (month.resultKind === 'pago') return `Pago ${money(month.resultAmount)}`;
  if (month.resultKind === 'remanente') return `Remanente ${money(month.resultAmount)}`;
  return 'Cuadrado';
}

interface MonthActionsProps {
  month: QuickJournalMonth;
  busy: boolean;
  onCreate: () => void;
  onRegenerate: () => void;
  onDelete: () => void;
}

function MonthActions({ month, busy, onCreate, onRegenerate, onDelete }: MonthActionsProps) {
  if (month.status === 'falta_utm') {
    return (
      <Link to="/system/config?tab=tributario&sub=utm" className="font-semibold text-indigo-600 hover:underline">
        Configurar UTM
      </Link>
    );
  }
  if (month.status === 'pendiente') {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={onCreate}
        className="px-2 py-1 text-xs font-semibold text-white bg-indigo-600 rounded hover:bg-indigo-700 disabled:opacity-60"
      >
        Generar
      </button>
    );
  }
  if (month.status === 'generada' || month.status === 'desincronizado') {
    return (
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          disabled={busy}
          onClick={onRegenerate}
          className="px-2 py-1 text-xs font-semibold text-indigo-600 border border-indigo-200 rounded hover:bg-indigo-50 disabled:opacity-60"
        >
          Regenerar
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onDelete}
          className="px-2 py-1 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 disabled:opacity-60"
        >
          Eliminar
        </button>
      </div>
    );
  }
  return <span className="text-slate-400">—</span>;
}
