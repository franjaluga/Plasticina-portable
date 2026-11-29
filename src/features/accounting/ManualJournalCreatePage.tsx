import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AccountPicker,
  Card,
  CardBody,
  CardHeader,
  Field,
  FormActions,
  NumberField,
  PageHeader,
  inputClass,
} from '../../components';
import type { AccountOption } from '../../components';
import { number, today } from '../../lib/format';
import { accountsFor } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

let lineCounter = 0;

function nextKey(): string {
  lineCounter += 1;
  return `linea-${lineCounter}`;
}

export interface JournalLineState {
  key: string;
  accountCode: string;
  componentName: string;
  debit: number;
  credit: number;
  fixed?: boolean;
}

interface JournalLinesEditorProps {
  accounts: readonly AccountOption[];
  lines: JournalLineState[];
  onLinesChange: (lines: JournalLineState[]) => void;
  flash: (type: string, text: string) => void;
  minimumLines?: number;
}

export function JournalLinesEditor({
  accounts,
  lines,
  onLinesChange,
  flash,
  minimumLines = 2,
}: JournalLinesEditorProps) {
  const updateAccount = (key: string, accountCode: string) => {
    onLinesChange(lines.map((line) => (line.key === key ? { ...line, accountCode } : line)));
  };

  const setAmount = (key: string, field: 'debit' | 'credit', value: number) => {
    const line = lines.find((item) => item.key === key);
    if (!line || line.fixed) return;
    const amount = Number.isFinite(value) ? value : 0;
    if (amount < 0) {
      flash('error', 'No se permiten montos negativos en Debe ni en Haber.');
      return;
    }
    const opposite = field === 'debit' ? 'credit' : 'debit';
    const patch: Partial<JournalLineState> = { [field]: amount };
    if (amount > 0 && line[opposite] !== 0) {
      patch[opposite] = 0;
      flash('error', 'Cada línea del asiento debe registrar solo Debe o solo Haber.');
    }
    onLinesChange(lines.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  };

  const addLine = () => {
    const line: JournalLineState = {
      key: nextKey(),
      accountCode: '',
      componentName: 'custom',
      debit: 0,
      credit: 0,
    };
    const fixedIndex = lines.findIndex((item) => item.fixed);
    if (fixedIndex < 0) {
      onLinesChange([...lines, line]);
      return;
    }
    const next = [...lines];
    next.splice(fixedIndex, 0, line);
    onLinesChange(next);
  };

  const removeLine = (key: string) => {
    const line = lines.find((item) => item.key === key);
    if (!line || line.fixed) return;
    if (lines.filter((item) => !item.fixed).length <= minimumLines) {
      flash('error', `El asiento debe tener al menos ${minimumLines} líneas.`);
      return;
    }
    onLinesChange(lines.filter((item) => item.key !== key));
  };

  const totalDebit = lines.reduce((sum, line) => sum + line.debit, 0);
  const totalCredit = lines.reduce((sum, line) => sum + line.credit, 0);
  const difference = Number((totalDebit - totalCredit).toFixed(2));
  const empty = totalDebit === 0 && totalCredit === 0;
  const balanced = !empty && Math.round(totalDebit * 100) === Math.round(totalCredit * 100);
  const statusText = empty ? 'Por ingresar' : balanced ? 'Cuadrado' : 'Descuadrado';
  const statusClass = empty ? 'text-amber-600' : balanced ? 'text-emerald-600' : 'text-red-600';
  const dotClass = empty ? 'bg-amber-500' : balanced ? 'bg-emerald-500' : 'bg-red-500';

  return (
    <div className="mt-6">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">Líneas del Asiento Contable</h2>
        <button
          type="button"
          id="addRowBtn"
          onClick={addLine}
          className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-slate-700"
        >
          + Agregar Cuenta
        </button>
      </div>
      <div className="overflow-x-auto rounded-lg border border-gray-200">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-800 text-[11px] font-bold uppercase tracking-wider text-white">
            <tr>
              <th className="px-3 py-2.5">Cuenta Contable</th>
              <th className="w-36 px-3 py-2.5 text-right">Debe</th>
              <th className="w-36 px-3 py-2.5 text-right">Haber</th>
              <th className="w-12 px-3 py-2.5 text-center">Acción</th>
            </tr>
          </thead>
          <tbody id="entriesTableBody" className="divide-y divide-gray-100">
            {lines.map((line, index) => (
              <tr key={line.key} className={line.fixed ? 'bg-slate-100/80' : 'bg-white'}>
                <td className="px-3 py-2.5">
                  {line.fixed ? (
                    <div>
                      <span className="font-mono font-semibold text-slate-700">{line.accountCode}</span>
                      <span className="ml-2 text-slate-500">
                        {accounts.find((account) => account.code === line.accountCode)?.name ?? ''}
                      </span>
                      <span className="mt-1 block text-[10px] font-semibold text-amber-600">
                        Devengo fijo y no modificable
                      </span>
                    </div>
                  ) : (
                    <AccountPicker
                      name={`entries[${line.key}][account_code]`}
                      value={line.accountCode}
                      accounts={accounts}
                      placeholder="Código o nombre"
                      className="w-full text-xs border-gray-300 rounded-md"
                      onValueChange={(value) => updateAccount(line.key, value)}
                    />
                  )}
                </td>
                <td className="px-3 py-2.5 text-right">
                  <NumberField
                    aria-label={`Debe línea ${index + 1}`}
                    name={`entries[${line.key}][debit]`}
                    value={line.debit}
                    min={0}
                    step="0.01"
                    readOnly={line.fixed}
                    disabled={line.fixed}
                    onValueChange={(value) => setAmount(line.key, 'debit', value)}
                    className="w-full text-right text-xs border-gray-300 rounded-md"
                  />
                </td>
                <td className="px-3 py-2.5 text-right">
                  <NumberField
                    aria-label={`Haber línea ${index + 1}`}
                    name={`entries[${line.key}][credit]`}
                    value={line.credit}
                    min={0}
                    step="0.01"
                    readOnly={line.fixed}
                    disabled={line.fixed}
                    onValueChange={(value) => setAmount(line.key, 'credit', value)}
                    className="w-full text-right text-xs border-gray-300 rounded-md"
                  />
                </td>
                <td className="px-3 py-2.5 text-center">
                  {line.fixed ? (
                    <span className="text-xs text-slate-400">—</span>
                  ) : (
                    <button
                      type="button"
                      aria-label="Eliminar línea"
                      title="Eliminar línea"
                      onClick={() => removeLine(line.key)}
                      className="px-2 text-sm font-bold text-red-500 hover:text-red-700"
                    >
                      &times;
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-gray-200 bg-slate-50 font-mono text-xs">
              <td className="px-3 py-3 text-right font-sans">
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <span className={`inline-block h-3 w-3 rounded-full ${dotClass}`} />
                  <span id="balanceIndicatorText" className={`text-[11px] font-bold uppercase ${statusClass}`}>
                    {statusText}
                  </span>
                  <span className="ml-2 font-semibold text-slate-600">Totales Provisorios:</span>
                  <span id="journal-difference" className={`font-bold ${statusClass}`}>
                    Dif: {number(difference, 2)}
                  </span>
                </div>
              </td>
              <td id="sumDebit" className="px-3 py-3 text-right font-bold text-indigo-600">
                <span id="total-debit">{number(totalDebit, 2)}</span>
              </td>
              <td id="sumCredit" className="px-3 py-3 text-right font-bold text-indigo-600">
                <span id="total-credit">{number(totalCredit, 2)}</span>
              </td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

export function ManualJournalCreatePage() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [dateValue, setDateValue] = useState(today());
  const [description, setDescription] = useState('');
  const [lines, setLines] = useState<JournalLineState[]>(() => [
    { key: nextKey(), accountCode: '', componentName: 'custom', debit: 0, credit: 0 },
    { key: nextKey(), accountCode: '', componentName: 'custom', debit: 0, credit: 0 },
  ]);

  useEffect(() => {
    const queryDate = searchParams.get('date');
    if (queryDate) setDateValue(queryDate);
  }, [searchParams]);

  if (!snapshot) return <p className="p-8 text-sm text-slate-500">Cargando…</p>;

  const accounts = accountsFor(snapshot);
  const totalDebit = lines.reduce((sum, line) => sum + line.debit, 0);
  const totalCredit = lines.reduce((sum, line) => sum + line.credit, 0);
  const balanced = totalDebit > 0 && Math.round(totalDebit * 100) === Math.round(totalCredit * 100);

  const refresh = () => {
    flash('info', 'Actualizando datos…');
    void run('getSnapshot').catch(() => {});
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
        if (created) sessionStorage.setItem('plasticina.lastManualJournal', String(created.id));
        navigate('/accounting/manual-journals/created');
      })
      .catch(() => {});
  };

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <PageHeader
        title="Nuevo Asiento Contable Manual"
        subtitle="Registro de comprobante directo"
        backHref="/"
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
              <Field label="Fecha" required htmlFor="fecha-asiento">
                <input
                  id="fecha-asiento"
                  type="date"
                  value={dateValue}
                  onChange={(event) => setDateValue(event.currentTarget.value)}
                  className={inputClass}
                  required
                />
              </Field>
              <Field label="Glosa / Descripción General" required htmlFor="descripcion-asiento">
                <input
                  id="descripcion-asiento"
                  type="text"
                  value={description}
                  onChange={(event) => setDescription(event.currentTarget.value)}
                  placeholder="Ej: Registro de provisión de sueldos mes de agosto"
                  className={inputClass}
                  required
                />
              </Field>
            </div>
            <JournalLinesEditor
              accounts={accounts}
              lines={lines}
              onLinesChange={setLines}
              flash={flash}
            />
            <FormActions
              onCancel={() => navigate('/')}
              saveLabel="Guardar Asiento"
              saving={busy}
            />
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
