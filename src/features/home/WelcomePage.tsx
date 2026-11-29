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
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <p className="text-sm font-semibold text-slate-500">Cargando…</p>
          <div className="mt-4 h-4 rounded bg-slate-100" />
          <div className="mt-3 h-24 rounded bg-slate-100" />
        </div>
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
    <div className="max-w-6xl w-full mx-auto mt-8 mb-8 p-8 bg-white shadow-xl rounded-2xl border border-slate-100">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <Card className="sm:col-span-2 bg-indigo-50/60 border-indigo-100 rounded-xl">
          <CardBody className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 flex-none items-center justify-center rounded-lg bg-indigo-600 text-white">
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
              </span>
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
            </div>
            <Link
              to="/owners"
              className="text-xs font-semibold bg-white text-indigo-600 border border-indigo-200 px-3 py-2 rounded-lg shadow-sm transition hover:bg-indigo-50"
            >
              Cambiar
            </Link>
          </CardBody>
        </Card>

        <Card className="bg-slate-50 border-slate-200 rounded-xl">
          <CardBody>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Año de trabajo
              </span>
              <button
                type="button"
                onClick={() => setEditingYear((current) => !current)}
                className={`text-[11px] font-semibold px-2 py-0.5 rounded transition ${
                  editingYear
                    ? 'text-rose-600 bg-rose-50'
                    : 'text-indigo-600 bg-indigo-50 hover:text-indigo-800 hover:bg-indigo-100'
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
                className="w-full text-sm font-bold text-slate-800 bg-slate-100 border border-slate-300 rounded-lg px-2 py-1.5 shadow-sm transition"
                onValueChange={(value) => setSelectedYear(Number(value))}
              />
              {editingYear && (
                <button
                  type="button"
                  onClick={saveYear}
                  disabled={busy}
                  className="text-xs font-semibold bg-indigo-600 text-white px-3 py-1.5 rounded-lg shadow-sm transition hover:bg-indigo-700 whitespace-nowrap"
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
          <div className="flex items-center gap-3 text-sm">
            <span className="flex h-10 w-10 flex-none items-center justify-center rounded-lg bg-amber-500 text-white">
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </span>
            <div>
              <span className="block font-bold">¡Atención!</span>
              Tienes <span className="font-extrabold">{pendingCount}</span> documento(s) sin contabilizar
              en este periodo.
            </div>
          </div>
          <Link
            to="/vc-documents/pendientes"
            className="text-xs font-semibold bg-amber-600 text-white px-3.5 py-2 rounded-lg shadow-sm transition hover:bg-amber-700"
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
          className="group flex flex-col justify-between p-6 bg-white border border-slate-200 rounded-2xl hover:border-indigo-500 hover:shadow-lg transition"
        >
          <div>
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 text-lg font-bold group-hover:bg-indigo-600 group-hover:text-white transition">
              1
            </span>
            <h2 className="mb-1 mt-4 text-base font-bold text-slate-800 group-hover:text-indigo-600 transition">
              Ingreso manual
            </h2>
            <p className="mb-4 text-xs leading-relaxed text-slate-500">
              Registro individual de documentos de compra y venta.
            </p>
          </div>
          <span className="w-full text-xs font-semibold bg-indigo-50 text-indigo-700 p-2.5 rounded-lg hover:bg-indigo-600 hover:text-white transition">
            Ingresar documentos →
          </span>
        </Link>

        <Link
          to="/accounting/manual-journals/create"
          className="group flex flex-col justify-between p-6 bg-white border border-slate-200 rounded-2xl hover:border-amber-500 hover:shadow-lg transition"
        >
          <div>
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-600 text-lg font-bold group-hover:bg-amber-600 group-hover:text-white transition">
              2
            </span>
            <h2 className="mb-1 mt-4 text-base font-bold text-slate-800 group-hover:text-amber-600 transition">
              Asiento manual
            </h2>
            <p className="mb-4 text-xs leading-relaxed text-slate-500">
              Crea asientos de partida doble sin documento comercial.
            </p>
          </div>
          <span className="w-full text-xs font-semibold bg-amber-50 text-amber-700 p-2.5 rounded-lg hover:bg-amber-600 hover:text-white transition">
            Nuevo asiento →
          </span>
        </Link>

        <Link
          to="/ingress/import"
          className="group flex flex-col justify-between p-6 bg-white border border-slate-200 rounded-2xl hover:border-emerald-500 hover:shadow-lg transition"
        >
          <div>
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 text-lg font-bold group-hover:bg-emerald-600 group-hover:text-white transition">
              3
            </span>
            <h2 className="mb-1 mt-4 text-base font-bold text-slate-800 group-hover:text-emerald-600 transition">
              Importador
            </h2>
            <p className="mb-4 text-xs leading-relaxed text-slate-500">
              Carga masiva de documentos mediante archivos CSV.
            </p>
          </div>
          <span className="w-full text-xs font-semibold bg-emerald-50 text-emerald-700 p-2.5 rounded-lg hover:bg-emerald-600 hover:text-white transition">
            Cargar archivo →
          </span>
        </Link>

        <Link
          to="/reports/analytics"
          className="group flex flex-col justify-between p-6 bg-white border border-slate-200 rounded-2xl hover:border-purple-500 hover:shadow-lg transition"
        >
          <div>
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-purple-50 text-purple-600 text-lg font-bold group-hover:bg-purple-600 group-hover:text-white transition">
              4
            </span>
            <h2 className="mb-1 mt-4 text-base font-bold text-slate-800 group-hover:text-purple-600 transition">
              Reportes
            </h2>
            <p className="mb-4 text-xs leading-relaxed text-slate-500">
              Balances, auditoría y análisis de la información contable.
            </p>
          </div>
          <span className="w-full text-xs font-semibold bg-purple-50 text-purple-700 p-2.5 rounded-lg hover:bg-purple-600 hover:text-white transition">
            Ver módulos →
          </span>
        </Link>
      </div>

      <div className="mt-8 pt-4 border-t border-slate-200 flex flex-col sm:flex-row justify-between items-center gap-3">
        <p className="text-xs text-slate-400">Sistema Contable v1.0.0</p>
        <Link
          to="/system/config"
          className="inline-flex items-center text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-lg shadow-sm transition"
        >
          Configuración General
        </Link>
      </div>
    </div>
  );
}
