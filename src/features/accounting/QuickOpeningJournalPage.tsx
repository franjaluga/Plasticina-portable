import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardBody, CardHeader, EmptyState, Modal, PageHeader } from '../../components';
import { date as formatDate, money } from '../../lib/format';
import { isModuleEnabled } from '../../lib/modules';
import { activeOwner, accountsFor } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import type { Category, OpeningJournalLine, OpeningJournalPreview } from '../../types/api';

const CATEGORY_LABELS: Record<Category, string> = {
  activo: 'Activo',
  pasivo: 'Pasivo',
  patrimonio: 'Patrimonio',
  perdida: 'Pérdida',
  ganancia: 'Ganancia',
};

function resultLabel(preview: OpeningJournalPreview): string {
  if (preview.resultKind === 'utilidad') return `Utilidad ${money(preview.resultAmount)}`;
  if (preview.resultKind === 'perdida') return `Pérdida ${money(-preview.resultAmount)}`;
  return 'Sin resultado';
}

function AccountEntriesTable({
  entries,
  totalDebit,
  totalCredit,
}: {
  entries: OpeningJournalLine[];
  totalDebit: number;
  totalCredit: number;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
        <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          <tr>
            <th className="px-3 py-2">Cuenta</th>
            <th className="px-3 py-2">Tipo</th>
            <th className="px-3 py-2 text-right">Debe</th>
            <th className="px-3 py-2 text-right">Haber</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 bg-white">
          {entries.map((entry, index) => (
            <tr key={`${entry.accountCode}-${index}`}>
              <td className="px-3 py-2 text-slate-700">
                <span className="font-semibold">{entry.accountCode}</span>
                {entry.accountName && (
                  <span className="block text-[11px] text-slate-500">{entry.accountName}</span>
                )}
              </td>
              <td className="px-3 py-2 text-slate-500">{CATEGORY_LABELS[entry.category] ?? entry.category}</td>
              <td className="px-3 py-2 text-right text-slate-700">{entry.debit ? money(entry.debit) : ''}</td>
              <td className="px-3 py-2 text-right text-slate-700">{entry.credit ? money(entry.credit) : ''}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="bg-slate-50 text-slate-800">
          <tr>
            <td className="px-3 py-2 font-bold" colSpan={2}>Totales</td>
            <td className="px-3 py-2 text-right font-bold">{money(totalDebit)}</td>
            <td className="px-3 py-2 text-right font-bold">{money(totalCredit)}</td>
          </tr>
        </tfoot>
      </table>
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

export function QuickOpeningJournalPage() {
  const { snapshot, run, busy, flash } = useApp();
  const [preview, setPreview] = useState<OpeningJournalPreview | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const owner = snapshot ? activeOwner(snapshot) : null;
  const moduleEnabled = snapshot ? isModuleEnabled(snapshot.settings, 'quick-journals') : true;

  useEffect(() => {
    if (!owner || !moduleEnabled) {
      setPreview(null);
      return;
    }
    let cancelled = false;
    run('previewOpeningJournal')
      .then((next) => {
        if (!cancelled) setPreview(next);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [owner?.id, moduleEnabled]);

  if (!snapshot) return <p className="p-8 text-sm text-slate-500">Cargando…</p>;

  if (!moduleEnabled) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        <EmptyState
          title="Asientos rápidos no configurados"
          description="Activa «Centralización IVA» en Módulos para usar los asientos rápidos del sistema."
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

  const accountNames = new Map(accountsFor(snapshot).map((account) => [account.code, account.name]));
  const destinationName = preview?.destinationCode
    ? accountNames.get(preview.destinationCode) ?? ''
    : '';

  const executeGenerate = () => {
    void run('createOpeningJournal')
      .then(async () => {
        setConfirmOpen(false);
        flash('success', preview
          ? `Asiento de apertura ${preview.openingYear} generado correctamente.`
          : 'Asiento de apertura generado correctamente.');
        const next = await run('previewOpeningJournal');
        setPreview(next);
      })
      .catch(() => {});
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Asiento de apertura"
        subtitle="Saldos al cierre del año anterior al 01/01 del año en curso"
        backHref="/accounting/quick-journals"
      />

      {!owner && (
        <EmptyState
          title="Sin empresa activa"
          description="Selecciona una empresa activa para generar el asiento de apertura."
        />
      )}

      {owner && !preview && (
        <p className="text-sm text-slate-500">Calculando saldos al cierre…</p>
      )}

      {owner && preview && (
        <>
          {preview.blockedReason && (
            <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
              {preview.blockedReason}
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Detail label="Cierre anterior" value={`31/12/${preview.originYear}`} />
            <Detail label="Fecha de apertura" value={formatDate(preview.openingDate)} />
            <Detail label="Resultado del ejercicio" value={resultLabel(preview)} />
            <Detail
              label="Destino del resultado"
              value={preview.destinationCode
                ? `${preview.destinationCode}${destinationName ? ` ${destinationName}` : ''}`
                : 'Sin traspaso'}
            />
          </div>

          {preview.previousPnlBalance !== 0 && (
            <p className="mt-3 text-xs text-slate-500">
              Incluye el saldo previo de pérdidas y ganancias por {money(preview.previousPnlBalance)}.
            </p>
          )}

          <div className="mt-6 space-y-6">
            <Card>
              <CardHeader
                title={preview.openingDescription}
                actions={preview.existingJournal ? (
                  <Link
                    to={`/accounting/journals/${preview.existingJournal.id}/detail`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
                  >
                    Asiento N° {preview.existingJournal.entryNumber} →
                  </Link>
                ) : undefined}
              />
              <CardBody>
                {preview.openingEntries.length ? (
                  <AccountEntriesTable
                    entries={preview.openingEntries}
                    totalDebit={preview.openingTotalDebit}
                    totalCredit={preview.openingTotalCredit}
                  />
                ) : (
                  <p className="text-sm text-slate-500">Sin líneas para la apertura.</p>
                )}
              </CardBody>
            </Card>

            {preview.transferEntries.length > 0 && (
              <Card>
                <CardHeader title={preview.transferDescription} />
                <CardBody>
                  <AccountEntriesTable
                    entries={preview.transferEntries}
                    totalDebit={preview.transferTotalDebit}
                    totalCredit={preview.transferTotalCredit}
                  />
                </CardBody>
              </Card>
            )}

            {preview.resultDetail.length > 0 && (
              <Card>
                <CardHeader title="Detalle del resultado al cierre (no se arrastra línea a línea)" />
                <CardBody className="p-0">
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Cuenta</th>
                          <th className="px-3 py-2">Tipo</th>
                          <th className="px-3 py-2 text-right">Debe</th>
                          <th className="px-3 py-2 text-right">Haber</th>
                          <th className="px-3 py-2 text-right">Neto acreedor</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 bg-white">
                        {preview.resultDetail.map((item) => (
                          <tr key={item.accountCode}>
                            <td className="px-3 py-2 text-slate-700">
                              <span className="font-semibold">{item.accountCode}</span>
                              <span className="block text-[11px] text-slate-500">{item.accountName}</span>
                            </td>
                            <td className="px-3 py-2 text-slate-500">{CATEGORY_LABELS[item.category] ?? item.category}</td>
                            <td className="px-3 py-2 text-right text-slate-700">{item.debit ? money(item.debit) : ''}</td>
                            <td className="px-3 py-2 text-right text-slate-700">{item.credit ? money(item.credit) : ''}</td>
                            <td className="px-3 py-2 text-right text-slate-700">{money(item.netCredit)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardBody>
              </Card>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy || !preview.canGenerate}
              onClick={() => setConfirmOpen(true)}
              className="px-3 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60"
            >
              Generar asiento de apertura
            </button>
            <Link
              to="/accounting/ledger"
              className="px-3 py-2 text-xs font-semibold text-indigo-600 border border-indigo-200 rounded-lg hover:bg-indigo-50"
            >
              Ver libro diario
            </Link>
          </div>
        </>
      )}

      <Modal
        open={confirmOpen}
        title="Generar asiento de apertura"
        onClose={() => setConfirmOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={executeGenerate}
              className="px-3 py-2 text-xs font-semibold text-white rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60"
            >
              Generar
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-700">
          {preview
            ? `Se generarán el asiento de apertura al 01/01/${preview.openingYear} y su traspaso del resultado a resultados acumulados, si corresponde. Esta acción no modifica el año ${preview.originYear} cerrado.`
            : 'Se generará el asiento de apertura.'}
        </p>
      </Modal>
    </div>
  );
}
