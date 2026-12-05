import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardBody, PageHeader, inputClass } from '../../components';
import { NIIF_ESF_CLASSIFICATIONS, resolveNiifEsfMapping } from '../../lib/niifEsf';
import { accountsFor, activeOwner } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

export function NiifEsfMappingPage() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const [mappingDraft, setMappingDraft] = useState<Record<string, string>>({});
  const [query, setQuery] = useState('');
  const [dirty, setDirty] = useState(false);

  const owner = snapshot ? activeOwner(snapshot) : null;
  const ownerAccounts = useMemo(
    () => (snapshot ? accountsFor(snapshot, snapshot.settings.activeOwnerId) : []),
    [snapshot],
  );

  useEffect(() => {
    if (!snapshot) return;
    setMappingDraft(resolveNiifEsfMapping(ownerAccounts, snapshot.settings.niifEsfMapping));
    setDirty(false);
  }, [snapshot, ownerAccounts]);

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const classificationOptions = [
    { value: '', label: 'Sin clasificar' },
    ...NIIF_ESF_CLASSIFICATIONS.map((item) => ({ value: item.id, label: item.label })),
  ];
  const normalizedQuery = query.trim().toLowerCase();
  const filteredAccounts = ownerAccounts.filter((account) => {
    if (!normalizedQuery) return true;
    return account.code.toLowerCase().includes(normalizedQuery) || account.name.toLowerCase().includes(normalizedQuery);
  });
  const unclassifiedCount = ownerAccounts.filter((account) => !mappingDraft[String(account.id)]).length;

  const saveMapping = () => {
    const clean: Record<string, string> = {};
    Object.entries(mappingDraft).forEach(([accountId, classificationId]) => {
      if (classificationId) clean[accountId] = classificationId;
    });
    void run('setNiifEsfMapping', { mapping: clean })
      .then(() => {
        flash('success', 'Equivalencias NIIF guardadas correctamente.');
        setDirty(false);
        navigate('/reports/financial-position-niif/context');
      })
      .catch(() => {});
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Equivalencias de cuentas NIIF"
        subtitle="Estado de situación financiera. Asigna cada cuenta del plan activo a una clasificación ESF."
        backHref="/reports/financial-position-niif/context"
        backLabel="Volver"
      />

      <div className="sticky top-0 z-20 mb-4 rounded-xl border border-slate-200 bg-white/95 p-4 shadow-sm backdrop-blur">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex-1">
            <label htmlFor="niifEsfMapQuery" className="mb-1 block text-xs font-semibold text-slate-700">Buscar cuenta</label>
            <input
              id="niifEsfMapQuery"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
              placeholder="Buscar por código o nombre"
              className={inputClass}
            />
            <p className="mt-2 text-xs text-slate-500">
              Mostrando {filteredAccounts.length} de {ownerAccounts.length} cuentas · {unclassifiedCount} sin clasificar
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => navigate('/reports/financial-position-niif/context')}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-slate-50"
            >
              Volver
            </button>
            <button
              type="button"
              disabled={busy || !dirty}
              onClick={saveMapping}
              className="px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
            >
              Guardar equivalencias
            </button>
          </div>
        </div>
      </div>

      <Card>
        <CardBody className="p-0">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
            <p className="text-xs text-slate-500">
              La clasificación se guarda por empresa activa. El sistema agrupa automáticamente en corriente/no corriente según la naturaleza de la cuenta.
            </p>
            {owner && <p className="mt-1 text-xs text-slate-500">Empresa activa: {owner.name}</p>}
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 sticky top-[124px] z-10 shadow-[0_1px_0_0_rgba(226,232,240,1)]">
              <tr>
                <th className="px-4 py-3 border-b border-slate-200 w-36">Cuenta</th>
                <th className="px-4 py-3 border-b border-slate-200">Nombre</th>
                <th className="px-4 py-3 border-b border-slate-200 min-w-[22rem]">Clasificación ESF</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAccounts.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-8 text-center text-sm text-slate-500">No hay cuentas que coincidan con la búsqueda.</td>
                </tr>
              ) : filteredAccounts.map((account) => (
                <tr key={account.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2 font-mono text-slate-700">{account.code}</td>
                  <td className="px-4 py-2 text-slate-800">{account.name}</td>
                  <td className="px-4 py-2">
                    <select
                      className={inputClass}
                      value={mappingDraft[String(account.id)] ?? ''}
                      onChange={(event) => {
                        const value = event.currentTarget.value;
                        setMappingDraft((current) => ({ ...current, [String(account.id)]: value }));
                        setDirty(true);
                      }}
                    >
                      {classificationOptions.map((option) => (
                        <option key={option.value || 'none'} value={option.value}>{option.label}</option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>
    </div>
  );
}
