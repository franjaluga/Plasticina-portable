import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { today } from '../../lib/format';
import { builtinTemplateByKey, missingTemplateAccounts } from '../../lib/journalTemplates';
import { accountsFor, activeOwner } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import { ManualJournalForm, manualDateParts, nextManualLineKey } from './ManualJournalForm';
import type { ManualJournalLine } from './ManualJournalForm';

export function ManualJournalCreatePage() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const shortcutState = (location.state as {
    shortcutId?: number;
    builtinTemplate?: string;
    amount?: number;
  } | null) ?? null;
  const shortcutId = typeof shortcutState?.shortcutId === 'number' ? shortcutState.shortcutId : null;
  const builtinKey = typeof shortcutState?.builtinTemplate === 'string' ? shortcutState.builtinTemplate : null;
  const shortcutAmount = typeof shortcutState?.amount === 'number' ? shortcutState.amount : 0;
  const appliedShortcutRef = useRef<string | null>(null);
  const [dateValue, setDateValue] = useState(today());
  const [month, setMonth] = useState(() => manualDateParts(today()).month);
  const [year, setYear] = useState(() => manualDateParts(today()).year);
  const [description, setDescription] = useState('');
  const [lines, setLines] = useState<ManualJournalLine[]>(() => [
    { key: nextManualLineKey(), accountCode: '', componentName: 'custom', debit: 0, credit: 0 },
    { key: nextManualLineKey(), accountCode: '', componentName: 'custom', debit: 0, credit: 0 },
  ]);

  useEffect(() => {
    const queryDate = searchParams.get('date');
    if (!queryDate) return;
    setDateValue(queryDate);
    const parts = manualDateParts(queryDate);
    setMonth(parts.month);
    setYear(parts.year);
  }, [searchParams]);

  useEffect(() => {
    if (shortcutId === null) return;
    const token = `${shortcutId}:${shortcutAmount}`;
    if (appliedShortcutRef.current === token) return;
    appliedShortcutRef.current = token;
    void run('applyJournalShortcut', { id: shortcutId, amount: shortcutAmount })
      .then((result) => {
        setDescription(result.description);
        setLines(result.entries.map((entry) => ({
          key: nextManualLineKey(),
          accountCode: entry.accountCode,
          componentName: 'custom',
          debit: entry.debit,
          credit: entry.credit,
        })));
      })
      .catch(() => {});
  }, [shortcutId, shortcutAmount]);

  useEffect(() => {
    if (builtinKey === null || !snapshot) return;
    const token = `builtin:${builtinKey}:${shortcutAmount}`;
    if (appliedShortcutRef.current === token) return;
    appliedShortcutRef.current = token;
    const template = builtinTemplateByKey(builtinKey);
    if (!template) return;
    const missing = missingTemplateAccounts(template, accountsFor(snapshot));
    if (missing.length > 0) {
      flash('error', `Te falta ${missing.length === 1 ? 'la cuenta' : 'las cuentas'} ${missing.join(', ')} en esta empresa.`);
      return;
    }
    setDescription(template.glosa);
    setLines(template.items.map((item) => ({
      key: nextManualLineKey(),
      accountCode: item.accountCode,
      componentName: 'custom',
      debit: item.side === 'debit' ? shortcutAmount : 0,
      credit: item.side === 'credit' ? shortcutAmount : 0,
    })));
  }, [builtinKey, shortcutAmount, snapshot]);

  if (!snapshot) return <p className="p-8 text-sm text-slate-500">Cargando…</p>;

  const accounts = accountsFor(snapshot);
  const owner = activeOwner(snapshot);
  const proposedEntryNumber = owner
    ? snapshot.journals
        .filter((journal) => journal.ownerId === owner.id && journal.year === year)
        .reduce((max, journal) => Math.max(max, journal.entryNumber), 0) + 1
    : 0;
  const lastEntryNumber = proposedEntryNumber > 1 ? proposedEntryNumber - 1 : 0;
  const entryNumberHelp = proposedEntryNumber > 0
    ? `${lastEntryNumber > 0 ? `Último asiento N° ${lastEntryNumber} · ` : 'Sin asientos registrados · '}Próximo N° ${proposedEntryNumber}\nEl número definitivo se asigna al guardar; si otro asiento se registra primero, se recalculará automáticamente.`
    : 'Seleccione una empresa activa para ver el número propuesto.';
  const totalDebit = lines.reduce((sum, line) => sum + line.debit, 0);
  const totalCredit = lines.reduce((sum, line) => sum + line.credit, 0);
  const balanced = totalDebit > 0 && totalDebit === totalCredit;

  const applyDate = (value: string) => {
    setDateValue(value);
    const parts = manualDateParts(value);
    setMonth(parts.month);
    setYear(parts.year);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const entries = lines
      .filter((line) => line.accountCode.trim() !== '' || line.debit !== 0 || line.credit !== 0)
      .map((line) => ({
        key: line.key,
        accountCode: line.accountCode,
        componentName: line.componentName,
        debit: line.debit,
        credit: line.credit,
      }));
    if (entries.length < 2) {
      flash('error', 'El asiento debe tener al menos dos líneas.');
      return;
    }
    if (entries.some((line) => !line.accountCode.trim())) {
      flash('error', 'Cada línea con monto debe tener una cuenta contable.');
      return;
    }
    if (!balanced) {
      flash('error', 'El asiento debe estar cuadrado antes de guardar.');
      return;
    }
    const knownIds = new Set(snapshot.journals.map((journal) => journal.id));
    void run('createManualJournal', { date: dateValue, description, entries })
      .then((next) => {
        const created = next.journals
          .filter((journal) => !knownIds.has(journal.id))
          .sort((left, right) => right.id - left.id)[0];
        if (created) {
          try { sessionStorage.setItem('plasticina.lastManualJournal', String(created.id)); } catch { void 0; }
        }
        navigate('/accounting/manual-journals/created');
      })
      .catch(() => {});
  };

  return (
    <ManualJournalForm
      title="Nuevo Asiento Contable Manual"
      subtitle="Registro de comprobante directo"
      backHref="/"
      entryNumber={proposedEntryNumber || null}
      entryNumberHelp={entryNumberHelp}
      date={dateValue}
      month={month}
      year={year}
      description={description}
      lines={lines}
      accounts={accounts}
      busy={busy}
      submitLabel="Guardar Asiento"
      onDateChange={applyDate}
      onMonthChange={setMonth}
      onYearChange={setYear}
      onDescriptionChange={setDescription}
      onLinesChange={setLines}
      onSubmit={submit}
      flash={flash}
    />
  );
}
