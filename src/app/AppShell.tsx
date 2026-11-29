import { useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { FlashMessages, Modal } from '../components';
import { useApp } from '../state/AppContext';

export function AppShell() {
  const { snapshot, messages, dismiss } = useApp();
  const location = useLocation();
  const [helpOpen, setHelpOpen] = useState(false);
  const isHome = location.pathname === '/';

  return (
    <div className="min-h-screen pb-16">
      <div className="fixed right-0 top-0 z-40 p-4">
        <FlashMessages messages={messages} onDismiss={dismiss} className="w-80 mb-0" />
      </div>

      <Outlet />

      {!isHome && (
        <Link
          to="/"
          className="fixed right-4 top-[72px] z-30 flex h-10 w-10 items-center justify-center rounded-full bg-indigo-600 text-white shadow transition hover:bg-indigo-700"
          aria-label="Ir al inicio"
          title="Inicio"
        >
          <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
          </svg>
        </Link>
      )}

      <button
        type="button"
        className="fixed bottom-16 right-5 z-30 flex h-10 w-10 items-center justify-center rounded-full bg-indigo-600 p-0 text-white shadow transition hover:bg-indigo-700"
        aria-label="Ayuda"
        title="Mini guía del sistema"
        onClick={() => setHelpOpen(true)}
      >
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 22a10 10 0 100-20 10 10 0 000 20zM9.6 9a2.5 2.5 0 114.1 1.9c-.9.7-1.7 1.2-1.7 2.4M12 17h.01" />
        </svg>
      </button>

      {!isHome && (
        <footer className="fixed bottom-0 left-0 right-0 z-20 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 border-t border-slate-200 bg-white px-4 py-2 text-center text-[11px] leading-tight text-slate-500 shadow-top">
          Plasticina {snapshot ? `· Ejercicio ${snapshot.settings.workingYear}` : ''} · Contacto:
          soporte@plasticina.local
        </footer>
      )}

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
