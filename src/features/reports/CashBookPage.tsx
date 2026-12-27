import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AccountPicker,
  DataTable,
  Field,
  Icon,
  Modal,
} from '../../components';
import type { DataTableColumn } from '../../components';
import { currentYear, date, money, monthName } from '../../lib/format';
import { exportPdfReport } from '../../lib/pdfReport';
import {
  CLOSING_ADJUSTMENT_LABELS,
  DEFAULT_CASH_ACCOUNT_CODES,
  accountsFor,
  activeOwner,
  cashBook,
  cashBookRateLabel,
} from '../../lib/selectors';
import type {
  CashBookClosingRow,
  CashBookControlRow,
  CashBookMovement,
  ClosingAdjustmentKind,
} from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

function downloadCsv(text: string, filename: string) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

const closingDestination: Record<ClosingAdjustmentKind, string> = {
  a: 'Resultado de diciembre',
  b: 'Base impuesto adicional 40%',
  c: 'Resultado de diciembre',
  d: 'Base gasto rechazado que afecta a los dueños',
};

const statusClass: Record<string, string> = {
  Conciliado: 'bg-emerald-100 text-emerald-700',
  Parcial: 'bg-amber-100 text-amber-700',
  Pendiente: 'bg-red-100 text-red-700',
};

export function CashBookPage() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [pendingCode, setPendingCode] = useState('');
  const [baseDrafts, setBaseDrafts] = useState<Record<number, string>>({});
  const [savingEntry, setSavingEntry] = useState<number | null>(null);
  const [editingEntry, setEditingEntry] = useState<number | null>(null);
  const [assistantRow, setAssistantRow] = useState<CashBookMovement | null>(null);
  const [assistantOption, setAssistantOption] = useState<'flujo' | 'cero' | 'otro' | 'ampliado'>('flujo');
  const [assistantValue, setAssistantValue] = useState('');
  const [assistantKind, setAssistantKind] = useState<ClosingAdjustmentKind | null>(null);
  const [overflowValue, setOverflowValue] = useState<number | null>(null);
  const [editingAdjustment, setEditingAdjustment] = useState<CashBookClosingRow | null>(null);
  const [editKind, setEditKind] = useState<ClosingAdjustmentKind>('a');
  const [editAmount, setEditAmount] = useState('');
  const [editOverflowValue, setEditOverflowValue] = useState<number | null>(null);
  const [savingAdjustment, setSavingAdjustment] = useState(false);

  const year = Number(searchParams.get('year')) || snapshot?.settings.workingYear || currentYear();
  const month = Number(searchParams.get('month')) || Number(new Date().toISOString().slice(5, 7));

  const owner = snapshot ? activeOwner(snapshot) : null;
  const configured = useMemo<string[]>(() => {
    if (!snapshot) return DEFAULT_CASH_ACCOUNT_CODES;
    return Array.isArray(snapshot.settings.cashAccountCodes)
      ? snapshot.settings.cashAccountCodes
      : DEFAULT_CASH_ACCOUNT_CODES;
  }, [snapshot]);
  const accounts = useMemo(() => (snapshot ? accountsFor(snapshot) : []), [snapshot]);
  const report = useMemo(
    () => (snapshot ? cashBook(snapshot, year, month) : null),
    [snapshot, year, month],
  );
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  if (!snapshot || !report) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const undeterminedCount = report.movements.filter((row) => row.taxBaseUndetermined).length;
  const hasManualMovements = report.movements.some((row) => row.source === 'asiento');
  const closingByEntry = new Map(
    snapshot.closingAdjustments.map((item) => [item.sourceEntryId, item]),
  );
  const canExport = undeterminedCount === 0;
  const exportBlockedHint = 'Determina todos los movimientos de la base imponible para emitir el reporte 14D.';

  const accountName = (code: string) =>
    accounts.find((account) => account.code === code)?.name ?? 'Cuenta no encontrada';

  const saveCodes = (codes: string[]) => {
    void run('setCashAccounts', { codes }).catch(() => {});
  };

  const addAccount = () => {
    const code = pendingCode.trim();
    if (!code) {
      flash('error', 'Selecciona una cuenta para agregar.');
      return;
    }
    if (!accounts.some((account) => account.code === code)) {
      flash('error', `La cuenta ${code} no existe para la empresa activa.`);
      return;
    }
    if (configured.includes(code)) {
      flash('info', 'La cuenta ya está enlazada al Libro de Caja.');
      return;
    }
    saveCodes([...configured, code]);
    setPendingCode('');
  };

  const removeAccount = (code: string) => {
    saveCodes(configured.filter((item) => item !== code));
  };

  const handleDownload = () => {
    if (!canExport) {
      flash('error', exportBlockedHint);
      return;
    }
    void run('exportCsv', { kind: 'cash-book', params: { year, month } })
      .then((text) => {
        downloadCsv(text, `libro-caja-14d-${year}-${String(month).padStart(2, '0')}.csv`);
        flash('success', 'CSV del Libro de Caja generado correctamente.');
      })
      .catch(() => {});
  };

  const handleDownloadPdf = () => {
    if (!canExport) {
      flash('error', exportBlockedHint);
      return;
    }
    void exportPdfReport(run, flash, {
      kind: 'cash-book',
      params: { year, month },
      filename: `libro-caja-14d-${year}-${String(month).padStart(2, '0')}.pdf`,
      title: 'Libro de caja (14 D)',
      successMessage: 'PDF del Libro de Caja generado correctamente.',
    }).catch(() => {});
  };

  const goBack = () => navigate('/reports/cash-book/context');
  const csvHref = `/reports/cash-book/export-csv?year=${year}&month=${month}`;

  const saveTaxBaseValue = (
    row: CashBookMovement,
    value: number | null,
    onSaved?: () => void,
    closingKind?: ClosingAdjustmentKind,
  ) => {
    setSavingEntry(row.entryId);
    const request = closingKind !== undefined
      ? run('setCashBookTaxBaseExpanded', { entryId: row.entryId, taxBase: value ?? 0, kind: closingKind })
      : run('setCashBookTaxBase', { entryId: row.entryId, taxBase: value });
    void request
      .then(() => {
        flash(
          'success',
          closingKind !== undefined
            ? 'Base imponible guardada y ajuste al cierre generado.'
            : 'Base imponible guardada.',
        );
        setBaseDrafts((current) => {
          const next = { ...current };
          delete next[row.entryId];
          return next;
        });
        setEditingEntry((current) => (current === row.entryId ? null : current));
        onSaved?.();
      })
      .catch(() => {})
      .finally(() => setSavingEntry(null));
  };

  const saveTaxBase = (row: CashBookMovement, raw: string) => {
    const text = raw.trim();
    const value = text === '' ? null : Number(text.replace(',', '.'));
    if (value !== null && (!Number.isFinite(value) || !Number.isInteger(value))) {
      flash('error', 'Ingresa un número entero válido para la base imponible.');
      return;
    }
    saveTaxBaseValue(row, value);
  };

  const draftFor = (row: CashBookMovement) => baseDrafts[row.entryId]
    ?? (row.taxBaseOverride === null ? '' : String(row.taxBaseOverride));

  const cancelEdit = (row: CashBookMovement) => {
    setEditingEntry(null);
    setBaseDrafts((current) => {
      const next = { ...current };
      delete next[row.entryId];
      return next;
    });
  };

  const assistantSaving = assistantRow !== null && savingEntry === assistantRow.entryId;

  const openAssistant = (row: CashBookMovement) => {
    setAssistantRow(row);
    setAssistantOption('flujo');
    setAssistantValue(draftFor(row));
    setAssistantKind(null);
    setOverflowValue(null);
  };

  const closeAssistant = () => {
    if (assistantSaving) return;
    setAssistantRow(null);
    setOverflowValue(null);
  };

  const applyAssistant = () => {
    const row = assistantRow;
    if (!row) return;
    let value: number;
    if (assistantOption === 'flujo') {
      value = row.flowTotal;
    } else if (assistantOption === 'cero') {
      value = 0;
    } else {
      const text = assistantValue.trim();
      value = text === '' ? Number.NaN : Number(text.replace(',', '.'));
      if (!Number.isFinite(value) || !Number.isInteger(value)) {
        flash('error', 'Ingresa un número entero válido para la base imponible.');
        return;
      }
    }
    const closingKind = assistantOption === 'ampliado' ? assistantKind ?? undefined : undefined;
    if (assistantOption === 'ampliado' && closingKind === undefined) {
      flash('error', 'Selecciona el tipo de ajuste al cierre (art. 21).');
      return;
    }
    if (value !== overflowValue && Math.abs(value) > Math.abs(row.flowTotal)) {
      setOverflowValue(value);
      return;
    }
    saveTaxBaseValue(row, value, () => {
      setAssistantRow(null);
      setOverflowValue(null);
    }, closingKind);
  };

  const openEditAdjustment = (row: CashBookClosingRow) => {
    setEditingAdjustment(row);
    setEditKind(row.kind);
    setEditAmount(String(row.amount));
    setEditOverflowValue(null);
  };

  const closeEditAdjustment = () => {
    if (savingAdjustment) return;
    setEditingAdjustment(null);
    setEditOverflowValue(null);
  };

  const applyEditAdjustment = () => {
    const row = editingAdjustment;
    if (!row) return;
    const text = editAmount.trim();
    const value = text === '' ? Number.NaN : Number(text.replace(',', '.'));
    if (!Number.isFinite(value) || !Number.isInteger(value)) {
      flash('error', 'Ingresa un número entero válido para la base imponible.');
      return;
    }
    if (value !== editOverflowValue && Math.abs(value) > Math.abs(row.sourceFlowTotal)) {
      setEditOverflowValue(value);
      return;
    }
    setSavingAdjustment(true);
    void run('updateClosingAdjustment', { id: row.id, kind: editKind, amount: value })
      .then(() => {
        flash('success', 'Ajuste al cierre guardado.');
        setEditingAdjustment(null);
        setEditOverflowValue(null);
      })
      .catch(() => {})
      .finally(() => setSavingAdjustment(false));
  };

  const deleteAdjustment = (adjustment: { id: number; sourceEntryId: number }) => {
    void run('deleteClosingAdjustment', { id: adjustment.id })
      .then(() => {
        flash('success', 'Ajuste al cierre revertido. El movimiento volvió a sin determinar.');
        setBaseDrafts((current) => {
          const next = { ...current };
          delete next[adjustment.sourceEntryId];
          return next;
        });
        setEditingEntry((current) => (current === adjustment.sourceEntryId ? null : current));
      })
      .catch(() => {});
  };

  const editPreviewValue = editingAdjustment === null
    ? null
    : Number(editAmount.trim().replace(',', '.'));

  const assistantPreviewValue = assistantRow === null
    ? null
    : assistantOption === 'flujo'
      ? assistantRow.flowTotal
      : assistantOption === 'cero'
        ? 0
        : Number(assistantValue.trim().replace(',', '.'));

  const overflowConfirmed = overflowValue !== null && assistantPreviewValue === overflowValue;
  const editOverflowConfirmed = editOverflowValue !== null && editPreviewValue === editOverflowValue;

  const movementColumns: DataTableColumn<CashBookMovement>[] = [
    { key: 'correlative', label: 'N°' },
    {
      key: 'operationType',
      label: 'Tipo',
      render: (row) => (row.operationType === 1 ? '1 · Venta' : '2 · Compra'),
    },
    { key: 'documentTypeName', label: 'Tipo Documento' },
    { key: 'documentNumber', label: 'N° Documento' },
    { key: 'rut', label: 'RUT Emisor' },
    { key: 'date', label: 'Fecha', render: (row) => date(row.date) },
    { key: 'glosa', label: 'Glosa' },
    {
      key: 'flowTotal',
      label: 'Monto Flujo',
      className: 'text-right',
      render: (row) => (
        <span className={row.flowTotal < 0 ? 'text-red-600' : 'text-emerald-600'}>
          {money(row.flowTotal)}
        </span>
      ),
    },
    {
      key: 'taxBase',
      label: 'Base Imponible',
      className: 'text-right',
      render: (row) => {
        if (row.source !== 'asiento') return money(row.taxBase);
        if (row.taxBaseOverride !== null && editingEntry !== row.entryId) {
          return (
            <span className={`font-mono ${row.taxBase < 0 ? 'text-red-600' : 'text-slate-800'}`}>
              {money(row.taxBase)}
            </span>
          );
        }
        return (
          <input
            type="text"
            inputMode="numeric"
            aria-label={`Base imponible movimiento ${row.correlative}`}
            title={`Cuenta de efectivo ${row.accountCode}`}
            value={draftFor(row)}
            placeholder="Sin determinar"
            onChange={(event) => {
              const value = event.currentTarget.value;
              setBaseDrafts((current) => ({ ...current, [row.entryId]: value }));
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') saveTaxBase(row, draftFor(row));
              if (event.key === 'Escape' && row.taxBaseOverride !== null) cancelEdit(row);
            }}
            className="w-28 rounded border border-slate-300 px-2 py-1 text-right font-mono text-xs"
          />
        );
      },
    },
    ...(hasManualMovements ? [{
      key: 'actions',
      label: 'Acciones',
      className: 'text-right whitespace-nowrap',
      render: (row: CashBookMovement) => {
        if (row.source !== 'asiento') return <span className="text-slate-400">—</span>;
        if (row.taxBaseOverride === null) {
          return (
            <div className="flex items-center justify-end gap-1">
              <button
                type="button"
                disabled={busy || savingEntry === row.entryId}
                onClick={() => saveTaxBase(row, draftFor(row))}
                aria-label={`Guardar base imponible movimiento ${row.correlative}`}
                title="Guardar base imponible"
                className="rounded bg-indigo-600 px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
              >
                Guardar
              </button>
              <button
                type="button"
                disabled={busy || savingEntry === row.entryId}
                onClick={() => openAssistant(row)}
                aria-label={`Abrir asistente de base imponible movimiento ${row.correlative}`}
                title="Asistente para determinar la base imponible"
                className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-60"
              >
                Atajos
              </button>
            </div>
          );
        }
        const linkedAdjustment = closingByEntry.get(row.entryId);
        if (linkedAdjustment) {
          return (
            <button
              type="button"
              disabled={busy || savingEntry === row.entryId}
              onClick={() => deleteAdjustment(linkedAdjustment)}
              aria-label={`Revertir ajuste al cierre movimiento ${row.correlative}`}
              title="Revertir el ajuste al cierre y volver a sin determinar"
              className="rounded border border-red-300 bg-white px-2 py-1 text-[11px] font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-60"
            >
              Revertir
            </button>
          );
        }
        if (editingEntry === row.entryId) {
          return (
            <div className="flex items-center justify-end gap-1">
              <button
                type="button"
                disabled={busy || savingEntry === row.entryId}
                onClick={() => saveTaxBase(row, draftFor(row))}
                aria-label={`Guardar base imponible movimiento ${row.correlative}`}
                title="Guardar base imponible"
                className="rounded bg-indigo-600 px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
              >
                Guardar
              </button>
              <button
                type="button"
                disabled={busy || savingEntry === row.entryId}
                onClick={() => cancelEdit(row)}
                aria-label={`Cancelar edición base imponible movimiento ${row.correlative}`}
                title="Cancelar edición"
                className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-60"
              >
                Cancelar
              </button>
            </div>
          );
        }
        return (
          <div className="flex items-center justify-end gap-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => setEditingEntry(row.entryId)}
              aria-label={`Editar base imponible movimiento ${row.correlative}`}
              title="Editar base imponible"
              className="rounded border border-slate-200 bg-white p-1 text-slate-500 transition hover:bg-slate-100 hover:text-indigo-600 disabled:opacity-60"
            >
              <Icon name="edit" className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={busy || savingEntry === row.entryId}
              onClick={() => saveTaxBase(row, '')}
              aria-label={`Eliminar base imponible movimiento ${row.correlative}`}
              title="Eliminar base imponible y volver a sin determinar"
              className="rounded border border-slate-200 bg-white p-1 text-slate-500 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-60"
            >
              <Icon name="trash" className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      },
    } satisfies DataTableColumn<CashBookMovement>] : []),
  ];

  const controlColumns: DataTableColumn<CashBookControlRow>[] = [
    { key: 'registro', label: 'Registro' },
    { key: 'documentTypeName', label: 'Tipo Documento' },
    { key: 'rut', label: 'RUT' },
    { key: 'entityName', label: 'Razón Social' },
    { key: 'folio', label: 'Folio' },
    { key: 'total', label: 'Total Facturado', className: 'text-right', render: (row) => money(row.total) },
    { key: 'paid', label: 'Cobros/Pagos', className: 'text-right', render: (row) => money(row.paid) },
    { key: 'balance', label: 'Saldo Pendiente', className: 'text-right', render: (row) => money(row.balance) },
    {
      key: 'status',
      label: 'Estado',
      render: (row) => (
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${statusClass[row.status]}`}>
          {row.status}
        </span>
      ),
    },
  ];

  const closingColumns: DataTableColumn<CashBookClosingRow>[] = [
    { key: 'date', label: 'Fecha', render: (row) => date(row.date) },
    { key: 'label', label: 'Glosa' },
    {
      key: 'sourceGlosa',
      label: 'Origen',
      render: (row) => (row.sourceDate ? `${row.sourceGlosa} · ${date(row.sourceDate)}` : row.sourceGlosa),
    },
    {
      key: 'amount',
      label: 'Monto origen',
      className: 'text-right',
      render: (row) => <span className="font-mono">{money(row.amount)}</span>,
    },
    {
      key: 'repositionAmount',
      label: 'Reposición',
      className: 'text-right',
      render: (row) => (
        <span className={`font-mono ${row.repositionAmount < 0 ? 'text-red-600' : 'text-slate-800'}`}>
          {money(row.repositionAmount)}
        </span>
      ),
    },
    {
      key: 'destination',
      label: 'Destino',
      render: (row) => (row.kind === 'b'
        ? `Base impuesto adicional ${cashBookRateLabel(report.closing.tasaBbp)}%`
        : closingDestination[row.kind]),
    },
    {
      key: 'specialDebit',
      label: `Débito especial ${cashBookRateLabel(report.closing.tasaDbp)}%`,
      className: 'text-right',
      render: (row) => (row.kind === 'd' ? money(row.repositionAmount * (report.closing.tasaDbp / 10000)) : '—'),
    },
    {
      key: 'actions',
      label: 'Acciones',
      className: 'text-right whitespace-nowrap',
      render: (row) => (
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => openEditAdjustment(row)}
            aria-label={`Editar ajuste al cierre ${row.id}`}
            title="Editar ajuste al cierre"
            className="rounded border border-slate-200 bg-white p-1 text-slate-500 transition hover:bg-slate-100 hover:text-indigo-600 disabled:opacity-60"
          >
            <Icon name="edit" className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => deleteAdjustment(row)}
            aria-label={`Eliminar ajuste al cierre ${row.id}`}
            title="Eliminar ajuste al cierre y volver el origen a sin determinar"
            className="rounded border border-slate-200 bg-white p-1 text-slate-500 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-60"
          >
            <Icon name="trash" className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const assistantOptions = assistantRow ? [
    {
      key: 'flujo' as const,
      title: 'El valor del efecto en la base imponible es igual al monto del flujo',
      description: `Se guardará ${money(assistantRow.flowTotal)}.`,
      badge: undefined as string | undefined,
    },
    {
      key: 'cero' as const,
      title: 'El valor es cero (no afecta la base imponible)',
      description: 'Se guardará $0 y el movimiento dejará de estar sin determinar.',
      badge: undefined as string | undefined,
    },
    {
      key: 'otro' as const,
      title: 'Otro valor',
      description: 'Indica el monto que afecta a la base imponible.',
      badge: undefined as string | undefined,
    },
    {
      key: 'ampliado' as const,
      title: 'Con efecto tributario ampliado',
      description: 'Genera un registro especial al cierre de diciembre según el art. 21 seleccionado.',
      badge: undefined as string | undefined,
    },
  ] : [];

  const summaryValues = [
    { label: 'Total Monto Flujo de Ingresos', value: report.totals.inflow, group: false },
    { label: 'Total Monto Flujo de Egresos', value: report.totals.outflow, group: false },
    { label: 'Saldo Flujo de Caja', value: report.totals.flowBalance, group: false },
    { label: 'Ingresos', value: report.totals.taxableInflow, group: true },
    { label: 'Egresos', value: report.totals.taxableOutflow, group: false },
    { label: 'Resultado Neto', value: report.totals.taxableResult, group: false },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-300 pb-4 mb-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">Libro de Caja 14D</h1>
          </div>
          <div className="mt-1 space-y-0.5 text-xs text-slate-600">
            <p><span className="font-bold text-slate-900">Empresa:</span> {owner?.name ?? 'Sin Empresa'}</p>
            <p><span className="font-bold text-slate-900">RUT:</span> {owner?.rut ?? 'N/A'}</p>
            <p><span className="font-bold text-slate-900">Periodo:</span> {monthName(month)} {year}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExport ? (
            <Link
              to={csvHref}
              className="inline-flex items-center text-xs font-semibold bg-green-600 text-white px-3 py-2 rounded-lg shadow-sm hover:bg-green-700 transition"
            >
              Exportar CSV
            </Link>
          ) : (
            <span
              aria-disabled="true"
              title={exportBlockedHint}
              className="inline-flex cursor-not-allowed items-center rounded-lg bg-slate-200 px-3 py-2 text-xs font-semibold text-slate-500"
            >
              Exportar CSV
            </span>
          )}
          <button
            type="button"
            disabled={busy || !canExport}
            title={canExport ? undefined : exportBlockedHint}
            onClick={handleDownloadPdf}
            className="inline-flex items-center text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white border border-transparent px-3 py-2 rounded-lg transition disabled:cursor-not-allowed disabled:opacity-60"
          >
            Exportar PDF
          </button>
          <button
            type="button"
            disabled={busy || !canExport}
            title={canExport ? undefined : exportBlockedHint}
            onClick={handleDownload}
            className="inline-flex items-center text-xs font-semibold bg-white text-slate-700 border border-slate-300 px-3 py-2 rounded-lg hover:bg-slate-50 transition disabled:cursor-not-allowed disabled:opacity-60"
          >
            Descargar CSV
          </button>
          <button
            type="button"
            onClick={goBack}
            className="text-xs font-semibold bg-slate-100 text-slate-700 px-3 py-2 rounded-lg hover:bg-slate-200 transition"
          >
            ← Volver
          </button>
        </div>
      </div>

      <details className="mb-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <summary className="cursor-pointer select-none px-4 py-3 text-sm font-bold text-slate-800">
          Cuentas de efectivo · Se están usando {configured.length}{' '}
          {configured.length === 1 ? 'cuenta' : 'cuentas'} de efectivo
        </summary>
        <div className="border-t border-slate-200 p-4">
          <p className="mb-3 text-xs text-slate-500">
            El reporte incluye los pagos y cobros registrados en estas cuentas. La configuración se
            guarda por empresa.
          </p>
          {configured.length === 0 ? (
            <p className="mb-3 text-xs font-semibold text-amber-700">
              No hay cuentas enlazadas. El Libro de Caja no mostrará movimientos hasta agregar al menos una.
            </p>
          ) : (
            <ul className="mb-4 divide-y divide-slate-200 rounded-lg border border-slate-200">
              {configured.map((code) => (
                <li key={code} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                  <span>
                    <span className="font-mono font-semibold text-slate-800">{code}</span>
                    <span className="ml-2 text-slate-600">{accountName(code)}</span>
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => removeAccount(code)}
                    className="rounded-lg border border-red-200 bg-white px-2.5 py-1 font-semibold text-red-600 transition hover:bg-red-50"
                  >
                    Quitar
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Agregar cuenta" className="mb-0 min-w-[16rem] flex-1">
              <AccountPicker
                name="cashAccount"
                value={pendingCode}
                accounts={accounts}
                ownerId={owner?.id}
                required={false}
                placeholder="Código o nombre de cuenta"
                onValueChange={setPendingCode}
                onError={(message) => flash('error', message)}
              />
            </Field>
            <button
              type="button"
              disabled={busy}
              onClick={addAccount}
              className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              Agregar
            </button>
          </div>
        </div>
      </details>

      <div className="mb-1 flex items-center justify-between">
        <h2 className="text-sm font-bold text-slate-800">Movimientos del periodo</h2>
        <span className="text-xs text-slate-500">{report.movements.length} movimiento(s)</span>
      </div>
      {undeterminedCount > 0 ? (
        <p
          role="alert"
          className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800"
        >
          Tienes {undeterminedCount}{' '}
          {undeterminedCount === 1
            ? 'movimiento sin determinar su efecto'
            : 'movimientos sin determinar sus efectos'}{' '}
          en la base imponible. Define cada uno para poder emitir el reporte 14D.
        </p>
      ) : (
        <p className="mb-3 text-xs text-slate-500">
          La base imponible de los asientos manuales se puede editar o eliminar con los iconos de cada fila.
        </p>
      )}
      <DataTable
        className="mb-6"
        columns={movementColumns}
        rows={report.movements}
        keyOf={(row) => row.correlative}
        rowClassName={(row) => (row.taxBaseUndetermined ? 'bg-amber-50' : '')}
        emptyMessage="No hay cobros ni pagos registrados en las cuentas de efectivo para el periodo."
      />

      <Modal
        open={assistantRow !== null}
        title={assistantRow ? `Determinar base imponible — Movimiento ${assistantRow.correlative}` : ''}
        onClose={closeAssistant}
        footer={(
          <>
            <button
              type="button"
              disabled={assistantSaving}
              onClick={overflowConfirmed ? () => setOverflowValue(null) : closeAssistant}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-60"
            >
              {overflowConfirmed ? 'Seguir editando' : 'Cancelar'}
            </button>
            <button
              type="button"
              disabled={busy || assistantSaving}
              onClick={applyAssistant}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {overflowConfirmed ? 'Sí, guardar' : 'Aplicar y guardar'}
            </button>
          </>
        )}
      >
        {assistantRow && (
          <div className="space-y-3">
            <p className="text-xs text-slate-600">
              Movimiento {assistantRow.correlative} · {assistantRow.glosa}
              {' · Monto flujo '}
              <span className="font-mono font-semibold text-slate-800">{money(assistantRow.flowTotal)}</span>
            </p>
            {overflowConfirmed && assistantPreviewValue !== null && (
              <p
                role="alert"
                className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800"
              >
                Estás a punto de guardar un valor mayor que el monto de flujo, ¿deseas proceder?
                {' Valor a guardar: '}
                <span className="font-mono">{money(assistantPreviewValue)}</span>
                {' · Monto flujo: '}
                <span className="font-mono">{money(assistantRow.flowTotal)}</span>
              </p>
            )}
            {assistantOptions.map((option) => (
              <div
                key={option.key}
                className={`rounded-lg border p-3 ${
                  assistantOption === option.key ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200'
                }`}
              >
                <label htmlFor={`asistente-base-${option.key}`} className="flex cursor-pointer items-start gap-3">
                  <input
                    id={`asistente-base-${option.key}`}
                    type="radio"
                    name="asistenteBaseImponible"
                    checked={assistantOption === option.key}
                    disabled={assistantSaving}
                    onChange={() => setAssistantOption(option.key)}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-800">
                      {option.title}
                      {option.badge && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700">
                          {option.badge}
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-500">{option.description}</span>
                  </span>
                </label>
                {(option.key === 'otro' || option.key === 'ampliado') && assistantOption === option.key && (
                  <>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoFocus
                      disabled={assistantSaving}
                      aria-label={`Valor de base imponible movimiento ${assistantRow.correlative}`}
                      placeholder="0"
                      value={assistantValue}
                      onChange={(event) => setAssistantValue(event.currentTarget.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') applyAssistant();
                      }}
                      className="mt-3 w-full rounded border border-slate-300 px-2 py-1.5 text-right font-mono text-sm disabled:opacity-60"
                    />
                    {option.key === 'ampliado' && (
                      <div className="mt-3 space-y-1 border-t border-slate-200 pt-3">
                        <p className="text-xs font-semibold text-slate-700">Tipo de ajuste al cierre (art. 21)</p>
                        {(Object.entries(CLOSING_ADJUSTMENT_LABELS) as Array<[ClosingAdjustmentKind, string]>)
                          .map(([kind, label]) => (
                            <label
                              key={kind}
                              htmlFor={`asistente-art21-${kind}`}
                              className="flex cursor-pointer items-start gap-2 text-xs text-slate-700"
                            >
                              <input
                                id={`asistente-art21-${kind}`}
                                type="radio"
                                name="asistenteArt21"
                                checked={assistantKind === kind}
                                disabled={assistantSaving}
                                onChange={() => setAssistantKind(kind)}
                                className="mt-0.5"
                              />
                              <span>{label}</span>
                            </label>
                          ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </Modal>

      <Modal
        open={editingAdjustment !== null}
        title={editingAdjustment ? `Editar ajuste al cierre — ${editingAdjustment.label}` : ''}
        onClose={closeEditAdjustment}
        footer={(
          <>
            <button
              type="button"
              disabled={savingAdjustment}
              onClick={editOverflowConfirmed ? () => setEditOverflowValue(null) : closeEditAdjustment}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-60"
            >
              {editOverflowConfirmed ? 'Seguir editando' : 'Cancelar'}
            </button>
            <button
              type="button"
              disabled={busy || savingAdjustment}
              onClick={applyEditAdjustment}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {editOverflowConfirmed ? 'Sí, guardar' : 'Aplicar y guardar'}
            </button>
          </>
        )}
      >
        {editingAdjustment && (
          <div className="space-y-3">
            <p className="text-xs text-slate-600">
              Origen: {editingAdjustment.sourceGlosa}
              {editingAdjustment.sourceDate ? ` · ${date(editingAdjustment.sourceDate)}` : ''}
              {' · Monto flujo '}
              <span className="font-mono font-semibold text-slate-800">{money(editingAdjustment.sourceFlowTotal)}</span>
            </p>
            {editOverflowConfirmed && editPreviewValue !== null && (
              <p
                role="alert"
                className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800"
              >
                Estás a punto de guardar un valor mayor que el monto de flujo, ¿deseas proceder?
                {' Valor a guardar: '}
                <span className="font-mono">{money(editPreviewValue)}</span>
                {' · Monto flujo: '}
                <span className="font-mono">{money(editingAdjustment.sourceFlowTotal)}</span>
              </p>
            )}
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-700">Tipo de ajuste al cierre (art. 21)</p>
              {(Object.entries(CLOSING_ADJUSTMENT_LABELS) as Array<[ClosingAdjustmentKind, string]>)
                .map(([kind, label]) => (
                  <label
                    key={kind}
                    htmlFor={`ajuste-art21-${kind}`}
                    className="flex cursor-pointer items-start gap-2 text-xs text-slate-700"
                  >
                    <input
                      id={`ajuste-art21-${kind}`}
                      type="radio"
                      name="ajusteArt21"
                      checked={editKind === kind}
                      disabled={savingAdjustment}
                      onChange={() => setEditKind(kind)}
                      className="mt-0.5"
                    />
                    <span>{label}</span>
                  </label>
                ))}
            </div>
            <input
              type="text"
              inputMode="numeric"
              autoFocus
              disabled={savingAdjustment}
              aria-label={`Monto ajuste al cierre ${editingAdjustment.id}`}
              placeholder="0"
              value={editAmount}
              onChange={(event) => setEditAmount(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') applyEditAdjustment();
              }}
              className="w-full rounded border border-slate-300 px-2 py-1.5 text-right font-mono text-sm disabled:opacity-60"
            />
          </div>
        )}
      </Modal>

      <div className="mb-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full table-fixed text-left text-xs">
          <colgroup>
            <col className="w-1/6" />
            <col className="w-1/6" />
            <col className="w-1/6" />
            <col className="w-1/6" />
            <col className="w-1/6" />
            <col className="w-1/6" />
          </colgroup>
          <tbody className="divide-y divide-slate-100">
            <tr className="bg-slate-200">
              <td colSpan={6} className="px-4 py-3 font-bold uppercase tracking-wide text-slate-900">
                Saldos totales y Libro de Caja
              </td>
            </tr>
            <tr className="bg-slate-50">
              <td colSpan={3} className="px-4 py-2 font-semibold text-slate-800">
                Flujo de Ingreso y Egreso
              </td>
              <td colSpan={3} className="border-l border-slate-200 px-4 py-2 font-semibold text-slate-800">
                Montos que afectan a la Base Imponible
              </td>
            </tr>
            <tr className="bg-gray-800 text-[11px] font-bold uppercase tracking-wider text-white">
              <th className="px-4 py-2 text-right">Total Monto Flujo de Ingresos</th>
              <th className="px-4 py-2 text-right">Total Monto Flujo de Egresos</th>
              <th className="px-4 py-2 text-right">Saldo Flujo de Caja</th>
              <th className="border-l border-slate-600 px-4 py-2 text-right">Ingresos</th>
              <th className="px-4 py-2 text-right">Egresos</th>
              <th className="px-4 py-2 text-right">Resultado Neto</th>
            </tr>
            <tr>
              {summaryValues.map((item) => (
                <td
                  key={item.label}
                  className={`px-4 py-3 text-right font-mono font-semibold ${
                    item.group ? 'border-l border-slate-200' : ''
                  } ${item.value < 0 ? 'text-red-600' : 'text-slate-800'}`}
                >
                  {money(item.value)}
                </td>
              ))}
            </tr>
            {month === 12 && report.closing.repositionAC !== 0 && (
              <tr className="bg-amber-50">
                <td colSpan={5} className="px-4 py-2 text-right font-semibold text-slate-700">
                  Reposición art. 21 (a/c)
                </td>
                <td
                  className={`border-l border-slate-200 px-4 py-2 text-right font-mono font-semibold ${
                    report.closing.repositionAC < 0 ? 'text-red-600' : 'text-slate-800'
                  }`}
                >
                  {money(report.closing.repositionAC)}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {month === 12 && (
        <div className="mb-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <h2 className="text-sm font-bold text-slate-800">Ajustes al cierre (art. 21)</h2>
            <span className="text-xs text-slate-500">
              {report.closing.adjustments.length}{' '}
              {report.closing.adjustments.length === 1 ? 'ajuste generado' : 'ajustes generados'}
            </span>
          </div>
          <div className="border-t border-slate-200 p-4">
            <p className="mb-3 text-xs text-slate-500">
              Registros especiales generados al 31 de diciembre del ejercicio {year}, enlazados con el movimiento
              que los originó. Editar un ajuste sincroniza su origen; eliminarlo lo devuelve a «sin determinar».
            </p>
            {report.closing.adjustments.length === 0 ? (
              <p className="text-xs text-slate-500">Sin ajustes al cierre generados para el ejercicio {year}.</p>
            ) : (
              <>
                <DataTable
                  className="mb-4"
                  columns={closingColumns}
                  rows={report.closing.adjustments}
                  keyOf={(row) => row.id}
                  emptyMessage="Sin ajustes al cierre generados para el ejercicio."
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  {report.closing.adjustments.some((item) => item.kind === 'a' || item.kind === 'c') && (
                    <div className="rounded-lg border border-slate-200 px-3 py-2">
                      <p className="text-xs font-semibold text-slate-700">Reposición art. 21 (a/c) en diciembre</p>
                      <p className={`mt-1 font-mono text-sm font-bold ${
                        report.closing.repositionAC < 0 ? 'text-red-600' : 'text-slate-800'
                      }`}>
                        {money(report.closing.repositionAC)}
                      </p>
                    </div>
                  )}
                  {report.closing.adjustments.some((item) => item.kind === 'b') && (
                    <div className="rounded-lg border border-slate-200 px-3 py-2">
                      <p className="text-xs font-semibold text-slate-700">
                        Base impuesto adicional {cashBookRateLabel(report.closing.tasaBbp)}%
                      </p>
                      <p className="mt-1 font-mono text-sm font-bold text-slate-800">
                        Base: {money(report.closing.base40)}
                      </p>
                      <p className="mt-0.5 font-mono text-xs font-semibold text-slate-600">
                        Impuesto adicional {cashBookRateLabel(report.closing.tasaBbp)}%: {money(report.closing.tax40)}
                      </p>
                    </div>
                  )}
                </div>
                {report.closing.adjustments.some((item) => item.kind === 'd') && (
                  <p className="mt-3 text-xs text-slate-500">
                    Base de gasto rechazado que afecta a los dueños: el valor y su débito especial del {cashBookRateLabel(report.closing.tasaDbp)}% se anotan
                    por registro, sin totalizar.
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      )}

      <details className="mb-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <summary className="cursor-pointer select-none px-4 py-3 text-sm font-bold text-slate-800">
          Control de documentos ({report.control.length})
        </summary>
        <div className="border-t border-slate-200 p-4">
          <p className="mb-3 text-xs text-slate-500">
            Estado de pago acumulado de los documentos con movimientos en el periodo (todas las cuentas registradas).
          </p>
          <DataTable
            columns={controlColumns}
            rows={report.control}
            keyOf={(row) => `${row.registro}-${row.folio}`}
            emptyMessage="No hay documentos con movimientos en las cuentas de efectivo para el periodo."
          />
        </div>
      </details>
    </div>
  );
}
