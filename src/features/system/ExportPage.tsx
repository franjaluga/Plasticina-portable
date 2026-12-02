import { useEffect, useRef } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../../state/AppContext';
import type { CsvKind } from '../../types/api';

export function ExportPage() {
  const { snapshot, run, busy, flash } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const started = useRef(false);

  useEffect(() => {
    if (!snapshot || started.current) return;
    started.current = true;

    const from = (location.state as { from?: string } | null)?.from;
    const goBack = () => {
      if (from) navigate(from, { replace: true });
      else if (window.history.length > 1) navigate(-1);
      else navigate('/', { replace: true });
    };

    if (location.pathname === '/system/database/export') {
      void run('saveDatabase')
        .then((path) => {
          if (path === 'cancelado') flash('info', 'Exportación de SQLite cancelada.');
          else flash('success', `Base de datos exportada en ${path}.`);
        })
        .catch(() => {})
        .finally(goBack);
      return;
    }

    let kind: CsvKind | null = null;
    let filename = '';
    if (location.pathname === '/accounting/system-journals/export-csv') {
      kind = 'system-journals';
      filename = 'asientos-sistema.csv';
    } else if (location.pathname === '/vc-documents/balance-tributario/export-csv') {
      kind = 'tax-balance';
      filename = 'balance-tributario.csv';
    } else if (location.pathname === '/reports/journal-book/export-csv') {
      kind = 'journal-book';
      filename = 'libro-diario.csv';
    } else if (location.pathname === '/reports/cash-book/export-csv') {
      kind = 'cash-book';
      filename = 'libro-caja-14d.csv';
    }

    if (!kind) {
      flash('error', 'Tipo de exportación no soportado.');
      goBack();
      return;
    }

    const params = Object.fromEntries(searchParams.entries());
    void run('exportCsv', { kind, params })
      .then((text) => {
        const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);
        flash('success', 'Archivo CSV generado correctamente.');
      })
      .catch(() => {})
      .finally(goBack);
  }, [snapshot, location.pathname, location.state, navigate, run, flash, searchParams]);

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  return (
    <div className="mx-auto max-w-xl px-4 py-6 sm:px-6" aria-busy={busy}>
      <p className="text-sm text-slate-600">{busy ? 'Exportando…' : 'Preparando exportación…'}</p>
    </div>
  );
}
