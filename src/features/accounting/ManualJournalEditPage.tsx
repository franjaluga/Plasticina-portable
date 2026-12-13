import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { today } from '../../lib/format';
import { accountsFor, activeOwner, journalEntriesFor } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import { ManualJournalForm, manualDateParts } from './ManualJournalForm';
import type { ManualJournalLine } from './ManualJournalForm';

export function ManualJournalEditPage() {
  const { snapshot, run, busy, flash } = useApp();
  const { id: idParam } = useParams();
  const navigate = useNavigate();
  const [dateValue, setDateValue] = useState('');
  const [month, setMonth] = useState(() => manualDateParts(today()).month);
  const [year, setYear] = useState(() => manualDateParts(today()).year);
  const [description, setDescription] = useState('');
  const [lines, setLines] = useState<ManualJournalLine[]>([]);
  const [loadedId, setLoadedId] = useState<number | null>(null);

  useEffect(() => {
    if (!snapshot) return;
    const owner = activeOwner(snapshot);
    const id = Number(idParam);
    const journal = owner
      ? snapshot.journals.find((item) => item.id === id && item.ownerId === owner.id)
      : undefined;
    if (!journal || loadedId === id) return;
    const parts = manualDateParts(journal.date);
    setDateValue(journal.date);
    setMonth(parts.month);
    setYear(parts.year);
    setDescription(journal.description ?? '');
    setLines(
      journalEntriesFor(snapshot, id).map((entry) => ({
        key: `manual-${entry.id}`,
        accountCode: entry.accountCode,
        componentName: entry.componentName,
        debit: entry.debit,
        credit: entry.credit,
      })),
    );
    setLoadedId(id);
  }, [snapshot, idParam, loadedId]);

  if (!snapshot) return <p className="p-8 text-sm text-slate-500">Cargando…</p>;

  const owner = activeOwner(snapshot);
  const id = Number(idParam);
  const journal = owner
    ? snapshot.journals.find((item) => item.id === id && item.ownerId === owner.id)
    : undefined;

  if (!journal) {
    return (
      <div className="bg-white text-black font-sans p-6 max-w-4xl mx-auto">
        <div className="flex justify-between items-baseline pb-3 mb-6 border-b border-gray-300">
          <h1 className="text-base font-bold uppercase tracking-wider">Editar Asiento Manual</h1>
        </div>
        <div className="rounded border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800">
          Asiento no encontrado.
          <div className="mt-4">
            <Link to="/accounting/system-journals" className="font-semibold underline">
              ← Volver al listado
            </Link>
          </div>
        </div>
      </div>
    );
  }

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
    if (lines.some((line) => !line.accountCode.trim())) {
      flash('error', 'Cada línea debe tener una cuenta contable.');
      return;
    }
    if (!balanced) {
      flash('error', 'El asiento debe estar cuadrado antes de actualizar.');
      return;
    }
    const entries = lines.map((line) => ({
      key: line.key,
      accountCode: line.accountCode,
      componentName: line.componentName,
      debit: line.debit,
      credit: line.credit,
    }));
    void run('updateManualJournal', {
      id: journal.id,
      date: dateValue,
      description,
      entries,
    })
      .then(() => navigate('/accounting/system-journals'))
      .catch(() => {});
  };

  return (
    <ManualJournalForm
      title={`Editar Asiento Manual N° ${journal.entryNumber}`}
      subtitle={`Periodo año: ${journal.year} · Tipo: Asiento Manual Libre`}
      backHref="/accounting/system-journals"
      entryNumber={journal.entryNumber}
      entryNumberLabel="Asiento N°"
      entryNumberHelp={`Asiento N° ${journal.entryNumber}\nEl número se mantiene al actualizar el comprobante.`}
      date={dateValue}
      month={month}
      year={year}
      description={description}
      lines={lines}
      accounts={accountsFor(snapshot, journal.ownerId)}
      busy={busy}
      submitLabel="Actualizar Asiento Manual"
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
