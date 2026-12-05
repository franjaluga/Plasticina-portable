import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { AppRoutes } from './app/routes';
import { AppProvider } from './state/AppContext';
import { ThemeProvider } from './state/ThemeContext';
import { applyTheme, getStoredTheme } from './lib/theme';
import './styles/app.css';

applyTheme(getStoredTheme());

const root = document.getElementById('root')!;

if (!window.plasticina || typeof window.plasticina.call !== 'function') {
  createRoot(root).render(
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-8 text-center">
      <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-bold text-slate-800">Plasticina</h1>
        <p className="mt-3 text-sm text-slate-600">
          Esta aplicación debe abrirse desde Electron. Ejecuta <code>npm start</code> o usa un
          artefacto generado; el archivo <code>dist/index.html</code> no funciona suelto en el
          navegador.
        </p>
      </div>
    </div>,
  );
} else {
  createRoot(root).render(
    <StrictMode>
      <HashRouter>
        <ThemeProvider>
          <AppProvider>
            <AppRoutes />
          </AppProvider>
        </ThemeProvider>
      </HashRouter>
    </StrictMode>,
  );
}
