import { Link } from 'react-router-dom';
import { PageHeader } from '../../components';
import { activeOwner } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import { systemSecondaryButton } from './config/buttonClasses';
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
          <Link to="/system/config?tab=tributario&sub=patrones" className={`${systemSecondaryButton} inline-block`}>
            ← Volver
          </Link>
        }
      />
      <TaxPatternsPanel />
    </div>
  );
}
