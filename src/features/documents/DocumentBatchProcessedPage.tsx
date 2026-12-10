import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Card, CardBody, PageHeader } from '../../components';
import { useApp } from '../../state/AppContext';

export function DocumentBatchProcessedPage() {
  const { snapshot, run, busy, flash } = useApp();
  const [searchParams] = useSearchParams();
  void run;
  void busy;
  void flash;
  const [storedCount] = useState(() => {
    try {
      const raw = sessionStorage.getItem('plasticina.batchProcessed');
      sessionStorage.removeItem('plasticina.batchProcessed');
      return Number(raw ?? 0);
    } catch {
      return 0;
    }
  });
  const [storedWarnings] = useState<Array<{ id: number; message: string }>>(() => {
    try {
      const raw = sessionStorage.getItem('plasticina.batchWarnings');
      sessionStorage.removeItem('plasticina.batchWarnings');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const queryCount = Number(searchParams.get('processed'));
  const processedCount = searchParams.has('processed') && Number.isFinite(queryCount)
    ? queryCount
    : Number.isFinite(storedCount)
      ? storedCount
      : 0;

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Documentos contabilizados"
        subtitle={`${processedCount} documentos procesados correctamente.`}
      />
      {storedWarnings.length > 0 && (
        <Card className="mb-4">
          <CardBody>
            <h2 className="text-base font-semibold text-amber-800">Advertencias de otros impuestos</h2>
            <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-amber-800">
              {storedWarnings.map((warning) => (
                <li key={`${warning.id}-${warning.message}`}>
                  Documento {warning.id}: {warning.message}
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardBody>
            <h2 className="text-base font-semibold text-slate-900">Crear otro documento</h2>
            <p className="mt-2 text-xs text-slate-500">
              Ingresa un nuevo documento de venta o compra al sistema.
            </p>
            <Link
              to="/vc-documents/create"
              className="mt-4 inline-block px-3 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700"
            >
              Crear documento
            </Link>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <h2 className="text-base font-semibold text-slate-900">Ver pendientes</h2>
            <p className="mt-2 text-xs text-slate-500">
              Revisa los documentos que aún no han sido contabilizados.
            </p>
            <Link
              to="/vc-documents/pendientes"
              className="mt-4 inline-block px-3 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700"
            >
              Ver pendientes
            </Link>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
