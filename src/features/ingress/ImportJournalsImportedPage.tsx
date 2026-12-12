import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardBody, PageHeader } from '../../components';
import { money } from '../../lib/format';

const RESULT_KEY = 'plasticina.journalImportResult';

interface Result {
  groupCount: number;
  lineCount: number;
  totalDebit: number;
  totalCredit: number;
}

function readResult(): Result | null {
  try {
    const raw = sessionStorage.getItem(RESULT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Result;
  } catch {
    return null;
  }
}

export function ImportJournalsImportedPage() {
  const [result] = useState(readResult);

  return (
    <div className="max-w-4xl w-full mx-auto p-8">
      <PageHeader
        title="Asientos importados"
        subtitle="La importación se completó correctamente."
        backHref="#/ingress/import"
        backLabel="Volver a importadores"
      />

      <Card>
        <CardBody>
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-800">
            Los asientos fueron guardados y ya están disponibles en el libro de asientos.
          </div>

          {result ? (
            <div className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Asientos</p>
                <p className="mt-1 text-2xl font-bold font-mono text-slate-700">{result.groupCount}</p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Líneas</p>
                <p className="mt-1 text-2xl font-bold font-mono text-slate-700">{result.lineCount}</p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total debe</p>
                <p className="mt-1 text-lg font-bold font-mono text-slate-700">{money(result.totalDebit)}</p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total haber</p>
                <p className="mt-1 text-lg font-bold font-mono text-slate-700">{money(result.totalCredit)}</p>
              </div>
            </div>
          ) : null}

          <div className="mt-6 flex flex-wrap gap-2">
            <Link to="/reports/journals" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
              Ver libro de asientos
            </Link>
            <Link to="/ingress/import/asientos" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50">
              Importar más asientos
            </Link>
            <Link to="/ingress/import" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50">
              Volver a importadores
            </Link>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
