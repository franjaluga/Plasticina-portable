import { useEffect, useState } from 'react';
import { Card, CardBody, CardHeader, ConfirmButton, Field, Modal, inputClass } from '../../components';
import { money, number } from '../../lib/format';
import {
  activeOwner,
  cashBookDocumentTypeCatalogue,
  cashBookRateLabel,
  cashBookRuleKey,
  defaultCashBookClosingRule,
  defaultCashBookManualRule,
  defaultCashBookRule,
  resolveCashBookVersion,
  sanitizeCashBookClosingRule,
  sanitizeCashBookManualRule,
  sanitizeCashBookRule,
  simulateCashBookRule,
} from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import type {
  CashBookBaseMode,
  CashBookClosingRule,
  CashBookManualRule,
  CashBookRule,
  Snapshot,
} from '../../types/api';

type PanelTab = 'ventas' | 'compras' | 'otros';

const baseLabels: Record<CashBookBaseMode, string> = {
  prorrateada: 'Prorrateada',
  pagado: 'Pagado total',
  cero: 'Base cero',
};

interface DraftRules {
  byKey: Record<string, CashBookRule>;
  manual: CashBookManualRule;
  closing: CashBookClosingRule;
}

function bpToPctText(bp: number): string {
  return String(bp / 100).replace('.', ',');
}

function pctTextToBp(text: string): number | null {
  const value = Number(String(text).trim().replace(',', '.'));
  if (!Number.isFinite(value) || value < 0 || value > 100) return null;
  const bp = Math.round(value * 100);
  return Math.abs(value * 100 - bp) < 1e-9 ? bp : null;
}

type SimulationField = 'net' | 'exempt' | 'vatRec' | 'vatNoRec' | 'plusOthTax' | 'minusOthTax' | 'paidBefore';

interface SimulationTarget {
  key: string;
  title: string;
  rule: CashBookRule;
}

function parseSimulationAmount(text: string): number {
  const trimmed = text.trim();
  if (trimmed === '') return 0;
  const normalized = /^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(trimmed)
    ? trimmed.replace(/\./g, '').replace(',', '.')
    : trimmed.replace(',', '.');
  const value = Number(normalized);
  return Number.isFinite(value) && value >= 0 ? Math.trunc(value) : 0;
}

function buildDraft(snapshot: Snapshot): DraftRules {
  const versions = snapshot.settings.cashBookRules ?? [];
  const latest = resolveCashBookVersion(versions, '9999-12');
  const byKey: Record<string, CashBookRule> = {};
  cashBookDocumentTypeCatalogue(snapshot).forEach((type) => {
    (['V', 'C'] as const).forEach((side) => {
      const key = cashBookRuleKey(type.doctype, side);
      byKey[key] = sanitizeCashBookRule(latest?.byKey?.[key] ?? null, side);
    });
  });
  Object.entries(latest?.byKey ?? {}).forEach(([key, raw]) => {
    if (byKey[key]) return;
    const side = key.endsWith(':C') ? 'C' : 'V';
    byKey[key] = sanitizeCashBookRule(raw, side);
  });
  return {
    byKey,
    manual: sanitizeCashBookManualRule(latest?.manual ?? null),
    closing: sanitizeCashBookClosingRule(latest?.closing ?? null),
  };
}

function buildDefaultDraft(snapshot: Snapshot): DraftRules {
  const byKey: Record<string, CashBookRule> = {};
  cashBookDocumentTypeCatalogue(snapshot).forEach((type) => {
    (['V', 'C'] as const).forEach((side) => {
      byKey[cashBookRuleKey(type.doctype, side)] = defaultCashBookRule(side);
    });
  });
  return {
    byKey,
    manual: defaultCashBookManualRule(),
    closing: defaultCashBookClosingRule(),
  };
}

