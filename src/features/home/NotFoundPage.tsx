import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-8 text-center">
      <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">Error 404</p>
      <h1 className="mt-2 text-2xl font-extrabold text-slate-800 tracking-tight">
        Página no encontrada
      </h1>
      <p className="mt-2 text-sm text-slate-500">
        La ruta solicitada no existe o ya no está disponible.
      </p>
      <Link
        to="/"
        className="mt-6 text-xs font-semibold bg-indigo-600 text-white px-5 py-2.5 rounded-lg hover:bg-indigo-700"
      >
        Volver al inicio
      </Link>
    </div>
  );
}
