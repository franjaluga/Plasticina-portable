import { useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { FlashMessages, Icon, Modal } from '../components';
import { CountrySelector } from '../features/home/CountrySelector';
import { ModuleDisabledPage } from '../features/home/ModuleDisabledPage';
import { isModuleEnabled, moduleForPath } from '../lib/modules';
import { THEMES } from '../lib/theme';
import type { ThemeId } from '../lib/theme';
import { useApp } from '../state/AppContext';
import { useTheme } from '../state/ThemeContext';

export function AppShell() {
  const { messages, dismiss, snapshot, loadError, retryLoad } = useApp();
  const { theme, setTheme } = useTheme();
  const location = useLocation();
  const [helpOpen, setHelpOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const isHome = location.pathname === '/';
  const needsCountry = Boolean(snapshot && !snapshot.settings.country);
  const disabledModule = snapshot
    ? (() => {
      const moduleId = moduleForPath(location.pathname);
      return moduleId && !isModuleEnabled(snapshot.settings, moduleId) ? moduleId : null;
    })()
    : null;

  const selectTheme = (next: ThemeId) => {
    setTheme(next);
    setThemeOpen(false);
  };

  return (
    <div className="min-h-screen pb-16">
      <div className="fixed right-0 top-0 z-40 p-4">
        <FlashMessages messages={messages} onDismiss={dismiss} className="w-80 mb-0" />
      </div>

      {loadError && !snapshot ? (
        <div className="mx-auto max-w-xl px-6 py-16 text-center">
          <h1 className="mb-3 text-lg font-bold text-slate-800">No se pudo cargar la información</h1>
          <p className="mb-6 text-sm text-slate-600">{loadError}</p>
          <button
            type="button"
            onClick={retryLoad}
            className="rounded bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow transition hover:bg-indigo-700"
          >
            Reintentar
          </button>
        </div>
      ) : needsCountry ? (
        <CountrySelector />
      ) : disabledModule ? (
        <ModuleDisabledPage moduleId={disabledModule} />
      ) : (
        <Outlet />
      )}

      {!needsCountry && !isHome && (
        <Link
          to="/"
          className="fixed right-4 top-[72px] z-30 flex h-10 w-10 items-center justify-center rounded-full bg-indigo-600 text-on-accent shadow transition hover:bg-indigo-700"
          aria-label="Ir al inicio"
          title="Inicio"
        >
          <Icon name="home" className="h-5 w-5" />
        </Link>
      )}

      {/* Contenedor flotante en la esquina inferior derecha con los botones juntos y separados por espacio */}
      {!needsCountry && (
      <div className="fixed bottom-16 right-5 z-30 flex items-center gap-3">
        <button
          type="button"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-600 p-0 text-on-accent shadow transition hover:bg-indigo-700"
          aria-label="Cambiar tema"
          title="Tema"
          onClick={() => setThemeOpen(true)}
        >
          <Icon name="palette" className="h-5 w-5" />
        </button>

        <button
          type="button"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-600 p-0 text-on-accent shadow transition hover:bg-indigo-700"
          aria-label="Ayuda"
          title="Mini guía del sistema"
          onClick={() => setHelpOpen(true)}
        >
          <Icon name="help" className="h-5 w-5" />
        </button>
      </div>
      )}

      <Modal open={themeOpen} title="Tema" onClose={() => setThemeOpen(false)}>
        <p className="mb-4 text-xs text-slate-500">Selecciona el color de la aplicación.</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {THEMES.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-label={`Tema ${item.name}`}
              aria-pressed={theme === item.id}
              onClick={() => selectTheme(item.id)}
              className={`flex items-center gap-3 rounded-xl border px-3 py-3 text-left transition hover:bg-slate-50 ${
                theme === item.id ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 bg-white'
              }`}
            >
              <span className="h-6 w-6 rounded-full border border-white shadow-sm" style={{ backgroundColor: item.color }} />
              <span className={`text-xs font-semibold ${theme === item.id ? 'text-indigo-700' : 'text-slate-700'}`}>{item.name}</span>
            </button>
          ))}
        </div>
      </Modal>

      <Modal open={helpOpen} title="Guía rápida" onClose={() => setHelpOpen(false)}>
        <ol className="space-y-4 text-xs leading-relaxed text-slate-600">
          <li className="flex items-start gap-3">
            <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-indigo-50 text-[11px] font-bold text-indigo-600">1</span>
            <span>Selecciona la empresa activa desde el inicio o desde Empresas.</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-indigo-50 text-[11px] font-bold text-indigo-600">2</span>
            <span>Ingresa documentos manualmente o imports CSV desde Ingreso.</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-indigo-50 text-[11px] font-bold text-indigo-600">3</span>
            <span>Contabiliza documentos pendientes asignando la cuenta de Neto.</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-indigo-50 text-[11px] font-bold text-indigo-600">4</span>
            <span>Revisa asientos, reportes y balances desde Contabilidad.</span>
          </li>
        </ol>
      </Modal>
    </div>
  );
}