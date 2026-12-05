import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Select } from '../../components';
import type { SelectOption } from '../../components';
import { APP_VERSION } from '../../config/app';
import { currentYear, yearOptions } from '../../lib/format';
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
    <div className="max-w-6xl w-full mx-auto mt-14 mb-8 p-8 bg-white shadow-xl rounded-2xl border border-slate-100">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="sm:col-span-2 p-4 bg-indigo-50/60 border border-indigo-100 rounded-xl flex items-center justify-between">
          <div className="text-left flex items-center space-x-3">
            <div className="p-2 bg-indigo-600 text-white rounded-lg">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
            </div>
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600 block">Empresa Activa</span>
              <span className="text-sm font-bold text-slate-800">
                {owner ? (
                  <>
                    {owner.name} <span className="text-slate-500 font-normal">({owner.rut})</span>
                  </>
                ) : (
                  <span className="text-amber-600 font-medium">Ninguna empresa seleccionada</span>
                )}
              </span>
            </div>
          </div>
          <div>
            <Link
              to="/owners"
              className="text-xs font-medium bg-white text-indigo-600 border border-indigo-200 px-3 py-2 rounded-lg hover:bg-indigo-50 transition shadow-sm"
            >
              Cambiar
            </Link>
          </div>
        </div>

        <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-between">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Año de Trabajo</span>
            <button
              type="button"
              onClick={() => setEditingYear((current) => !current)}
              className={`text-[11px] font-semibold px-2 py-0.5 rounded transition ${
                editingYear
                  ? 'text-rose-600 bg-rose-50'
                  : 'text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100'
              }`}
            >
              {editingYear ? 'Cancelar' : 'Cambiar ejercicio contable'}
            </button>
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              saveYear();
            }}
            className="flex items-center space-x-2"
          >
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
                type="submit"
                disabled={busy}
                className="text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg shadow-sm transition whitespace-nowrap"
              >
                Guardar
              </button>
            )}
          </form>
        </div>
      </div>

      {pendingCount > 0 && (
        <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between text-amber-900">
          <div className="text-left text-sm flex items-center space-x-3">
            <div className="p-2 bg-amber-500 text-white rounded-lg">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <div>
              <span className="font-bold block">¡Atención!</span>
              Tienes <span className="font-extrabold">{pendingCount}</span> documento(s) sin contabilizar en este periodo.
            </div>
          </div>
          <div>
            <Link
              to="/vc-documents/pendientes"
              className="text-xs font-semibold bg-amber-600 text-white px-3.5 py-2 rounded-lg hover:bg-amber-700 transition shadow-sm whitespace-nowrap"
            >
              Contabilizar
            </Link>
          </div>
        </div>
      )}

      <div className="text-center mb-8">
        <h1 className="text-2xl font-extrabold text-slate-800 tracking-tight">Sistema Contable</h1>
        <p className="text-sm text-slate-500 mt-1">Selecciona una opción para gestionar tu contabilidad</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="group p-6 bg-white border border-slate-200 rounded-2xl hover:border-indigo-500 hover:shadow-lg transition text-left flex flex-col justify-between">
          <div>
            <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-4 group-hover:bg-indigo-600 group-hover:text-white transition">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
            </div>
            <h2 className="font-bold text-slate-800 group-hover:text-indigo-600 transition text-base mb-1">1. Ingreso Manual</h2>
            <p className="text-xs text-slate-500 leading-relaxed mb-4">Registro individual de documentos V/C y creación de asientos contables.</p>
          </div>
          <div className="space-y-2">
            <Link
              to="/ingress/manual"
              className="w-full text-xs font-semibold bg-indigo-50 text-indigo-700 p-2.5 rounded-lg hover:bg-indigo-600 hover:text-white transition flex items-center justify-between"
            >
              <span>Menú Ingreso Manual</span> →
            </Link>
            <Link
              to="/accounting/manual-journals/create"
              className="w-full text-xs font-semibold bg-slate-900 text-white p-2.5 rounded-lg hover:bg-slate-800 transition flex items-center justify-between"
            >
              <span>+ Nuevo Asiento Directo</span> →
            </Link>
          </div>
        </div>

        <Link
          to="/ingress/import"
          className="group p-6 bg-white border border-slate-200 rounded-2xl hover:border-green-500 hover:shadow-lg transition text-left flex flex-col justify-between"
        >
          <div>
            <div className="w-12 h-12 rounded-xl bg-green-50 text-green-600 flex items-center justify-center mb-4 group-hover:bg-green-600 group-hover:text-white transition">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
              </svg>
            </div>
            <h2 className="font-bold text-slate-800 group-hover:text-green-600 transition text-base mb-1">2. Importador</h2>
            <p className="text-xs text-slate-500 leading-relaxed">Carga masiva de documentos mediante archivos CSV.</p>
          </div>
          <span className="text-xs font-semibold text-green-600 mt-6 flex items-center">
            Cargar →
          </span>
        </Link>

        <Link
          to="/reports/analytics"
          className="group p-6 bg-white border border-slate-200 rounded-2xl hover:border-purple-500 hover:shadow-lg transition text-left flex flex-col justify-between"
        >
          <div>
            <div className="w-12 h-12 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center mb-4 group-hover:bg-purple-600 group-hover:text-white transition">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
              </svg>
            </div>
            <h2 className="font-bold text-slate-800 group-hover:text-purple-600 transition text-base mb-1">3. Reportes y Análisis</h2>
            <p className="text-xs text-slate-500 leading-relaxed">Balances, auditoría V/C, cobros y pagos y asientos del sistema.</p>
          </div>
          <span className="text-xs font-semibold text-purple-600 mt-6 flex items-center">
            Ver módulos →
          </span>
        </Link>
      </div>

      <div className="mt-8 pt-4 border-t border-slate-200 flex flex-col sm:flex-row justify-between items-center gap-3 text-xs text-slate-400">
        <p>Sistema Contable v{APP_VERSION}</p>
        <div className="flex items-center space-x-4">
          <span>Desarrollado para gestión contable eficiente</span>
          <Link
            to="/system/config"
            className="font-semibold text-indigo-600 hover:text-indigo-800 transition inline-flex items-center space-x-1"
            title="Configuración del sistema"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            <span>Configuración</span>
          </Link>
        </div>
      </div>

      <footer
        className="fixed bottom-0 left-0 right-0 flex flex-wrap items-center justify-center border-t border-slate-200 bg-white px-4 py-2 text-center text-[11px] text-slate-500 shadow-top"
        style={{ gap: '6px 24px', lineHeight: 1.4, zIndex: 9997 }}
      >
        <span>Versión {APP_VERSION} · Última actualización: 05-12-2026</span>
        <span className="inline-flex items-center" style={{ gap: 6 }}>
          <svg
            style={{ width: 14, height: 14, flex: 'none' }}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M4 4h16a2 2 0 012 2v12a2 2 0 01-2 2H4a2 2 0 01-2-2V6a2 2 0 012-2z" />
            <path d="M22 6l-10 7L2 6" />
          </svg>
          <span>Desarrollado gratuitamente para todos. ¿Encontraste algún Bug en el sistema o te gustaría que implementaramos alguna funcionalidad nueva? ¡Es gratis!, escríbeme a:</span>
          <a
            href="mailto:sistemas@tributacion-nacional.cl"
            className="font-semibold text-indigo-600"
            style={{ textDecoration: 'none' }}
          >
            sistemas@tributacion-nacional.cl
          </a>
        </span>
      </footer>
    </div>
  );
}
