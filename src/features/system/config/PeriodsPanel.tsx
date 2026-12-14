import { useState } from 'react';
import { Card, CardBody, CardHeader, Modal, inputClass } from '../../../components';
import { yearOptions } from '../../../lib/format';
import { activeOwner } from '../../../lib/selectors';
import { useApp } from '../../../state/AppContext';

export function PeriodsPanel() {
  const { snapshot, run, busy, flash } = useApp();
  const [periodYear, setPeriodYear] = useState<number | null>(null);
  const [reopenTarget, setReopenTarget] = useState<{ year: number } | null>(null);

  if (!snapshot) return null;

  const owner = activeOwner(snapshot);
  const selectedYear = periodYear ?? snapshot.settings.workingYear;
  const closedPeriods = owner
    ? (snapshot.periods ?? [])
      .filter((period) => period.ownerId === owner.id && period.reopenedAt === null)
      .sort((left, right) => right.year - left.year)
    : [];
  const selectedClosed = closedPeriods.some((period) => period.year === selectedYear);

  const handleClosePeriod = () => {
    void run('closePeriod', { year: selectedYear })
      .then(() => flash('success', `Año ${selectedYear} cerrado correctamente.`))
      .catch(() => {});
  };

  const handleReopenPeriod = () => {
    if (!reopenTarget) return;
    void run('reopenPeriod', reopenTarget)
      .then(() => {
        flash('success', `Año ${reopenTarget.year} reabierto.`);
        setReopenTarget(null);
      })
      .catch(() => {});
  };

  const buttonClass = 'px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-slate-50 disabled:opacity-60';

  return (
    <>
      <Card>
        <CardHeader title="Cierre de períodos" />
        <CardBody>
          <p className="mb-3 text-xs text-slate-500">
            Un año cerrado no admite nuevos movimientos ni ediciones. El cierre es secuencial:
            debes cerrar primero los años anteriores.
          </p>
          <div className="mb-4 flex flex-wrap gap-2">
            <select
              aria-label="Año del periodo"
              className={`${inputClass} w-28`}
              value={selectedYear}
              onChange={(event) => setPeriodYear(Number(event.currentTarget.value))}
            >
              {yearOptions(owner?.startYear ?? selectedYear, selectedYear + 1).map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy || selectedClosed || !owner}
              onClick={handleClosePeriod}
              className="px-3 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60"
            >
              Cerrar año
            </button>
          </div>
          {closedPeriods.length === 0 ? (
            <p className="text-xs text-slate-500">No hay períodos cerrados para la empresa activa.</p>
          ) : (
            <ul className="space-y-1 text-xs text-slate-700">
              {closedPeriods.map((period) => (
                <li key={period.id} className="flex items-center justify-between gap-3 rounded border border-slate-200 px-2 py-1">
                  <span>
                    {period.year} · Cerrado el {period.closedAt.slice(0, 10)}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setReopenTarget({ year: period.year })}
                    className="font-semibold text-indigo-600 hover:underline disabled:opacity-60"
                  >
                    Reabrir
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Modal
        open={reopenTarget !== null}
        title="Reabrir período"
        onClose={() => setReopenTarget(null)}
        footer={
          <>
            <button type="button" onClick={() => setReopenTarget(null)} className={buttonClass}>
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleReopenPeriod}
              className="px-3 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60"
            >
              Confirmar reapertura
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-700">
          Al reabrir el año se permitirán nuevos movimientos y ediciones con fecha en ese año.
          Los reportes emitidos con anterioridad podrían variar. ¿Deseas continuar?
        </p>
      </Modal>
    </>
  );
}
