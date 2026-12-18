import { useEffect, useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { date, number } from '../../lib/format';
import { exportPdfReport } from '../../lib/pdfReport';
import { activeOwner, documentTypeName } from '../../lib/selectors';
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

export function JournalBookPage() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const dateFrom = searchParams.get('date_from') ?? '';
  const dateTo = searchParams.get('date_to') ?? '';
  const rangoValido = Boolean(dateFrom && dateTo && dateFrom <= dateTo);

  useEffect(() => {
    if (snapshot && !rangoValido) navigate('/reports/journal-book/context', { replace: true });
  }, [snapshot, rangoValido, navigate]);

  const journals = useMemo<JournalBookRow[]>(() => {
    if (!snapshot) return [];
    const owner = activeOwner(snapshot);
    if (!owner) return [];
    return snapshot.journals
      .filter((journal) => journal.ownerId === owner.id)
      .filter((journal) => (dateFrom ? journal.date >= dateFrom : true))
      .filter((journal) => (dateTo ? journal.date <= dateTo : true))
      .sort((a, b) => a.date.localeCompare(b.date) || a.entryNumber - b.entryNumber || a.id - b.id)
      .map((journal) => {
        const document = snapshot.documents.find((item) => item.id === journal.vcDocumentId);
        const entity = snapshot.entities.find((item) => item.id === document?.entityId);
        const entries = snapshot.journalEntries
          .filter((entry) => entry.journalId === journal.id)
          .map((entry) => {
            const account = snapshot.accounts.find(
              (item) => item.ownerId === owner.id && item.code === entry.accountCode,
            );
            return { ...entry, accountName: account?.name ?? entry.componentName ?? entry.accountCode };
          });
        return {
          ...journal,
          document,
          entity,
          entries,
          documentType: document ? documentTypeName(snapshot, document.documentTypeId) : '',
        };
      });
  }, [snapshot, dateFrom, dateTo]);

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;
  if (!rangoValido) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const owner = activeOwner(snapshot);
  const csvHref = `/reports/journal-book/export-csv?date_from=${encodeURIComponent(dateFrom)}&date_to=${encodeURIComponent(dateTo)}`;

  const handleDownload = () => {
    void run('exportCsv', { kind: 'journal-book', params: { date_from: dateFrom, date_to: dateTo } })
      .then((text) => {
        downloadCsv(text, `libro-diario-${dateFrom || 'inicio'}-${dateTo || 'fin'}.csv`);
        flash('success', 'CSV del libro diario generado correctamente.');
      })
      .catch(() => {});
  };

  const handleDownloadPdf = () => {
    void exportPdfReport(run, flash, {
      kind: 'journal-book',
      params: { date_from: dateFrom, date_to: dateTo },
      filename: `libro-diario-${dateFrom || 'inicio'}-${dateTo || 'fin'}.pdf`,
      title: 'Libro diario contable',
      successMessage: 'PDF del libro diario generado correctamente.',
      groupJournals: true,
    }).catch(() => {});
  };

  const goBack = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate('/reports/journal-book/context');
  };

  return (
    <div className="bg-white text-slate-900 font-sans p-8 max-w-6xl mx-auto">
      <div className="flex justify-between items-start border-b border-slate-300 pb-4 mb-6 gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Libro Diario Contable</h1>
          <div className="text-xs text-slate-600 mt-1 space-y-0.5">
            <p><span className="font-bold text-slate-900">Empresa:</span> {owner?.name ?? 'Sin Empresa'}</p>
            <p><span className="font-bold text-slate-900">RUT:</span> {owner?.rut ?? 'N/A'}</p>
            <p>
              <span className="font-bold text-slate-900">Rango:</span>{' '}
              {dateFrom ? date(dateFrom) : 'Inicio'} al {dateTo ? date(dateTo) : 'Término'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to={csvHref}
            className="inline-flex items-center text-xs font-semibold bg-green-600 text-white px-3 py-2 rounded-lg shadow-sm hover:bg-green-700 transition"
          >
            Exportar CSV
          </Link>
          <button
            type="button"
            disabled={busy}
            onClick={handleDownloadPdf}
            className="inline-flex items-center text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white border border-transparent px-3 py-2 rounded-lg transition disabled:opacity-60"
          >
            Exportar PDF
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleDownload}
            className="inline-flex items-center text-xs font-semibold bg-white text-slate-700 border border-slate-300 px-3 py-2 rounded-lg hover:bg-slate-50 transition"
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

      <div className="overflow-x-auto bg-white shadow-sm border border-gray-200 rounded-xl">
        <table className="w-full text-left border-collapse text-xs table-auto">
          <thead>
            <tr className="bg-gray-800 text-white uppercase tracking-wider text-[11px]">
              <th className="py-3 px-4 w-32">Código</th>
              <th className="py-3 px-4">Nombre de Cuenta</th>
              <th className="py-3 px-4 text-right w-28">Debe</th>
              <th className="py-3 px-4 text-right w-28">Haber</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {journals.length === 0 ? (
              <tr>
                <td colSpan={4} className="text-center py-12 text-gray-400 text-sm">
                  No hay registros en el libro diario para el rango seleccionado.
                </td>
              </tr>
            ) : journals.map((journal) => (
              <FragmentRows key={journal.id} journal={journal} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface JournalBookEntry {
  id: number;
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
}

interface JournalBookRow {
  id: number;
  entryNumber: number;
  date: string;
  description: string | null;
  isBalanced: boolean;
  imported: boolean;
  totalDebit: number;
  totalCredit: number;
  document: { documentTypeId: number; folio: number } | undefined;
  entity: { rut: string } | undefined;
  documentType: string;
  entries: JournalBookEntry[];
}

function FragmentRows({ journal }: { journal: JournalBookRow }) {
  const documentInfo = journal.document ? (
    <span className="text-gray-500 font-normal ml-2">
      (Doc: <span className="font-semibold text-gray-700">{journal.documentType || journal.document.documentTypeId}</span>
      {' | '}RUT: <span className="font-semibold text-gray-700">{journal.entity?.rut ?? 'N/A'}</span>
      {' | '}Folio: <span className="font-semibold text-gray-700">{journal.document.folio}</span>)
    </span>
  ) : null;

  return (
    <>
      <tr className="bg-gray-100 font-semibold text-gray-800">
        <td colSpan={4} className="py-2.5 px-4 text-xs">
          Asiento N° <span className="font-bold text-indigo-700">{journal.entryNumber}</span>
          <span className="mx-1 text-gray-400">|</span> Fecha: <span className="font-normal">{date(journal.date)}</span>
          {journal.imported ? (
            <span className="ml-2 inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700">
              Importado
            </span>
          ) : null}
          {documentInfo}
          {journal.description ? <span className="text-gray-600 font-normal ml-2">— {journal.description}</span> : null}
          <span className={`float-right font-bold ${journal.isBalanced ? 'text-green-600' : 'text-red-600'}`}>
            {journal.isBalanced ? '● Cuadrado' : '● Descuadrado'}
          </span>
        </td>
      </tr>
      {journal.entries.map((entry) => (
        <tr key={entry.id} className="hover:bg-gray-50/80 transition">
          <td className="py-2 px-4 font-mono text-gray-600 font-medium">{entry.accountCode}</td>
          <td className="py-2 px-4 text-gray-900 font-sans">{entry.accountName}</td>
          <td className="py-2 px-4 text-right font-mono text-gray-800">{entry.debit ? number(entry.debit, 0) : '-'}</td>
          <td className="py-2 px-4 text-right font-mono text-gray-800">{entry.credit ? number(entry.credit, 0) : '-'}</td>
        </tr>
      ))}
      <tr className="bg-gray-50/50 border-b border-gray-200 text-gray-600 font-mono text-[11px]">
        <td className="py-2 px-4"></td>
        <td className="py-2 px-4 italic font-sans font-medium text-gray-500">Total Asiento N° {journal.entryNumber}:</td>
        <td className="py-2 px-4 text-right font-bold text-indigo-600">{number(journal.totalDebit, 0)}</td>
        <td className="py-2 px-4 text-right font-bold text-indigo-600">{number(journal.totalCredit, 0)}</td>
      </tr>
    </>
  );
}
