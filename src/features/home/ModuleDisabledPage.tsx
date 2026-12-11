import { Link } from 'react-router-dom';
import { moduleById } from '../../lib/modules';

export function ModuleDisabledPage({ moduleId }: { moduleId: string }) {
  const module = moduleById(moduleId);
  const label = module?.label ?? 'Módulo';

  return (
    <div className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center px-6 py-12 text-center">
      <p className="text-xs font-bold uppercase tracking-wider text-amber-600">Módulo deshabilitado</p>
      <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-800">{label}</h1>
      <p className="mt-3 text-sm leading-relaxed text-slate-600">
        Este módulo está deshabilitado en la configuración de la aplicación.
        {module ? ` ${module.description}` : ''} Los datos existentes se conservan.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link
          to="/system/config?tab=modulos"
          className="rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          Abrir Configuración
        </Link>
        <Link
          to="/"
          className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          Volver al inicio
        </Link>
      </div>
    </div>
  );
}
