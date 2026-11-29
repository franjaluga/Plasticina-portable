import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Card, CardBody, CardHeader, Field, FormActions, PageHeader, inputClass } from '../../components';
import { accountsFor, journalEntriesFor } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import { JournalLinesEditor } from './ManualJournalCreatePage';
import type { JournalLineState } from './ManualJournalCreatePage';

export function ManualJournalEditPage() {
  const { snapshot, run, busy, flash } = useApp();
  const { id: idParam } = useParams();
  const navigate = useNavigate();
  const [dateValue, setDateValue] = useState('');
  const [description, setDescription] = useState('');
  const [lines, setLines] = useState<JournalLineState[]>([]);
  const [loadedId, setLoadedId] = useState<number | null>(null);

  useEffect(() => {
    if (!snapshot) return;
    const id = Number(idParam);
    const journal = snapshot.journals.find((item) => item.id === id);
    if (!journal || loadedId === id) return;
    setDateValue(journal.date);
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

  const id = Number(idParam);
  const journal = snapshot.journals.find((item) => item.id === id);

  const refresh = () => {
    flash('info', 'Actualizando datos…');
    void run('getSnapshot').catch(() => {});
  };

  if (!journal) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-8">
        <PageHeader title="Editar Asiento Manual" />
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800">
          Asiento no encontrado.
          <div className="mt-4">
            <Link to="/accounting/system-journals" className="font-semibold text-indigo-600 hover:underline">
              ← Volver al listado
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const totalDebit = lines.reduce((sum, line) => sum + line.debit, 0);
  const totalCredit = lines.reduce((sum, line) => sum + line.credit, 0);
  const balanced = totalDebit > 0 && Math.round(totalDebit * 100) === Math.round(totalCredit * 100);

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
    }).catch(() => {});
    navigate('/accounting/system-journals');
  };

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <PageHeader
        title={`Editar Asiento Manual N° ${journal.entryNumber}`}
        subtitle={`Periodo año: ${journal.year} · Tipo: Asiento Manual Libre`}
        backHref="/accounting/system-journals"
        backLabel="Volver"
        actions={
          <button
            type="button"
            disabled={busy}
            onClick={refresh}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            {busy ? 'Actualizando…' : 'Actualizar'}
          </button>
        }
      />
      <Card>
        <CardHeader title="Datos del asiento" />
        <CardBody>
          <form onSubmit={submit}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Fecha del Asiento" required htmlFor="fecha-asiento-manual">
                <input
                  id="fecha-asiento-manual"
                  type="date"
                  value={dateValue}
                  onChange={(event) => setDateValue(event.currentTarget.value)}
                  className={inputClass}
                  required
                />
              </Field>
              <Field label="Glosa / Descripción" required htmlFor="descripcion-asiento-manual">
                <input
                  id="descripcion-asiento-manual"
                  type="text"
                  value={description}
                  onChange={(event) => setDescription(event.currentTarget.value)}
                  className={inputClass}
                  required
                />
              </Field>
            </div>
            <JournalLinesEditor
              accounts={accountsFor(snapshot, journal.ownerId)}
              lines={lines}
              onLinesChange={setLines}
              flash={flash}
              minimumLines={2}
            />
            <FormActions
              onCancel={() => navigate('/accounting/system-journals')}
              saveLabel="Actualizar Asiento Manual"
              saving={busy}
            />
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
