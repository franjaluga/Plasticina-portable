import { Link, useParams } from 'react-router-dom';
import {
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  PageHeader,
} from '../../components';
import { monthName } from '../../lib/format';
import { accountsFor, ownerById } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

export function OwnersShowPage() {
  const { snapshot, run, busy, flash } = useApp();
  const { owner: ownerParam } = useParams();
  const parsedId = Number(ownerParam);

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const owner = ownerById(snapshot, Number.isFinite(parsedId) ? parsedId : null);

  if (!owner) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <EmptyState
          title="Empresa no encontrada"
          description="La empresa solicitada no existe o fue eliminada."
          action={
            <Link
              to="/owners"
              className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700"
            >
              Volver al Listado
            </Link>
          }
        />
      </div>
    );
  }

  const accountCount = accountsFor(snapshot, owner.id).length;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <PageHeader
        title={owner.name}
        subtitle="Ficha de Empresa"
        actions={
          <Link
            to="/owners"
            className="inline-flex items-center text-xs font-semibold bg-white border border-slate-300 text-slate-700 px-3.5 py-2 rounded-lg shadow-sm hover:bg-slate-50"
          >
            ← Volver al Listado
          </Link>
        }
      />

      <Card className="mb-6">
        <CardHeader title="Información General" />
        <CardBody>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
            <div>
              <dt className="block font-semibold text-slate-500">ID</dt>
              <dd className="mt-0.5 block text-sm font-bold text-slate-800">{owner.id}</dd>
            </div>
            <div>
              <dt className="block font-semibold text-slate-500">RUT de la Empresa</dt>
              <dd className="mt-0.5 block text-sm font-bold text-slate-800">{owner.rut}</dd>
            </div>
            <div>
              <dt className="block font-semibold text-slate-500">Nombre</dt>
              <dd className="mt-0.5 block text-sm font-bold text-slate-800">{owner.name}</dd>
            </div>
            <div>
              <dt className="block font-semibold text-slate-500">Estado Actual</dt>
              <dd className="mt-0.5">
                <span
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border ${
                    owner.isActive
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {owner.isActive ? 'Activo (Seleccionado)' : 'Inactivo'}
                </span>
              </dd>
            </div>
            <div>
              <dt className="block font-semibold text-slate-500">Plan de Cuentas Configurado</dt>
              <dd className="mt-0.5 block text-sm font-bold text-slate-800 uppercase tracking-wide">
                {owner.accountPlanType}
              </dd>
            </div>
            <div>
              <dt className="block font-semibold text-slate-500">Inicio de Actividades</dt>
              <dd className="mt-0.5 block text-sm font-bold text-slate-800">
                {monthName(owner.startMonth)} {owner.startYear}
              </dd>
            </div>
            <div>
              <dt className="block font-semibold text-slate-500">Cuentas Contables Registradas</dt>
              <dd className="mt-0.5 block text-sm font-bold text-slate-800">
                {accountCount} cuentas asociadas
              </dd>
            </div>
          </dl>
          {!owner.isActive && (
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  void run('activateOwner', { id: owner.id })
                    .then(() => flash('success', 'Empresa activada correctamente.'))
                    .catch(() => {});
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50"
              >
                Activar empresa
              </button>
            </div>
          )}
        </CardBody>
      </Card>

      <div className="bg-indigo-900 text-white rounded-xl p-6 shadow-sm flex flex-col sm:flex-row justify-between items-center gap-4">
        <div>
          <h2 className="text-sm font-bold">Gestión de Plan de Cuentas</h2>
          <p className="text-xs text-indigo-200 mt-0.5">
            Puedes revisar, modificar o agregar cuentas específicas para esta empresa.
          </p>
        </div>
        <Link
          to={`/owners/${owner.id}/accounts`}
          className="px-4 py-2.5 bg-white text-indigo-900 font-bold rounded-lg text-xs hover:bg-indigo-50 transition shadow-sm whitespace-nowrap"
        >
          Administrar Cuentas →
        </Link>
      </div>
    </div>
  );
}
