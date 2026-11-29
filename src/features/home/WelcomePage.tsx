import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardBody, Select } from '../../components';
import type { SelectOption } from '../../components';
import { currentYear, monthName, yearOptions } from '../../lib/format';
import { activeOwner, pendingDocuments } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

export function WelcomePage() {
  const { snapshot, run, busy, flash } = useApp();
  const [editingYear, setEditingYear] = useState(false);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);

  useEffect(() => {
    if (snapshot) setSelectedYear(snapshot.settings.workingYear);
  }, [snapshot]);

  if (!snapshot) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-slate-500">Cargando…</p>
      </div>
    );
  }

  const owner = activeOwner(snapshot);
  const pendingCount = pendingDocuments(snapshot).length;
  const minYear = owner?.startYear ?? snapshot.settings.workingYear;
  const maxYear = Math.max(currentYear() + 1, snapshot.settings.workingYear, minYear);
  const years: SelectOption[] = yearOptions(minYear, maxYear)
    .reverse()
    .map((option) => ({ value: option.value, label: String(option.value) }));
  const year = selectedYear ?? snapshot.settings.workingYear;

  const saveYear = () => {
    void run('setWorkingYear', { year })
      .then(() => {
        flash('success', `Ejercicio ${year} actualizado.`);
        setEditingYear(false);
      })
      .catch(() => {});
  };

  return (
    <div className="max-w-6xl w-full mx-auto p-8">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <Card className="sm:col-span-2 bg-indigo-50/60 border-indigo-100 rounded-xl">
          <CardBody className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="block text-xs font-semibold uppercase tracking-wider text-indigo-600">
                Empresa activa
              </span>
              <span className="mt-1 block text-sm font-bold text-slate-800">
                {owner ? (
                  <>
                    {owner.name} <span className="font-normal text-slate-500">({owner.rut})</span>
                  </>
                ) : (
                  <span className="font-medium text-amber-600">Ninguna empresa seleccionada</span>
                )}
              </span>
            </div>
            <Link
              to="/owners"
              className="text-xs font-semibold bg-white text-indigo-600 border border-indigo-200 px-3 py-2 rounded-lg hover:bg-indigo-50 transition"
            >
              Cambiar
            </Link>
          </CardBody>
        </Card>

        <Card className="bg-slate-50 border-slate-200 rounded-xl">
          <CardBody>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Año de trabajo
              </span>
              <button
                type="button"
                onClick={() => setEditingYear((current) => !current)}
                className={`text-[11px] font-semibold px-2 py-0.5 rounded transition ${
                  editingYear
                    ? 'text-rose-600 bg-rose-50'
                    : 'text-indigo-600 bg-indigo-50 hover:text-indigo-800'
                }`}
              >
                {editingYear ? 'Cancelar' : 'Cambiar ejercicio contable'}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <Select
                name="working_year"
                options={years}
                value={year}
                disabled={!editingYear}
                className="w-full text-sm font-bold text-slate-800 bg-white border border-slate-300 rounded-lg p-2"
                onValueChange={(value) => setSelectedYear(Number(value))}
              />
              {editingYear && (
                <button
                  type="button"
                  onClick={saveYear}
                  disabled={busy}
                  className="text-xs font-semibold bg-indigo-600 text-white px-3 py-2 rounded-lg hover:bg-indigo-700 whitespace-nowrap"
                >
                  Guardar
                </button>
              )}
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {owner
                ? `Empresa activa desde ${monthName(owner.startMonth)} de ${owner.startYear}.`
                : 'Selecciona una empresa para trabajar.'}
            </p>
          </CardBody>
        </Card>
      </div>

      {pendingCount > 0 && (
        <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-amber-900">
          <div className="text-sm">
            <span className="block font-bold">¡Atención!</span>
            Tienes <span className="font-extrabold">{pendingCount}</span> documento(s) sin contabilizar
            en este periodo.
          </div>
          <Link
            to="/vc-documents/pendientes"
            className="text-xs font-semibold bg-amber-600 text-white px-4 py-2 rounded-lg hover:bg-amber-700"
          >
            Contabilizar
          </Link>
        </div>
      )}

      <div className="text-center mb-8">
        <h1 className="text-2xl font-extrabold text-slate-800 tracking-tight">Sistema Contable</h1>
        <p className="mt-1 text-sm text-slate-500">
          Selecciona una opción para gestionar tu contabilidad
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Link
          to="/ingress/manual"
          className="group p-6 bg-white border border-slate-200 rounded-2xl hover:border-indigo-500 hover:shadow-lg transition"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 text-lg font-bold group-hover:bg-indigo-600 group-hover:text-white transition">
            1
          </span>
          <h2 className="mt-4 text-base font-bold text-slate-800 group-hover:text-indigo-600">
            Ingreso manual
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Registro individual de documentos de compra y venta.
          </p>
          <span className="mt-4 inline-block text-xs font-semibold text-indigo-600">
            Ingresar documentos →
          </span>
        </Link>

        <Link
          to="/accounting/manual-journals/create"
          className="group p-6 bg-white border border-slate-200 rounded-2xl hover:border-amber-500 hover:shadow-lg transition"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-600 text-lg font-bold group-hover:bg-amber-600 group-hover:text-white transition">
            2
          </span>
          <h2 className="mt-4 text-base font-bold text-slate-800 group-hover:text-amber-600">
            Asiento manual
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Crea asientos de partida doble sin documento comercial.
          </p>
          <span className="mt-4 inline-block text-xs font-semibold text-amber-600">
            Nuevo asiento →
          </span>
        </Link>

        <Link
          to="/ingress/import"
          className="group p-6 bg-white border border-slate-200 rounded-2xl hover:border-emerald-500 hover:shadow-lg transition"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 text-lg font-bold group-hover:bg-emerald-600 group-hover:text-white transition">
            3
          </span>
          <h2 className="mt-4 text-base font-bold text-slate-800 group-hover:text-emerald-600">
            Importador
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Carga masiva de documentos mediante archivos CSV.
          </p>
          <span className="mt-4 inline-block text-xs font-semibold text-emerald-600">
            Cargar archivo →
          </span>
        </Link>

        <Link
          to="/reports/analytics"
          className="group p-6 bg-white border border-slate-200 rounded-2xl hover:border-purple-500 hover:shadow-lg transition"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-purple-50 text-purple-600 text-lg font-bold group-hover:bg-purple-600 group-hover:text-white transition">
            4
          </span>
          <h2 className="mt-4 text-base font-bold text-slate-800 group-hover:text-purple-600">
            Reportes
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Balances, auditoría y análisis de la información contable.
          </p>
          <span className="mt-4 inline-block text-xs font-semibold text-purple-600">
            Ver módulos →
          </span>
        </Link>
      </div>

      <div className="mt-8 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-400">Sistema Contable v1.0.0</p>
        <Link
          to="/system/config"
          className="text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-lg transition"
        >
          Configuración General
        </Link>
      </div>
    </div>
  );
}
