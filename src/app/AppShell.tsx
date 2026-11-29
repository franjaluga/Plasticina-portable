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
      <div className="fixed top-0 right-0 z-40 p-4">
        <FlashMessages messages={messages} onDismiss={dismiss} className="w-80 mb-0" />
      </div>

      <Outlet />

      {!isHome && (
        <Link
          to="/"
          className="fixed right-4 top-[72px] z-30 flex h-10 w-10 items-center justify-center rounded-full bg-white text-xs font-bold text-indigo-600 shadow-lg border border-gray-200"
          aria-label="Ir al inicio"
        >
          INICIO
        </Link>
      )}

      <button
        type="button"
        className="fixed bottom-16 right-5 z-30 flex h-10 w-10 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white shadow-lg"
        onClick={() => setHelpOpen(true)}
      >
        AYUDA
      </button>

      <footer className="fixed bottom-0 left-0 right-0 z-20 border-t border-gray-200 bg-white px-4 py-2 text-center text-[10px] text-slate-500">
        Plasticina {snapshot ? `· Ejercicio ${snapshot.settings.workingYear}` : ''} · Contacto:
        soporte@plasticina.local
      </footer>

      <Modal open={helpOpen} title="Guía rápida" onClose={() => setHelpOpen(false)}>
        <ul className="list-disc space-y-2 pl-5 text-xs text-slate-700">
          <li>Selecciona la empresa activa desde el inicio o desde Empresas.</li>
          <li>Ingresa documentos manualmente o imports CSV desde Ingreso.</li>
          <li>Contabiliza documentos pendientes asignando la cuenta de Neto.</li>
          <li>Revisa asientos, reportes y balances desde Contabilidad.</li>
        </ul>
      </Modal>
    </div>
  );
}
