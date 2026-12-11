import { Link } from 'react-router-dom';
import { PageHeader } from '../../components';
import { activeOwner } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import { TaxPatternsPanel } from './TaxPatternsPanel';

export function OtherTaxPatternsPage() {
  const { snapshot } = useApp();
  const owner = snapshot ? activeOwner(snapshot) : null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        title="Patrones de otros impuestos"
        subtitle={owner ? `Empresa: ${owner.name} · RUT: ${owner.rut}` : undefined}
        actions={
          <Link
            to="/system/config?tab=tributario&sub=patrones"
            className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            ← Volver
          </Link>
        }
      />
      <TaxPatternsPanel />
    </div>
  );
}
