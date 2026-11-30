import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AccountPicker, Select } from '../../components';
import type { AccountOption } from '../../components';
import { monthEnd, monthOptions, number, today } from '../../lib/format';

let formLineCounter = 0;

export function manualDateParts(value: string): { month: number; year: number } {
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  return {
    month: month >= 1 && month <= 12 ? month : 1,
    year: Number.isInteger(year) ? year : Number(today().slice(0, 4)),
  };
}

export function nextManualLineKey(): string {
  formLineCounter += 1;
  return `manual-linea-${formLineCounter}`;
}

export interface ManualJournalLine {
  key: string;
  accountCode: string;
  componentName: string;
  debit: number;
  credit: number;
  fixed?: boolean;
}

type TemplateAmount = number | 'amount';

interface JournalTemplate {
  key: string;
  label: string;
  glosa: string;
  entries: Array<{ accountCode: string; debit: TemplateAmount; credit: TemplateAmount }>;
}

const JOURNAL_TEMPLATES: JournalTemplate[] = [
  {
    key: 'deposito_banco',
    label: 'Depósito a Banco (Caja → Banco)',
    glosa: 'Depósito de efectivo en cuenta corriente',
    entries: [
      { accountCode: '1010102', debit: 'amount', credit: 0 },
      { accountCode: '1010101', debit: 0, credit: 'amount' },
    ],
  },
  {
    key: 'pago_patentes',
    label: 'Pago de Patentes',
    glosa: 'Pago de patente municipal',
    entries: [
      { accountCode: '4010905', debit: 'amount', credit: 0 },
      { accountCode: '1010102', debit: 0, credit: 'amount' },
    ],
  },
];

interface ManualJournalFormProps {
  title: string;
  subtitle: string;
  backHref: string;
  entryNumber: number | null;
  entryNumberLabel?: string;
  entryNumberHelp: string;
  date: string;
  month: number;
  year: number;
  description: string;
  lines: ManualJournalLine[];
  accounts: readonly AccountOption[];
  busy: boolean;
  submitLabel: string;
  showTemplates?: boolean;
  onDateChange: (value: string) => void;
  onMonthChange: (value: number) => void;
  onYearChange: (value: number) => void;
  onDescriptionChange: (value: string) => void;
  onLinesChange: (lines: ManualJournalLine[]) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  flash: (type: string, text: string) => void;
}

function resolveAmount(value: TemplateAmount, amount: number): number {
  return value === 'amount' ? amount : value;
}

