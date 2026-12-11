import { useEffect, useState } from 'react';
import { Card, CardBody, CardHeader, inputClass } from '../../../components';
import { monthName, yearOptions } from '../../../lib/format';
import { activeOwner } from '../../../lib/selectors';
import { useApp } from '../../../state/AppContext';
import type { Snapshot } from '../../../types/api';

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
        actions={editing ? (
          <>
            <button
              type="button"
              onClick={cancel}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={save}
              className="px-3 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60"
            >
              Guardar UTM
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => setEditing(true)}
            className="px-3 py-2 text-xs font-semibold text-indigo-600 border border-indigo-200 rounded-lg hover:bg-indigo-50 disabled:opacity-60"
          >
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
        </div>
        <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
          {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => (
            <div key={month} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {monthName(month)}
              </span>
              {editing ? (
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  aria-label={monthName(month)}
                  className={`${inputClass} w-40 text-right`}
                  placeholder="0"
                  value={values[month] ?? ''}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setValues((current) => ({ ...current, [month]: value }));
                  }}
                />
              ) : (
                <span className={`text-sm font-semibold ${values[month] ? 'text-slate-800' : 'text-slate-400'}`}>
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