function sameRule(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function CashBookRulesPanel() {
  const { snapshot, run, busy, flash } = useApp();
  const [draft, setDraft] = useState<DraftRules>(() => (
    snapshot
      ? buildDraft(snapshot)
      : { byKey: {}, manual: defaultCashBookManualRule(), closing: defaultCashBookClosingRule() }
  ));
  const [tab, setTab] = useState<PanelTab>('ventas');
  const [soloModificadas, setSoloModificadas] = useState(false);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [ruleDraft, setRuleDraft] = useState<CashBookRule | null>(null);
  const [manualDraft, setManualDraft] = useState<CashBookManualRule | null>(null);
  const [closingDraft, setClosingDraft] = useState<CashBookClosingRule | null>(null);
  const [tasaBText, setTasaBText] = useState(() => (
    snapshot ? bpToPctText(buildDraft(snapshot).closing.tasaBbp) : '40'
  ));
  const [tasaDText, setTasaDText] = useState(() => (
    snapshot ? bpToPctText(buildDraft(snapshot).closing.tasaDbp) : '10'
  ));
  const [simulationTarget, setSimulationTarget] = useState<SimulationTarget | null>(null);
  const [simulationAmounts, setSimulationAmounts] = useState<Record<SimulationField, string>>({
    net: '100000', exempt: '0', vatRec: '19000', vatNoRec: '0',
    plusOthTax: '5000', minusOthTax: '0', paidBefore: '0',
  });
  const [simulationPaidNow, setSimulationPaidNow] = useState('');
  const [simulationOtherAsExpense, setSimulationOtherAsExpense] = useState(true);

  useEffect(() => {
    if (!snapshot) return undefined;
    const dirtyNow = !sameRule(draft, buildDraft(snapshot));
    if (!dirtyNow) return undefined;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [snapshot, draft]);

  if (!snapshot) return null;
  const owner = activeOwner(snapshot);
  if (!owner) return null;

  const seed = buildDraft(snapshot);
  const current: DraftRules = draft;
  const catalogue = cashBookDocumentTypeCatalogue(snapshot);
  const dirty = !sameRule(current, seed);

  const modifiedForSide = (side: 'V' | 'C') => catalogue.filter((type) => {
    const key = cashBookRuleKey(type.doctype, side);
    return !sameRule(current.byKey[key], seed.byKey[key]);
  }).length;
  const manualModified = !sameRule(current.manual, seed.manual);
  const closingModified = !sameRule(current.closing, seed.closing);
  const modifiedCount = modifiedForSide('V') + modifiedForSide('C')
    + (manualModified ? 1 : 0) + (closingModified ? 1 : 0);

  const tabs: Array<{ id: PanelTab; label: string; count: number }> = [
    { id: 'ventas', label: 'Ventas', count: modifiedForSide('V') },
    { id: 'compras', label: 'Compras', count: modifiedForSide('C') },
    {
      id: 'otros',
      label: 'Otros',
      count: (manualModified ? 1 : 0) + (closingModified ? 1 : 0),
    },
  ];

  const updateRule = (key: string, rule: CashBookRule) => {
    setDraft({ ...current, byKey: { ...current.byKey, [key]: rule } });
  };

  const editingAny = editingKey !== null;

  const simNet = parseSimulationAmount(simulationAmounts.net);
  const simExempt = parseSimulationAmount(simulationAmounts.exempt);
  const simVatRec = parseSimulationAmount(simulationAmounts.vatRec);
  const simVatNoRec = parseSimulationAmount(simulationAmounts.vatNoRec);
  const simPlusOthTax = parseSimulationAmount(simulationAmounts.plusOthTax);
  const simMinusOthTax = parseSimulationAmount(simulationAmounts.minusOthTax);
  const simPaidBefore = parseSimulationAmount(simulationAmounts.paidBefore);
  const simPreliminaryTotal = simNet + simExempt + simVatRec + simVatNoRec + simPlusOthTax - simMinusOthTax;
  const simPaidNow = simulationPaidNow.trim() === ''
    ? Math.max(0, simPreliminaryTotal)
    : parseSimulationAmount(simulationPaidNow);
  const simulation = simulationTarget
    ? simulateCashBookRule(simulationTarget.rule, {
      net: simNet,
      exempt: simExempt,
      vatRec: simVatRec,
      vatNoRec: simVatNoRec,
      plusOthTax: simPlusOthTax,
      minusOthTax: simMinusOthTax,
      paidNow: simPaidNow,
      paidBefore: simPaidBefore,
      otherTaxAsExpense: simulationOtherAsExpense,
    })
    : null;
  const simFields: Array<{ key: SimulationField; label: string }> = [
    { key: 'net', label: 'Monto neto' },
    { key: 'exempt', label: 'Monto exento' },
    { key: 'vatRec', label: 'IVA recuperable' },
    { key: 'vatNoRec', label: 'IVA no recuperable' },
    { key: 'plusOthTax', label: 'Otros impuestos (+)' },
    { key: 'minusOthTax', label: 'Impuestos retenidos (−)' },
    { key: 'paidBefore', label: 'Pagado antes de este movimiento' },
  ];

  const focusEditButton = (key: string) => {
    window.requestAnimationFrame(() => {
      document.getElementById(`editar-regla-${key}`)?.focus({ preventScroll: true });
    });
  };

  const openRule = (key: string, side: 'V' | 'C') => {
    if (editingAny) {
      flash('error', 'Primero guarda o cancela la regla en edición.');
      return;
    }
    setRuleDraft(current.byKey[key] ?? defaultCashBookRule(side));
    setEditingKey(key);
  };

  const openSimulation = (key: string, title: string, rule: CashBookRule) => {
    setSimulationTarget({ key, title, rule: { ...rule } });
  };

  const cancelEditing = () => {
    const key = editingKey;
    setEditingKey(null);
    setRuleDraft(null);
    setManualDraft(null);
    setClosingDraft(null);
    if (key) focusEditButton(key);
  };

  const commitRule = () => {
    if (!editingKey || !ruleDraft) return;
    if (ruleDraft.glosa.trim() === '') {
      flash('error', 'La glosa no puede quedar vacía.');
      return;
    }
    const key = editingKey;
    updateRule(key, { ...ruleDraft, glosa: ruleDraft.glosa.trim() });
    setEditingKey(null);
    setRuleDraft(null);
    focusEditButton(key);
  };

  const openManualRule = () => {
    if (editingAny) {
      flash('error', 'Primero guarda o cancela la regla en edición.');
      return;
    }
    setManualDraft(current.manual);
    setEditingKey('manual');
  };

  const commitManualRule = () => {
    if (!manualDraft) return;
    if (manualDraft.glosaFallback.trim() === '') {
      flash('error', 'La glosa alternativa no puede quedar vacía.');
      return;
    }
    setDraft({
      ...current,
      manual: { ...manualDraft, glosaFallback: manualDraft.glosaFallback.trim() },
    });
    setEditingKey(null);
    setManualDraft(null);
    focusEditButton('manual');
  };

  const openClosingRule = () => {
    if (editingAny) {
      flash('error', 'Primero guarda o cancela la regla en edición.');
      return;
    }
    setClosingDraft(current.closing);
    setTasaBText(bpToPctText(current.closing.tasaBbp));
    setTasaDText(bpToPctText(current.closing.tasaDbp));
    setEditingKey('cierre');
  };

  const commitClosingRule = () => {
    if (!closingDraft) return;
    const tasaBbp = pctTextToBp(tasaBText);
    const tasaDbp = pctTextToBp(tasaDText);
    if (tasaBbp === null || tasaDbp === null) {
      flash('error', 'Las tasas deben ser porcentajes entre 0 y 100.');
      return;
    }
    setDraft({ ...current, closing: { ...closingDraft, tasaBbp, tasaDbp } });
    setEditingKey(null);
    setClosingDraft(null);
    focusEditButton('cierre');
  };

  const discard = () => {
    setDraft(seed);
    setTasaBText(bpToPctText(seed.closing.tasaBbp));
    setTasaDText(bpToPctText(seed.closing.tasaDbp));
  };

  const restoreDefaults = () => {
    const defaults = buildDefaultDraft(snapshot);
    setDraft(defaults);
    setTasaBText(bpToPctText(defaults.closing.tasaBbp));
    setTasaDText(bpToPctText(defaults.closing.tasaDbp));
    flash('success', 'Valores actuales restaurados en el borrador. Guarda para aplicarlos.');
  };

  const save = () => {
    const invalid = Object.entries(current.byKey).find(([, rule]) => rule.glosa.trim() === '');
    if (invalid) {
      flash('error', `La regla ${invalid[0]} debe tener una glosa.`);
      setConfirmSaveOpen(false);
      return;
    }
    if (current.manual.glosaFallback.trim() === '') {
      flash('error', 'La regla de asientos manuales debe tener una glosa alternativa.');
      setConfirmSaveOpen(false);
      setTab('otros');
      return;
    }
    setConfirmSaveOpen(false);
    void run('setCashBookRules', {
      recalcular: true,
      byKey: current.byKey,
      manual: current.manual,
      closing: current.closing,
    })
      .then(() => {
        flash('success', 'Reglas del 14D guardadas y aplicadas a todo el histórico, incluidos los años cerrados.');
      })
      .catch(() => {});
  };

  const renderDocumentRows = (side: 'V' | 'C') => {
    const sideLabel = side === 'V' ? 'Ventas' : 'Compras';
    const rows = catalogue
      .map((type) => {
        const key = cashBookRuleKey(type.doctype, side);
        const rule = current.byKey[key] ?? defaultCashBookRule(side);
        const modified = !sameRule(rule, seed.byKey[key]);
        const differsFromDefault = !sameRule(rule, defaultCashBookRule(side));
        return { type, key, rule, modified, differsFromDefault };
      })
      .filter((row) => !soloModificadas || row.modified);

    if (rows.length === 0) {
      return (
        <tr>
          <td colSpan={8} className="px-3 py-3 text-slate-500">
            {soloModificadas ? 'Sin reglas modificadas en este lado.' : 'No hay tipos de documento configurados.'}
          </td>
        </tr>
      );
    }

    return rows.map(({ type, key, rule, modified, differsFromDefault }) => {
      const title = `${type.doctype} ${sideLabel}`;
      const isEditing = editingKey === key;
      const shown = isEditing && ruleDraft ? ruleDraft : rule;
      const mismatch = (shown.sentido === 'ingreso' && shown.tipoOperacion === 2)
        || (shown.sentido === 'egreso' && shown.tipoOperacion === 1);
      return (
        <tr key={key} className={`border-b border-slate-100 ${modified ? 'bg-indigo-50' : ''}`}>
          <td className="px-3 py-2 font-semibold text-slate-800">
            {type.doctype} · {type.name}
            {modified && (
              <span className="ml-2 rounded-lg border border-indigo-200 bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-700">
                Modificada
              </span>
            )}
          </td>
          <td className="px-3 py-2">
            {isEditing ? (
              <input
                type="checkbox"
                aria-label={`${title}: incluir en el 14D`}
                checked={shown.incluir}
                onChange={(event) => setRuleDraft({ ...shown, incluir: event.currentTarget.checked })}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
            ) : (
              <span className="font-semibold text-slate-800">{rule.incluir ? 'Sí' : 'No'}</span>
            )}
          </td>
          <td className="px-3 py-2">
            {isEditing ? (
              <>
                <select
                  aria-label={`Sentido ${title}`}
                  className={inputClass}
                  value={shown.sentido}
                  onChange={(event) => setRuleDraft({ ...shown, sentido: event.currentTarget.value as CashBookRule['sentido'] })}
                >
                  <option value="ingreso">Ingreso (+)</option>
                  <option value="egreso">Egreso (−)</option>
                </select>
                <select
                  aria-label={`Tipo de operación ${title}`}
                  className={`${inputClass} mt-1`}
                  value={shown.tipoOperacion}
                  onChange={(event) => setRuleDraft({ ...shown, tipoOperacion: Number(event.currentTarget.value) as 1 | 2 })}
                >
                  <option value={1}>Op. 1 · Ingreso</option>
                  <option value={2}>Op. 2 · Egreso</option>
                </select>
              </>
            ) : (
              <span className="text-slate-800">
                {rule.sentido === 'ingreso' ? 'Ingreso (+)' : 'Egreso (−)'} / Op. {rule.tipoOperacion}
              </span>
            )}
            {mismatch && (
              <span className="mt-1 block text-[10px] font-semibold text-amber-700">Sentido y operación no coinciden</span>
            )}
          </td>
          <td className="px-3 py-2">
            {isEditing ? (
              <select
                aria-label={`Registro ${title}`}
                className={inputClass}
                value={shown.registro}
                onChange={(event) => setRuleDraft({ ...shown, registro: event.currentTarget.value as CashBookRule['registro'] })}
              >
                <option value="RV">RV</option>
                <option value="RC">RC</option>
              </select>
            ) : (
              <span className="text-slate-800">{rule.registro}</span>
            )}
          </td>
          <td className="px-3 py-2">
            {isEditing ? (
              <select
                aria-label={`Base imponible ${title}`}
                className={inputClass}
                value={shown.baseMode}
                onChange={(event) => setRuleDraft({ ...shown, baseMode: event.currentTarget.value as CashBookBaseMode })}
              >
                <option value="prorrateada">{baseLabels.prorrateada}</option>
                <option value="pagado">{baseLabels.pagado}</option>
                <option value="cero">{baseLabels.cero}</option>
              </select>
            ) : (
              <span className="text-slate-800">{baseLabels[rule.baseMode]}</span>
            )}
          </td>
          <td className="px-3 py-2" colSpan={2}>
            {isEditing ? (
              <input
                type="text"
                aria-label={`Glosa ${title}`}
                value={shown.glosa}
                maxLength={120}
                className={inputClass}
                onChange={(event) => setRuleDraft({ ...shown, glosa: event.currentTarget.value })}
              />
            ) : (
              <span className="block truncate text-slate-800" title={rule.glosa}>{rule.glosa}</span>
            )}
          </td>
          <td className="px-3 py-2 text-right">
            {isEditing ? (
              <span className="inline-flex gap-1 whitespace-nowrap">
                <button
                  type="button"
                  aria-label={`Guardar regla ${title}`}
                  onClick={commitRule}
                  className="rounded-lg bg-indigo-600 px-2.5 py-1.5 font-semibold text-white hover:bg-indigo-700"
                >
                  Guardar
                </button>
                <button
                  type="button"
                  aria-label={`Probar regla ${title}`}
                  onClick={() => openSimulation(key, title, shown)}
                  className="rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  Probar
                </button>
                <button
                  type="button"
                  aria-label={`Cancelar regla ${title}`}
                  onClick={cancelEditing}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
              </span>
            ) : (
              <span className="inline-flex gap-1 whitespace-nowrap">
                <button
                  type="button"
                  id={`editar-regla-${key}`}
                  aria-label={`Editar regla ${title}`}
                  disabled={editingAny || busy}
                  title={editingAny ? 'Primero guarda o cancela la regla en edición.' : undefined}
                  onClick={() => openRule(key, side)}
                  className="rounded-lg bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-60"
                >
                  Editar regla
                </button>
                <button
                  type="button"
                  aria-label={`Probar regla ${title}`}
                  disabled={busy || editingAny}
                  title={editingAny ? 'Primero guarda o cancela la regla en edición.' : undefined}
                  onClick={() => openSimulation(key, title, rule)}
                  className="rounded-lg bg-indigo-50 px-2.5 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60"
                >
                  Probar
                </button>
                {differsFromDefault && (
                  <button
                    type="button"
                    aria-label={`Restaurar regla ${title}`}
                    title="Restaurar regla al valor del sistema"
                    disabled={editingAny || busy}
                    onClick={() => updateRule(key, defaultCashBookRule(side))}
                    className="rounded-lg bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-60"
                  >
                    ↺
                  </button>
                )}
              </span>
            )}
          </td>
        </tr>
      );
    });
  };

  const renderDocumentTable = (side: 'V' | 'C') => (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <caption className="hidden">Reglas de documentos de {side === 'V' ? 'ventas' : 'compras'} en el Libro de Caja 14D</caption>
        <thead>
          <tr className="border-b border-slate-200 text-slate-500">
            <th scope="col" className="px-3 py-2 font-semibold">Documento</th>
            <th scope="col" className="px-3 py-2 font-semibold">Incluye</th>
            <th scope="col" className="px-3 py-2 font-semibold">Sentido / Op.</th>
            <th scope="col" className="px-3 py-2 font-semibold">Registro</th>
            <th scope="col" className="px-3 py-2 font-semibold">Base</th>
            <th scope="col" className="px-3 py-2 font-semibold" colSpan={2}>Glosa</th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">Acción</th>
          </tr>
        </thead>
        <tbody>{renderDocumentRows(side)}</tbody>
      </table>
    </div>
  );

  return (
    <>
      <Card className="mt-6">
        <CardHeader title="Reglas del Libro de Caja 14D" />
        <CardBody className="p-0">
          <p className="px-4 py-3 text-xs text-slate-500">
            Comportamiento de cada tipo de documento en el reporte 14D. Parte con las reglas actuales del sistema;
            al guardar se aplican a todo el histórico, incluidos los años ya cerrados.
          </p>

          <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 border-t border-b border-slate-200 bg-white px-4 py-3 shadow-sm">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-semibold text-slate-700">
                {modifiedCount === 0
                  ? 'Sin cambios'
                  : `${modifiedCount} ${modifiedCount === 1 ? 'regla modificada' : 'reglas modificadas'}`}
              </span>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  aria-label="Solo modificadas"
                  disabled={editingAny}
                  checked={soloModificadas}
                  onChange={(event) => setSoloModificadas(event.currentTarget.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 disabled:opacity-60"
                />
                Solo modificadas
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <ConfirmButton
                message="¿Restaurar en el borrador los valores actuales del sistema? Deberás guardar para aplicarlos."
                onConfirm={restoreDefaults}
                disabled={busy || editingAny}
                className="px-3 py-2"
              >
                Restaurar valores actuales
              </ConfirmButton>
              {dirty && (
                <button
                  type="button"
                  onClick={discard}
                  disabled={busy || editingAny}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  Descartar cambios
                </button>
              )}
              <button
                type="button"
                onClick={() => setConfirmSaveOpen(true)}
                disabled={!dirty || busy || editingAny}
                title={editingAny
                  ? 'Primero guarda o cancela la regla en edición.'
                  : (dirty ? undefined : 'Modifica alguna regla para poder guardar.')}
                className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                Guardar reglas
              </button>
            </div>
          </div>

          <div role="tablist" aria-label="Lado de las reglas del 14D" className="flex gap-2 px-4 pt-3">
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                disabled={editingAny}
                title={editingAny ? 'Primero guarda o cancela la regla en edición.' : undefined}
                onClick={() => setTab(item.id)}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  tab === item.id
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {item.label}
                {item.count > 0 && (
                  <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    tab === item.id ? 'bg-white text-indigo-700' : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                  }`}>
                    {item.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div role="tabpanel" className="p-4 pt-3">
            {tab === 'ventas' && renderDocumentTable('V')}
            {tab === 'compras' && renderDocumentTable('C')}
            {tab === 'otros' && (
              <div className="space-y-4">
                {(!soloModificadas || manualModified || editingKey === 'manual') && (
                  <div className={`rounded-lg border p-3 ${manualModified ? 'border-indigo-200 bg-indigo-50' : 'border-slate-200'}`}>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-800">
                        Asientos manuales
                        {manualModified && (
                          <span className="ml-2 rounded-lg border border-indigo-200 bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-700">Modificada</span>
                        )}
                      </h3>
                      {editingKey === 'manual' ? (
                        <span className="inline-flex gap-1">
                          <button
                            type="button"
                            aria-label="Guardar regla asientos manuales"
                            onClick={commitManualRule}
                            className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                          >
                            Guardar regla
                          </button>
                          <button
                            type="button"
                            aria-label="Cancelar regla asientos manuales"
                            onClick={cancelEditing}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Cancelar
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          id="editar-regla-manual"
                          aria-label="Editar regla asientos manuales"
                          disabled={editingAny || busy}
                          title={editingAny ? 'Primero guarda o cancela la regla en edición.' : undefined}
                          onClick={openManualRule}
                          className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-60"
                        >
                          Editar regla
                        </button>
                      )}
                    </div>
                    {editingKey === 'manual' && manualDraft ? (
                      <div>
                        <label className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-700">
                          <input
                            type="checkbox"
                            aria-label="Asientos manuales: incluir en el 14D"
                            checked={manualDraft.incluir}
                            onChange={(event) => setManualDraft({ ...manualDraft, incluir: event.currentTarget.checked })}
                            className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                          />
                          Incluir asientos manuales en el 14D
                        </label>
                        <label className="mb-3 flex items-center gap-2 text-xs font-semibold text-slate-700">
                          <input
                            type="checkbox"
                            aria-label="Asientos manuales: exigir base imponible"
                            checked={manualDraft.exigirBase}
                            onChange={(event) => setManualDraft({ ...manualDraft, exigirBase: event.currentTarget.checked })}
                            className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                          />
                          Exigir base imponible definida para exportar (bloquea si falta)
                        </label>
                        <Field label="Glosa cuando el asiento no tiene descripción" htmlFor="regla-manual-glosa">
                          <input
                            id="regla-manual-glosa"
                            type="text"
                            aria-label="Glosa alternativa de asientos manuales"
                            value={manualDraft.glosaFallback}
                            maxLength={120}
                            className={inputClass}
                            onChange={(event) => setManualDraft({ ...manualDraft, glosaFallback: event.currentTarget.value })}
                          />
                        </Field>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-700">
                        Incluye: <strong>{current.manual.incluir ? 'Sí' : 'No'}</strong>
                        {' · '}Base obligatoria: <strong>{current.manual.exigirBase ? 'Sí' : 'No'}</strong>
                        {' · '}Glosa: <span title={current.manual.glosaFallback}>{current.manual.glosaFallback}</span>
                      </p>
                    )}
                  </div>
                )}
                {(!soloModificadas || closingModified || editingKey === 'cierre') && (
                  <div className={`rounded-lg border p-3 ${closingModified ? 'border-indigo-200 bg-indigo-50' : 'border-slate-200'}`}>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-800">
                        Ajustes al cierre (art. 21)
                        {closingModified && (
                          <span className="ml-2 rounded-lg border border-indigo-200 bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-700">Modificada</span>
                        )}
                      </h3>
                      {editingKey === 'cierre' ? (
                        <span className="inline-flex gap-1">
                          <button
                            type="button"
                            aria-label="Guardar regla ajustes al cierre"
                            onClick={commitClosingRule}
                            className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                          >
                            Guardar regla
                          </button>
                          <button
                            type="button"
                            aria-label="Cancelar regla ajustes al cierre"
                            onClick={cancelEditing}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Cancelar
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          id="editar-regla-cierre"
                          aria-label="Editar regla ajustes al cierre"
                          disabled={editingAny || busy}
                          title={editingAny ? 'Primero guarda o cancela la regla en edición.' : undefined}
                          onClick={openClosingRule}
                          className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-indigo-50 hover:text-indigo-600 disabled:opacity-60"
                        >
                          Editar regla
                        </button>
                      )}
                    </div>
                    {editingKey !== 'cierre' ? (
                      <p className="text-xs text-slate-700">
                        a/c <strong>{current.closing.incluirAC ? 'Sí' : 'No'}</strong>
                        {' · '}b <strong>{current.closing.incluirB ? 'Sí' : 'No'}</strong> ({cashBookRateLabel(current.closing.tasaBbp)}%)
                        {' · '}d <strong>{current.closing.incluirD ? 'Sí' : 'No'}</strong> ({cashBookRateLabel(current.closing.tasaDbp)}%)
                      </p>
                    ) : closingDraft ? (<>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          aria-label="Ajustes al cierre: incluir tipos a y c"
                          checked={closingDraft.incluirAC}
                          onChange={(event) => setClosingDraft({ ...closingDraft, incluirAC: event.currentTarget.checked })}
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                        />
                        Incluir tipos a y c (reposición)
                      </label>
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          aria-label="Ajustes al cierre: incluir tipo b"
                          checked={closingDraft.incluirB}
                          onChange={(event) => setClosingDraft({ ...closingDraft, incluirB: event.currentTarget.checked })}
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                        />
                        Incluir tipo b (base afecto, {cashBookRateLabel(closingDraft.tasaBbp)}%)
                      </label>
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          aria-label="Ajustes al cierre: incluir tipo d"
                          checked={closingDraft.incluirD}
                          onChange={(event) => setClosingDraft({ ...closingDraft, incluirD: event.currentTarget.checked })}
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                        />
                        Incluir tipo d (inciso tercero, {cashBookRateLabel(closingDraft.tasaDbp)}%)
                      </label>
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <Field label="Tasa impuesto adicional tipo b (%)" htmlFor="regla-cierre-tasa-b">
                        <input
                          id="regla-cierre-tasa-b"
                          type="text"
                          inputMode="decimal"
                          aria-label="Tasa impuesto adicional tipo b"
                          value={tasaBText}
                          className={inputClass}
                          onChange={(event) => {
                            const text = event.currentTarget.value;
                            setTasaBText(text);
                            const bp = pctTextToBp(text);
                            if (bp !== null) setClosingDraft({ ...closingDraft, tasaBbp: bp });
                          }}
                        />
                      </Field>
                      <Field label="Tasa débito especial tipo d (%)" htmlFor="regla-cierre-tasa-d">
                        <input
                          id="regla-cierre-tasa-d"
                          type="text"
                          inputMode="decimal"
                          aria-label="Tasa débito especial tipo d"
                          value={tasaDText}
                          className={inputClass}
                          onChange={(event) => {
                            const text = event.currentTarget.value;
                            setTasaDText(text);
                            const bp = pctTextToBp(text);
                            if (bp !== null) setClosingDraft({ ...closingDraft, tasaDbp: bp });
                          }}
                        />
                      </Field>
                    </div>
                    </>) : null}
                  </div>
                )}
                {soloModificadas && !manualModified && !closingModified && (
                  <p className="text-xs text-slate-500">Sin reglas modificadas en Manual y cierre.</p>
                )}
              </div>
            )}
          </div>
        </CardBody>
      </Card>

      <Modal
        open={simulationTarget !== null}
        onClose={() => setSimulationTarget(null)}
        className="simulation-modal-panel"
        bodyClassName="p-6 simulation-modal-body"
        title={simulationTarget ? `Probar regla ${simulationTarget.title}` : ''}
        footer={(
          <button
            type="button"
            onClick={() => setSimulationTarget(null)}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            Cerrar
          </button>
        )}
      >
        {simulationTarget && simulation && (
          <div className="space-y-4">
            <p className="text-xs text-slate-600">
              Simula cómo quedaría un documento bajo esta regla, sin guardar ningún cambio.
              {' · '}Incluye: <strong>{simulationTarget.rule.incluir ? 'Sí' : 'No'}</strong>
              {' · '}{simulationTarget.rule.sentido === 'ingreso' ? 'Ingreso (+)' : 'Egreso (−)'} / Op. {simulationTarget.rule.tipoOperacion}
              {' · '}Registro {simulationTarget.rule.registro}
              {' · '}Base: <strong>{baseLabels[simulationTarget.rule.baseMode]}</strong>
              {' · '}Glosa: <span title={simulationTarget.rule.glosa}>{simulationTarget.rule.glosa}</span>
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {simFields.map((field) => (
                <Field key={field.key} label={field.label} htmlFor={`sim-${field.key}`}>
                  <input
                    id={`sim-${field.key}`}
                    type="text"
                    inputMode="numeric"
                    aria-label={`Probar regla ${simulationTarget.title}: ${field.label.toLowerCase()}`}
                    value={simulationAmounts[field.key]}
                    className={`${inputClass} text-right font-mono`}
                    onChange={(event) => setSimulationAmounts({
                      ...simulationAmounts,
                      [field.key]: event.currentTarget.value,
                    })}
                  />
                </Field>
              ))}
              <Field
                label="Pagado en este movimiento"
                htmlFor="sim-paidNow"
                hint="Déjalo vacío para pagar el total completo del documento."
              >
                <input
                  id="sim-paidNow"
                  type="text"
                  inputMode="numeric"
                  aria-label={`Probar regla ${simulationTarget.title}: pagado en este movimiento`}
                  placeholder={money(Math.max(0, simPreliminaryTotal))}
                  value={simulationPaidNow}
                  className={`${inputClass} text-right font-mono`}
                  onChange={(event) => setSimulationPaidNow(event.currentTarget.value)}
                />
              </Field>
            </div>
            <div>
              <p className="mb-2 text-xs font-bold text-gray-700">
                Contabilización de los otros impuestos (+)
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <label
                  htmlFor="sim-otro-gasto"
                  className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-xs ${
                    simulationOtherAsExpense ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200'
                  }`}
                >
                  <input
                    id="sim-otro-gasto"
                    type="radio"
                    name="simOtroImpuestoDestino"
                    checked={simulationOtherAsExpense}
                    onChange={() => setSimulationOtherAsExpense(true)}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="font-semibold text-slate-800">A gasto (pérdida)</span>
                    <span className="mt-0.5 block text-slate-500">
                      Entra a la base prorrateada, topado por el resto del total sobre el neto y el exento.
                    </span>
                  </span>
                </label>
                <label
                  htmlFor="sim-otro-activo"
                  className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-xs ${
                    !simulationOtherAsExpense ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200'
                  }`}
                >
                  <input
                    id="sim-otro-activo"
                    type="radio"
                    name="simOtroImpuestoDestino"
                    checked={!simulationOtherAsExpense}
                    onChange={() => setSimulationOtherAsExpense(false)}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="font-semibold text-slate-800">A activo</span>
                    <span className="mt-0.5 block text-slate-500">
                      No entra a la base prorrateada; queda fuera del efecto en la base imponible.
                    </span>
                  </span>
                </label>
              </div>
            </div>
            {simulation.total <= 0 && (
              <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                Revisa los montos: el total del documento debe ser mayor que cero.
              </p>
            )}
            {simulation.paidAccumulated > simulation.total && simulation.total > 0 && (
              <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                El pago acumulado ({money(simulation.paidAccumulated)}) supera el total del documento
                ({money(simulation.total)}). El prorrateo se calcula sobre el acumulado sin tope, igual que en el 14D real.
              </p>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 px-3 py-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Total documento</p>
                <p className="mt-1 font-mono text-sm font-bold text-slate-900">{money(simulation.total)}</p>
              </div>
              <div className="rounded-lg border border-slate-200 px-3 py-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Otro impuesto a gasto efectivo</p>
                <p className="mt-1 font-mono text-sm font-bold text-slate-900">{money(simulation.otherTaxExpense)}</p>
              </div>
              <div className="rounded-lg border border-slate-200 px-3 py-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Base del documento (prorrateable)</p>
                <p className="mt-1 font-mono text-sm font-bold text-slate-900">{money(simulation.proratableBase)}</p>
              </div>
              <div className="rounded-lg border border-slate-200 px-3 py-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Avance de pago</p>
                <p className="mt-1 font-mono text-sm font-bold text-slate-900">
                  {number(simulation.percentBefore, 1)}% → {number(simulation.percentAccumulated, 1)}%
                </p>
              </div>
              <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-600">Monto Total Flujo</p>
                <p className={`mt-1 font-mono text-sm font-bold ${simulation.flowTotal < 0 ? 'text-red-600' : 'text-slate-900'}`}>
                  {money(simulation.flowTotal)}
                </p>
              </div>
              <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-600">Base imponible de este movimiento</p>
                <p className={`mt-1 font-mono text-sm font-bold ${simulation.taxBase < 0 ? 'text-red-600' : 'text-slate-900'}`}>
                  {money(simulation.taxBase)}
                </p>
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="mb-2 text-xs font-bold text-slate-700">Cómo se calcula</p>
              <ol className="list-decimal space-y-1 pl-5 text-xs text-slate-600">
                <li>
                  Total: {money(simNet)} + {money(simExempt)} + {money(simVatRec)} + {money(simVatNoRec)}
                  {' + '}{money(simPlusOthTax)} − {money(simMinusOthTax)} = {money(simulation.total)}
                </li>
                <li>
                  Base prorrateable: neto + exento + otro impuesto a gasto ({money(simulation.otherTaxExpense)})
                  {' = '}{money(simulation.proratableBase)}
                  {simulationOtherAsExpense ? '' : ' (a activo: no suma)'}
                </li>
                {!simulationTarget.rule.incluir && (
                  <li>La regla excluye este documento: no genera movimiento en el 14D.</li>
                )}
                {simulationTarget.rule.incluir && simulationTarget.rule.baseMode === 'prorrateada' && (
                  <li>
                    Prorrateo: round({money(simulation.proratableBase)} × {money(simulation.paidAccumulated)} / {money(simulation.total)})
                    {' − '}round({money(simulation.proratableBase)} × {money(simPaidBefore)} / {money(simulation.total)})
                    {' = '}{money(simulation.taxBaseUnsigned)}
                  </li>
                )}
                {simulationTarget.rule.incluir && simulationTarget.rule.baseMode === 'pagado' && (
                  <li>
                    Base imponible: el monto pagado en este movimiento ({money(simPaidNow)}) con signo según el sentido.
                  </li>
                )}
                {simulationTarget.rule.incluir && simulationTarget.rule.baseMode === 'cero' && (
                  <li>Base imponible: $0 por la modalidad «Base cero», aunque el pago sí genera flujo.</li>
                )}
                <li>
                  Flujo {money(simPaidNow)} y base {money(simulation.taxBaseUnsigned)} con signo{' '}
                  {simulationTarget.rule.sentido === 'ingreso' ? 'positivo (ingreso)' : 'negativo (egreso)'}.
                </li>
              </ol>
              <p className="mt-2 text-xs text-slate-500">
                El IVA recuperable y no recuperable no forman parte de la base: solo influyen en el
                total usado para prorratear. Los impuestos retenidos reducen ese total.
              </p>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={confirmSaveOpen}
        onClose={() => setConfirmSaveOpen(false)}
        title="Guardar reglas del 14D"
        footer={(
          <>
            <button
              type="button"
              onClick={() => setConfirmSaveOpen(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={save}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              Sí, recalcular y guardar
            </button>
          </>
        )}
      >
        <p className="text-xs leading-relaxed text-slate-600">
          Las reglas se aplicarán a todo el histórico del Libro de Caja 14D, incluidos los meses y años
          ya cerrados o exportados antes.
        </p>
      </Modal>
    </>
  );
}