export function ManualJournalForm({
  title,
  subtitle,
  backHref,
  entryNumber,
  entryNumberLabel = 'Asiento propuesto',
  entryNumberHelp,
  date,
  month,
  year,
  description,
  lines,
  accounts,
  busy,
  submitLabel,
  showTemplates = true,
  onDateChange,
  onMonthChange,
  onYearChange,
  onDescriptionChange,
  onLinesChange,
  onSubmit,
  flash,
}: ManualJournalFormProps) {
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [templateAmount, setTemplateAmount] = useState('1');
  const templateAmountRef = useRef<HTMLInputElement>(null);

  const emptyLine = (): ManualJournalLine => ({
    key: nextManualLineKey(),
    accountCode: '',
    componentName: 'custom',
    debit: 0,
    credit: 0,
  });

  const updateAccount = (key: string, accountCode: string) => {
    onLinesChange(lines.map((line) => (line.key === key ? { ...line, accountCode } : line)));
  };

  const setAmount = (
    event: React.ChangeEvent<HTMLInputElement>,
    key: string,
    field: 'debit' | 'credit',
  ) => {
    const input = event.currentTarget;
    const text = input.value.trim();
    const value = text === '' ? 0 : Number(text);
    if (!Number.isFinite(value) || !Number.isInteger(value)) {
      input.value = String(lines.find((line) => line.key === key)?.[field] ?? 0);
      flash('error', 'Solo se permiten números enteros en Debe y Haber.');
      return;
    }
    if (value < 0) {
      input.value = String(lines.find((line) => line.key === key)?.[field] ?? 0);
      flash('error', 'No se permiten montos negativos en Debe ni en Haber.');
      return;
    }
    const line = lines.find((item) => item.key === key);
    if (!line || line.fixed) return;
    const opposite = field === 'debit' ? 'credit' : 'debit';
    const patch: Partial<ManualJournalLine> = { [field]: value };
    if (value > 0 && line[opposite] !== 0) {
      patch[opposite] = 0;
      flash('error', 'Cada línea del asiento debe registrar solo Debe o solo Haber.');
    }
    onLinesChange(lines.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  };

  const selectInput = (event: React.FocusEvent<HTMLInputElement> | React.MouseEvent<HTMLInputElement>) => {
    event.currentTarget.select();
  };

  const addLine = () => {
    const line = emptyLine();
    const fixedIndex = lines.findIndex((item) => item.fixed);
    const next = [...lines];
    if (fixedIndex < 0) {
      next.push(line);
      onLinesChange(next);
      return;
    }
    next.splice(fixedIndex, 0, line);
    onLinesChange(next);
  };

  const insertLine = (index: number) => {
    const next = [...lines];
    const insertAt = index + 1;
    const fixedIndex = next.findIndex((item) => item.fixed);
    const target = fixedIndex >= 0 && insertAt > fixedIndex ? fixedIndex : insertAt;
    next.splice(target, 0, emptyLine());
    onLinesChange(next);
  };

  const removeLine = (key: string) => {
    const line = lines.find((item) => item.key === key);
    if (line?.fixed) return;
    const remaining = lines.filter((item) => !item.fixed);
    if (remaining.length <= 2) {
      flash('error', 'El asiento debe tener al menos dos líneas.');
      return;
    }
    onLinesChange(lines.filter((item) => item.key !== key));
  };

  const updateDatePart = (nextYear: number, nextMonth: number) => {
    const day = Math.min(Number(date.slice(8, 10)) || 1, Number(monthEnd(nextYear, nextMonth).slice(8, 10)));
    onDateChange(`${nextYear}-${String(nextMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
  };

  const toggleTemplates = () => {
    setTemplatesOpen((open) => {
      if (!open) window.setTimeout(() => templateAmountRef.current?.focus(), 0);
      return !open;
    });
  };

  const loadTemplate = (template: JournalTemplate) => {
    const amount = Number(templateAmount.trim());
    if (!Number.isInteger(amount) || amount <= 0) {
      flash('error', 'Por favor, ingrese un monto entero mayor a 0.');
      return;
    }
    onDescriptionChange(template.glosa);
    onLinesChange(template.entries.map((entry) => ({
      key: nextManualLineKey(),
      accountCode: entry.accountCode,
      componentName: 'custom',
      debit: resolveAmount(entry.debit, amount),
      credit: resolveAmount(entry.credit, amount),
    })));
  };

  const totalDebit = Math.round(lines.reduce((sum, line) => sum + line.debit, 0));
  const totalCredit = Math.round(lines.reduce((sum, line) => sum + line.credit, 0));
  const difference = totalDebit - totalCredit;
  const empty = totalDebit === 0 && totalCredit === 0;
  const balanced = !empty && difference === 0;
  const tone = empty ? 'amber' : balanced ? 'green' : 'red';
  const colorClass = tone === 'amber' ? 'text-amber-600' : tone === 'green' ? 'text-green-600' : 'text-red-600';
  const dotClass = tone === 'amber' ? 'bg-amber-500' : tone === 'green' ? 'bg-green-500' : 'bg-red-500';
  const statusText = empty ? 'Por ingresar' : balanced ? 'Cuadrado' : 'Descuadrado';

  return (
    <div className="bg-white text-black font-sans p-6 max-w-4xl mx-auto">
      <div className="flex justify-between items-baseline pb-3 mb-6 border-b border-gray-300">
        <div>
          <h1 className="text-base font-bold uppercase tracking-wider">{title}</h1>
          <p className="text-xs text-gray-600 font-mono mt-0.5">{subtitle}</p>
        </div>
        <div>
          <Link to={backHref} className="text-xs font-medium text-black border border-gray-300 px-2.5 py-1 rounded">
            ← Volver
          </Link>
        </div>
      </div>

      <div id="entry-number-preview" className="mb-6 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
        <div className="flex items-center gap-2">
          <span className="font-semibold uppercase tracking-wider text-slate-500">{entryNumberLabel}</span>
          <strong className={`font-mono font-bold ${entryNumber ? 'text-slate-800' : 'text-amber-600'}`}>
            {entryNumber ?? '—'}
          </strong>
          <button
            type="button"
            title={entryNumberHelp}
            aria-label="Información sobre el número del asiento"
            className="font-mono font-bold text-slate-500 hover:text-slate-800"
          >
            [?]
          </button>
        </div>
      </div>

      <form data-action="manualJournal.store" onSubmit={onSubmit}>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-6 p-4 bg-gray-50 border border-gray-200 rounded">
          <div>
            <label htmlFor="fecha-asiento" className="block text-xs font-bold uppercase text-gray-700 mb-1">Fecha</label>
            <input
              id="fecha-asiento"
              type="date"
              value={date}
              onChange={(event) => onDateChange(event.currentTarget.value)}
              className="w-full text-xs p-2 border border-gray-300 bg-white"
              required
            />
          </div>
          <div>
            <label htmlFor="mes-asiento" className="block text-xs font-bold uppercase text-gray-700 mb-1">Mes</label>
            <Select
              name="month"
              options={monthOptions()}
              value={month}
              className="w-full text-xs p-2 border border-gray-300 bg-white"
              onValueChange={(value) => {
                onMonthChange(Number(value));
                updateDatePart(year, Number(value));
              }}
            />
          </div>
          <div>
            <label htmlFor="anio-asiento" className="block text-xs font-bold uppercase text-gray-700 mb-1">Año</label>
            <input
              id="anio-asiento"
              type="number"
              step="1"
              min="2000"
              value={year}
              onChange={(event) => {
                const nextYear = Number(event.currentTarget.value);
                if (!Number.isInteger(nextYear) || nextYear < 2000) return;
                onYearChange(nextYear);
                updateDatePart(nextYear, month);
              }}
              className="w-full text-xs p-2 border border-gray-300 bg-white"
              required
            />
          </div>
          <div className="sm:col-span-4">
            <label htmlFor="glosa-input" className="block text-xs font-bold uppercase text-gray-700 mb-1">
              Glosa / Descripción General
            </label>
            <input
              id="glosa-input"
              type="text"
              value={description}
              onChange={(event) => onDescriptionChange(event.currentTarget.value)}
              placeholder="Ej: Registro de provisión de sueldos mes de agosto"
              className="w-full text-xs p-2 border border-gray-300 bg-white"
              required
            />
          </div>
        </div>

        <h2 className="text-xs font-bold uppercase tracking-wider mb-2 text-gray-700">Detalle de Cuentas</h2>

        <table id="entries-table" className="w-full text-left border-collapse text-xs mb-4">
          <thead>
            <tr className="border-b-2 border-black text-[11px] font-bold uppercase text-gray-700">
              <th className="py-2 px-2">Cuenta Contable</th>
              <th className="py-2 px-2 text-right w-36">Debe</th>
              <th className="py-2 px-2 text-right w-36">Haber</th>
              <th className="py-2 px-2 text-center w-12">Acción</th>
            </tr>
          </thead>
          <tbody id="entries-body" className="font-mono text-[11px] divide-y divide-gray-200">
            {lines.map((line, index) => (
              <tr key={line.key}>
                <td className="py-2 px-2">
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
                    <div className="account-input" style={{ minWidth: 320 }}>
                      <AccountPicker
                        name={`entries[${line.key}][account_code]`}
                        value={line.accountCode}
                        accounts={accounts}
                        required={false}
                        className="w-full"
                        placeholder="Código o nombre"
                        onValueChange={(value) => updateAccount(line.key, value)}
                      />
                    </div>
                  )}
                </td>
                <td className="py-2 px-2 text-right">
                  <input
                    type="number"
                    step="1"
                    min="0"
                    aria-label={`Debe línea ${index + 1}`}
                    name={`entries[${line.key}][debit]`}
                    value={line.debit}
                    onFocus={selectInput}
                    onClick={selectInput}
                    onChange={(event) => setAmount(event, line.key, 'debit')}
                    readOnly={line.fixed}
                    className="w-full text-xs p-1.5 border border-gray-300 text-right debit-input"
                  />
                </td>
                <td className="py-2 px-2 text-right">
                  <input
                    type="number"
                    step="1"
                    min="0"
                    aria-label={`Haber línea ${index + 1}`}
                    name={`entries[${line.key}][credit]`}
                    value={line.credit}
                    onFocus={selectInput}
                    onClick={selectInput}
                    onChange={(event) => setAmount(event, line.key, 'credit')}
                    readOnly={line.fixed}
                    className="w-full text-xs p-1.5 border border-gray-300 text-right credit-input"
                  />
                </td>
                <td className="py-2 px-2 text-center whitespace-nowrap">
                  {line.fixed ? (
                    <span className="text-xs text-slate-400">—</span>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="row-action-btn row-insert-btn"
                        title="Agregar línea debajo"
                        aria-label="Agregar línea debajo"
                        onClick={() => insertLine(index)}
                      >
                        +
                      </button>
                      <button
                        type="button"
                        className="row-action-btn row-remove-btn"
                        title="Eliminar línea"
                        aria-label="Eliminar línea"
                        onClick={() => removeLine(line.key)}
                      >
                        <span aria-hidden="true">×</span>
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-black font-bold font-mono text-[11px]">
              <td className="py-2 px-2 text-right uppercase font-sans">
                <div className="flex items-center justify-end gap-2">
                  <span>TOTALES:</span>
                  <span className="text-[11px] font-bold uppercase text-gray-700">Diferencia:</span>
                  <span id="journal-difference" className={`w-24 text-right font-mono font-bold ${colorClass}`}>
                    {number(difference)}
                  </span>
                  <span id="balance-indicator-dot" className={`h-3 w-3 rounded-full inline-block ${dotClass}`} />
                  <span id="balance-indicator-text" className={`text-[11px] font-bold uppercase ${colorClass}`}>
                    {statusText}
                  </span>
                </div>
              </td>
              <td id="total-debit" className="py-2 px-2 text-right">{number(totalDebit)}</td>
              <td id="total-credit" className="py-2 px-2 text-right">{number(totalCredit)}</td>
              <td />
            </tr>
          </tfoot>
        </table>

        <div className="flex justify-between items-center mb-6">
          <button
            type="button"
            id="addRowBtn"
            onClick={addLine}
            className="text-xs bg-gray-100 border border-gray-300 px-3 py-1.5 font-semibold text-black hover:bg-gray-200"
          >
            + Agregar línea
          </button>
          <button
            type="submit"
            id="save-journal-btn"
            disabled={!balanced || busy}
            className="text-xs bg-black text-white px-4 py-2 font-bold uppercase tracking-wider"
          >
            {submitLabel}
          </button>
        </div>
      </form>

      {showTemplates && (
      <div className="mt-6 border border-indigo-100 rounded">
        <button
          type="button"
          id="templates-toggle"
          aria-expanded={templatesOpen}
          aria-controls="templates-panel"
          onClick={toggleTemplates}
          className="w-full flex items-center justify-between p-4 text-left bg-indigo-50/50 hover:bg-indigo-50 transition"
        >
          <span id="templates-toggle-label" className="text-xs font-bold uppercase tracking-wider text-indigo-900">
            {templatesOpen ? '[−] ocultar asientos prefabricados' : '[+] ver asientos prefabricados'}
          </span>
        </button>
        <div
          id="templates-panel"
          className={`p-4 bg-indigo-50/50 border-t border-indigo-100${templatesOpen ? '' : ' hidden'}`}
        >
          <label htmlFor="template-amount-input" className="block text-xs font-bold uppercase text-gray-700 mb-1">
            Monto del asiento
          </label>
          <input
            ref={templateAmountRef}
            type="number"
            id="template-amount-input"
            min="1"
            step="1"
            value={templateAmount}
            onChange={(event) => setTemplateAmount(event.currentTarget.value)}
            className="w-32 text-xs p-1.5 border border-gray-300 bg-white font-mono mb-2"
            placeholder="Monto"
          />
          <div className="flex flex-wrap gap-2">
            {JOURNAL_TEMPLATES.map((template) => (
              <button
                key={template.key}
                type="button"
                data-template={template.key}
                onClick={() => loadTemplate(template)}
                className="text-xs bg-white border border-indigo-300 text-indigo-700 px-3 py-1.5 rounded font-semibold hover:bg-indigo-600 hover:text-white transition shadow-sm"
              >
                + {template.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      )}
    </div>
  );
}
