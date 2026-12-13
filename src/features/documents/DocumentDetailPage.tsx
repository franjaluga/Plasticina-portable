import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Card,
  CardBody,
  CardHeader,
  ConfirmButton,
  EmptyState,
  PageHeader,
} from '../../components';
import { date, money } from '../../lib/format';
import { activeOwner, documentRows } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

export function DocumentDetailPage() {
  const { snapshot, run, busy, flash } = useApp();
  const { id } = useParams();
  const navigate = useNavigate();

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const owner = activeOwner(snapshot);
  const document = owner
    ? documentRows(snapshot).find((row) => row.id === Number(id) && row.ownerId === owner.id)
    : undefined;

  if (!document) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
        <EmptyState
          title="Documento no encontrado"
          description="El documento solicitado no existe o fue eliminado."
          action={
            <Link
              to="/accounting/documents/query"
              className="px-3 py-2 text-xs font-semibold text-indigo-600 border border-indigo-200 rounded-lg hover:bg-indigo-50"
            >
              Volver a la consulta
            </Link>
          }
        />
      </div>
    );
  }

  const handleDelete = () => {
    void run('deleteDocument', { id: document.id })
      .then(() => {
        flash('success', 'Documento eliminado correctamente.');
        navigate('/accounting/documents/query');
      })
      .catch(() => {});
  };

  const taxes = (snapshot.documentTaxes ?? [])
    .filter((tax) => tax.documentId === document.id)
    .slice()
    .sort((left, right) => left.code.localeCompare(right.code) || left.rateBp - right.rateBp);

  const fields = [
    { label: 'ID', value: String(document.id) },
    { label: 'Empresa', value: String(document.ownerId) },
    { label: 'Mes de registro', value: String(document.monthRegister) },
    { label: 'Año de registro', value: String(document.yearRegister) },
    { label: 'Tipo V/C', value: document.typeVc === 'V' ? 'Venta' : 'Compra' },
    { label: 'RUT', value: document.entityRut },
    { label: 'Razón social', value: document.entityName },
    { label: 'Tipo de documento', value: document.documentTypeName },
    { label: 'Folio', value: String(document.folio) },
    { label: 'Fecha', value: date(document.date) },
    { label: 'RUT de referencia', value: document.rutRef ?? '—' },
    { label: 'Folio de referencia', value: document.folioRef === null ? '—' : String(document.folioRef) },
    { label: 'Tipo de documento de referencia', value: document.tdRef === null ? '—' : String(document.tdRef) },
    { label: 'Fecha de centralización', value: document.dateCentralize ? date(document.dateCentralize) : '—' },
    { label: 'Estado', value: document.posted ? 'Contabilizado' : 'Pendiente' },
    { label: 'Neto', value: money(document.net) },
    { label: 'Exento', value: money(document.exempt) },
    { label: 'IVA recuperable', value: money(document.vatRec) },
    { label: 'IVA no recuperable', value: money(document.vatNoRec) },
    { label: 'Otros impuestos', value: money(document.plusOthTax) },
    { label: 'Impuestos retenidos', value: money(document.minusOthTax) },
    { label: 'Total', value: money(document.total) },
  ];

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <PageHeader
        title={`Documento ${document.folio}`}
        subtitle={`${document.documentTypeName} · ${document.entityName}`}
        backHref="/accounting/documents/query"
        backLabel="Volver a la consulta"
        actions={
          <ConfirmButton
            message="¿Eliminar este documento y sus asientos asociados?"
            disabled={busy}
            onConfirm={handleDelete}
          >
            Eliminar
          </ConfirmButton>
        }
      />
      <Card>
        <CardHeader title="Detalle del documento" />
        <CardBody>
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            {fields.map((field) => (
              <div key={field.label} className="border-b border-gray-100 pb-2">
                <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {field.label}
                </dt>
                <dd className="mt-1 text-sm text-slate-900">{field.value}</dd>
              </div>
            ))}
          </dl>
        </CardBody>
      </Card>
      <Card className="mt-4">
        <CardHeader title="Detalle de otros impuestos" />
        <CardBody>
          {taxes.length === 0 ? (
            <p className="text-xs text-slate-500">El documento no tiene detalle de otros impuestos.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    <th className="px-2 py-2">Código</th>
                    <th className="px-2 py-2">Tasa</th>
                    <th className="px-2 py-2 text-right">Monto</th>
                  </tr>
                </thead>
                <tbody>
                  {taxes.map((tax) => (
                    <tr key={tax.id} className="border-b border-slate-100 last:border-0">
                      <td className="px-2 py-2 font-mono font-semibold text-slate-700">{tax.code}</td>
                      <td className="px-2 py-2 text-slate-600">
                        {tax.rateBp < 0 ? '—' : `${(tax.rateBp / 100).toLocaleString('es-CL')} %`}
                      </td>
                      <td className="px-2 py-2 text-right font-mono font-semibold text-slate-800">{money(tax.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
