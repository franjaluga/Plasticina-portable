import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon, Select } from '../../components';
import type { SelectOption } from '../../components';
import { APP_VERSION } from '../../config/app';
import { currentYear, yearOptions } from '../../lib/format';
import { hubModules, isModuleEnabled } from '../../lib/modules';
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
  const documentsEnabled = isModuleEnabled(snapshot.settings, 'documents');
  const manualJournalsEnabled = isModuleEnabled(snapshot.settings, 'manual-journals');
  const quickJournalsEnabled = isModuleEnabled(snapshot.settings, 'quick-journals');
  const showIngreso = documentsEnabled || manualJournalsEnabled || quickJournalsEnabled;
  const showImportador = documentsEnabled;
  const showReportes = hubModules().some((module) => isModuleEnabled(snapshot.settings, module.id));
  const cardCount = Number(showIngreso) + Number(showImportador) + Number(showReportes);
  const gridClass = cardCount >= 3 ? 'md:grid-cols-3' : cardCount === 2 ? 'md:grid-cols-2' : 'md:grid-cols-1';
  const ingressNumber = showIngreso ? 1 : 0;
  const importNumber = showImportador ? ingressNumber + 1 : 0;
  const reportNumber = showReportes ? ingressNumber + Number(showImportador) + 1 : 0;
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
            <div className="p-2 bg-indigo-600 text-on-accent rounded-lg">
              <Icon name="user" className="w-5 h-5" />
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

      {documentsEnabled && pendingCount > 0 && (
        <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between text-amber-900">
          <div className="text-left text-sm flex items-center space-x-3">
            <div className="p-2 bg-amber-500 text-white rounded-lg">
              <Icon name="warning" className="w-5 h-5" />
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

      {cardCount === 0 ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
          <h2 className="text-base font-bold text-amber-900">No hay módulos habilitados</h2>
          <p className="mt-2 text-xs text-amber-800">
            Activa al menos un módulo en Configuración para comenzar a usar la aplicación.
          </p>
          <Link
            to="/system/config"
            className="mt-4 inline-block rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
          >
            Abrir Configuración
          </Link>
        </div>
      ) : (
        <div className={`grid grid-cols-1 ${gridClass} gap-6`}>
          {showIngreso && (
            <div className="group p-6 bg-white border border-slate-200 rounded-2xl hover:border-indigo-500 hover:shadow-lg transition text-left flex flex-col justify-between">
              <div>
                <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-4 group-hover:bg-indigo-600 group-hover:text-on-accent transition">
                  <Icon name="edit" className="w-6 h-6" />
                </div>
                <h2 className="font-bold text-slate-800 group-hover:text-indigo-600 transition text-base mb-1">
                  {ingressNumber}. {documentsEnabled ? 'Ingreso Manual' : 'Asientos contables'}
                </h2>
                <p className="text-xs text-slate-500 leading-relaxed mb-4">
                  {documentsEnabled
                    ? 'Registro individual de documentos V/C y creación de asientos contables.'
                    : 'Creación de asientos manuales y centralizaciones automáticas.'}
                </p>
              </div>
              <div className="space-y-2">
                {documentsEnabled && (
                  <Link
                    to="/ingress/manual"
                    className="w-full text-xs font-semibold bg-indigo-50 text-indigo-700 p-2.5 rounded-lg hover:bg-indigo-600 hover:text-white transition flex items-center justify-between"
                  >
                    <span>Ingresar documentos manualmente</span> →
                  </Link>
                )}
                {manualJournalsEnabled && (
                  <Link
                    to="/accounting/manual-journals/create"
                    className="w-full text-xs font-semibold bg-indigo-600 text-on-accent p-2.5 rounded-lg hover:bg-indigo-700 transition flex items-center justify-between"
                  >
                    <span>Nuevo asiento contable manual</span> →
                  </Link>
                )}
                {quickJournalsEnabled && (
                  <Link
                    to="/accounting/quick-journals"
                    className="w-full text-xs font-semibold bg-indigo-50 text-indigo-700 p-2.5 rounded-lg hover:bg-indigo-600 hover:text-white transition flex items-center justify-between"
                  >
                    <span>Nuevo Asiento contable automatizado</span> →
                  </Link>
                )}
              </div>
            </div>
          )}

          {showImportador && (
            <Link
              to="/ingress/import"
              className="group p-6 bg-white border border-slate-200 rounded-2xl hover:border-indigo-500 hover:shadow-lg transition text-left flex flex-col justify-between"
            >
              <div>
                <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-4 group-hover:bg-indigo-600 group-hover:text-on-accent transition">
                  <Icon name="upload" className="w-6 h-6" />
                </div>
                <h2 className="font-bold text-slate-800 group-hover:text-indigo-600 transition text-base mb-1">
                  {importNumber}. Importador
                </h2>
                <p className="text-xs text-slate-500 leading-relaxed">Carga masiva de documentos mediante archivos CSV.</p>
              </div>
              <span className="text-xs font-semibold text-indigo-600 mt-6 flex items-center">
                Cargar →
              </span>
            </Link>
          )}

          {showReportes && (
            <Link
              to="/reports/analytics"
              className="group p-6 bg-white border border-slate-200 rounded-2xl hover:border-indigo-500 hover:shadow-lg transition text-left flex flex-col justify-between"
            >
              <div>
                <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-4 group-hover:bg-indigo-600 group-hover:text-on-accent transition">
                  <Icon name="chart" className="w-6 h-6" />
                </div>
                <h2 className="font-bold text-slate-800 group-hover:text-indigo-600 transition text-base mb-1">
                  {reportNumber}. Reportes y Análisis
                </h2>
                <p className="text-xs text-slate-500 leading-relaxed">Balances, auditoría V/C, cobros y pagos y asientos del sistema.</p>
              </div>
              <span className="text-xs font-semibold text-indigo-600 mt-6 flex items-center">
                Ver módulos →
              </span>
            </Link>
          )}
        </div>
      )}

      <div className="mt-8 pt-4 border-t border-slate-200 flex flex-col sm:flex-row justify-between items-center gap-3 text-xs text-slate-400">
        <p>Sistema Contable v{APP_VERSION}</p>
        <div className="flex items-center space-x-4">
          <span>Desarrollado para gestión contable eficiente</span>
          <Link
            to="/system/config"
            className="font-semibold text-indigo-600 hover:text-indigo-800 transition inline-flex items-center space-x-1"
            title="Configuración del sistema"
          >
            <Icon name="settings" className="w-4 h-4" />
            <span>Configuración</span>
          </Link>
        </div>
      </div>

      <footer
        className="fixed bottom-0 left-0 right-0 flex flex-wrap items-center justify-center border-t border-slate-200 bg-white px-4 py-2 text-center text-[11px] text-slate-500 shadow-top"
        style={{ gap: '6px 24px', lineHeight: 1.4, zIndex: 9997 }}
      >
        <span>Versión {APP_VERSION}</span>
        <span className="inline-flex items-center" style={{ gap: 6 }}>
          <Icon name="mail" style={{ width: 14, height: 14, flex: 'none' }} />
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
