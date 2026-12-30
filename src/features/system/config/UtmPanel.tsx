import { useEffect, useState } from 'react';
import { Card, CardBody, CardHeader, inputClass } from '../../../components';
import { monthName, yearOptions } from '../../../lib/format';
import { activeOwner } from '../../../lib/selectors';
import { useApp } from '../../../state/AppContext';
import type { Snapshot } from '../../../types/api';
import { systemPrimaryButton, systemSecondaryButton } from './buttonClasses';

function utmValuesForSnapshot(snapshot: Snapshot, year: number): Record<number, string> {
  const next: Record<number, string> = {};
  for (let month = 1; month <= 12; month += 1) {
    next[month] = snapshot.settings.utmValues?.[`utm_${year}_${String(month).padStart(2, '0')}`] ?? '';
  }
  return next;
}

export function UtmPanel() {
  const { snapshot, run, busy, flash } = useApp();
  const workingYear = snapshot?.settings.workingYear ?? new Date().getFullYear();
  const owner = snapshot ? activeOwner(snapshot) : null;
  const [year, setYear] = useState(workingYear);
  const [values, setValues] = useState<Record<number, string>>({});
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    setYear(workingYear);
    setEditing(false);
  }, [workingYear]);

  useEffect(() => {
    if (!snapshot) return;
    setValues(utmValuesForSnapshot(snapshot, year));
  }, [snapshot, year]);

  if (!snapshot) return null;

  const minYear = owner?.startYear ?? year;
  const maxYear = Math.max(year, workingYear, new Date().getFullYear(), minYear);
  const configuredMonths = Array.from({ length: 12 }, (_, index) => index + 1).filter((month) => (values[month] ?? '').trim() !== '');
  const missingMonths = Array.from({ length: 12 }, (_, index) => index + 1).filter((month) => (values[month] ?? '').trim() === '');
  const save = () => {
    const payload: Record<string, string> = {};
    for (let month = 1; month <= 12; month += 1) {
      const value = (values[month] ?? '').trim();
      if (value !== '') payload[String(month)] = value;
    }
    void run('setUtmYear', { year, values: payload })
      .then(() => {
        setEditing(false);
        flash('success', `UTM del año ${year} actualizadas.`);
      })
      .catch(() => {});
  };
  const cancel = () => {
    setValues(utmValuesForSnapshot(snapshot, year));
    setEditing(false);
  };

  return (
    <Card>
      <CardHeader
        title="UTM por mes"
        subtitle={`${year}: ${configuredMonths.length} de 12 meses configurados`}
        actions={editing ? (
          <>
            <button type="button" onClick={cancel} className={systemSecondaryButton}>
              Cancelar
            </button>
            <button type="button" disabled={busy} onClick={save} className={systemPrimaryButton}>
              Guardar UTM
            </button>
          </>
        ) : (
          <button type="button" disabled={busy} onClick={() => setEditing(true)} className={systemSecondaryButton}>
            Editar UTM
          </button>
        )}
      />
      <CardBody>
        <p className="mb-3 text-xs text-slate-500">
          {editing
            ? 'Ingresa la UTM de cada mes como número entero. Deja un mes vacío para eliminarlo.'
            : year === 2026
              ? 'Los valores 2026 vienen precargados. Pulsa Editar UTM solo si necesitas modificarlos.'
              : 'Valores usados para reajustar el remanente de IVA del mes anterior. Pulsa Editar UTM para modificarlos.'}
        </p>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <select
            aria-label="Año de la UTM"
            className={`${inputClass} w-28`}
            value={year}
            disabled={editing || busy}
            onChange={(event) => {
              setYear(Number(event.currentTarget.value));
              setEditing(false);
            }}
          >
            {yearOptions(minYear, maxYear + 1).map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
          {missingMonths.length > 0 ? (
            <span className="text-[11px] font-semibold text-amber-700">
              Sin configurar: {missingMonths.map((month) => monthName(month)).join(', ')}
            </span>
          ) : (
            <span className="text-[11px] font-semibold text-emerald-700">Año completo</span>
          )}
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
            <div key={month} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {monthName(month)}
              </span>
              {editing ? (
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  aria-label={monthName(month)}
                  className={`${inputClass} w-28 text-right`}
                  placeholder="0"
                  value={values[month] ?? ''}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setValues((current) => ({ ...current, [month]: value }));
                  }}
                />
              ) : (
                <span className={`text-sm font-semibold ${values[month] ? 'text-slate-800' : 'text-amber-600'}`}>
                  {values[month] || 'Sin configurar'}
                </span>
              )}
            </div>
          ))}
        </div>
      </CardBody>
    </Card>
  );
}
