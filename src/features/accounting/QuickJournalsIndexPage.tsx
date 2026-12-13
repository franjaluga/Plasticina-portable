import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Card, CardBody, CardHeader, EmptyState, PageHeader } from '../../components';
import { isModuleEnabled } from '../../lib/modules';
import { BUILTIN_JOURNAL_TEMPLATES, missingTemplateAccounts } from '../../lib/journalTemplates';
import type { BuiltinJournalTemplate } from '../../lib/journalTemplates';
import { accountsFor, activeOwner } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';

interface BaseTemplateCardProps {
  template: BuiltinJournalTemplate;
  accounts: ReadonlyArray<{ code: string; name: string }>;
  hasOwner: boolean;
  onUse: (amount: number) => void;
  onClone: () => void;
}

function BaseTemplateCard({ template, accounts, hasOwner, onUse, onClone }: BaseTemplateCardProps) {
  const [amount, setAmount] = useState('');
  const accountNames = new Map(accounts.map((account) => [String(account.code), account.name]));
  const missing = missingTemplateAccounts(template, accounts);
  const amountValid = /^\d+$/.test(amount.trim()) && Number(amount) > 0;
  const canClone = hasOwner && missing.length === 0;
  const canUse = canClone && amountValid;

  return (
    <Card>
      <CardHeader title={template.label} />
      <CardBody>
        <p className="text-xs text-slate-500">{template.description}</p>
        <ul className="mt-2 space-y-0.5 text-[11px] text-slate-500">
          {template.items.map((item, index) => (
            <li key={`${item.accountCode}-${index}`}>
              <span className={`font-semibold ${item.side === 'debit' ? 'text-indigo-600' : 'text-emerald-600'}`}>
                {item.side === 'debit' ? 'Debe' : 'Haber'}
              </span>{' '}
              <span className="font-mono">{item.accountCode}</span>
              {accountNames.get(item.accountCode) ? ` ${accountNames.get(item.accountCode)}` : ''}
            </li>
          ))}
        </ul>
        {!hasOwner ? (
          <p className="mt-3 text-[11px] font-semibold text-amber-700">
            Selecciona una empresa activa para usar esta plantilla.
          </p>
        ) : missing.length > 0 ? (
          <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700">
            Te falta {missing.length === 1 ? 'la cuenta' : 'las cuentas'} {missing.join(', ')} en esta empresa.
          </p>
        ) : null}
        <label className="mt-3 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          Monto
          <input
            type="number"
            min="1"
            step="1"
            aria-label={`Monto de ${template.label}`}
            value={amount}
            onChange={(event) => setAmount(event.currentTarget.value)}
            className="mt-1 block w-36 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800"
            placeholder="Entero CLP"
          />
        </label>
        {amount.trim() !== '' && !amountValid && (
          <p className="mt-1 text-[11px] font-semibold text-red-600">El monto debe ser un entero mayor a 0.</p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!canUse}
            onClick={() => onUse(Number(amount))}
            className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Usar plantilla
          </button>
          <button
            type="button"
            disabled={!canClone}
            onClick={onClone}
            className="rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Clonar como plantilla
          </button>
        </div>
      </CardBody>
    </Card>
  );
}

export function QuickJournalsIndexPage() {
  const { snapshot } = useApp();
  const navigate = useNavigate();

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const ivaEnabled = isModuleEnabled(snapshot.settings, 'quick-journals');
  const owner = activeOwner(snapshot);
  const ownerId = snapshot.settings.activeOwnerId;
  const accounts = accountsFor(snapshot);
  const shortcutCount = (snapshot.journalShortcuts ?? [])
    .filter((shortcut) => shortcut.scope === 'all' || shortcut.ownerId === ownerId)
    .length;

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Asientos Rápidos"
        subtitle="Centralizaciones automáticas y plantillas propias de asientos"
        backHref="/"
      />
      {!ivaEnabled ? (
        <EmptyState
          title="Sin asientos rápidos configurados"
          description="Activa «Centralización IVA» en Módulos para ver sus asientos rápidos."
          action={
            <Link
              to="/system/config?tab=modulos"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Abrir Configuración
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader title="IVA mensual" />
            <CardBody>
              <p className="text-xs text-slate-500">
                Genera un asiento único por mes con el IVA débito y crédito, aplica el remanente del mes
                anterior reajustado por UTM y determina el pago o nuevo remanente.
              </p>
              <Link
                to="/accounting/quick-journals/iva"
                className="mt-4 inline-block px-3 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700"
              >
                Abrir centralización IVA
              </Link>
            </CardBody>
          </Card>
          {BUILTIN_JOURNAL_TEMPLATES.map((template) => (
            <BaseTemplateCard
              key={template.key}
              template={template}
              accounts={accounts}
              hasOwner={owner !== null}
              onUse={(amount) => navigate('/accounting/manual-journals/create', {
                state: { builtinTemplate: template.key, amount },
              })}
              onClone={() => navigate('/accounting/quick-journals/custom/new', {
                state: { cloneTemplate: template.key },
              })}
            />
          ))}
          <Card>
            <CardHeader title="Asientos rápidos personalizados" />
            <CardBody>
              <p className="text-xs text-slate-500">
                Crea tus propias plantillas con cuentas fijas, montos variables al Debe o Haber y una
                glosa prefabricada. Compártelas con esta empresa o con todas, y úsalas en el asiento
                contable manual.
              </p>
              <p className="mt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                {shortcutCount} plantilla(s) disponible(s) para la empresa activa
              </p>
              <Link
                to="/accounting/quick-journals/custom"
                className="mt-4 inline-block px-3 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700"
              >
                Administrar plantillas
              </Link>
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}
