import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardBody, CardHeader, Field, FormActions, PageHeader, inputClass } from '../../components';
import { today } from '../../lib/format';
import { useApp } from '../../state/AppContext';

function monthBounds(reference: string) {
  const date = new Date(`${reference}T00:00:00`);
  const year = date.getFullYear();
  const month = date.getMonth();
  const first = new Date(year, month, 1);
  const last = new Date(year, month + 1, 0);
  const pad = (value: number) => String(value).padStart(2, '0');
  return {
    from: `${first.getFullYear()}-${pad(first.getMonth() + 1)}-${pad(first.getDate())}`,
    to: `${last.getFullYear()}-${pad(last.getMonth() + 1)}-${pad(last.getDate())}`,
  };
}

export function JournalBookContextPage() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const bounds = monthBounds(today());
  const [dateFrom, setDateFrom] = useState(bounds.from);
  const [dateTo, setDateTo] = useState(bounds.to);

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!dateFrom || !dateTo) {
      flash('error', 'Debes seleccionar fecha de inicio y término.');
      return;
    }
    if (dateFrom > dateTo) {
      flash('error', 'La fecha de inicio no puede ser mayor que la fecha de término.');
      return;
    }
    const params = new URLSearchParams({ date_from: dateFrom, date_to: dateTo });
    navigate(`/reports/journal-book?${params.toString()}`);
  };

  const handleRefresh = () => {
    void run('getSnapshot')
      .then(() => flash('success', 'Datos actualizados correctamente.'))
      .catch(() => {});
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Libro Diario"
        subtitle="Selecciona el rango de fechas para generar el libro diario"
        backHref="/reports/analytics"
        backLabel="Volver"
        actions={
          <button
            type="button"
            disabled={busy}
            onClick={handleRefresh}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-gray-300 rounded-lg hover:bg-slate-50 disabled:opacity-60"
          >
            Actualizar datos
          </button>
        }
      />
      <Card>
        <CardHeader title="Rango de fechas" />
        <CardBody>
          <form onSubmit={handleSubmit} className="space-y-4">
            <Field label="Fecha de Inicio" htmlFor="journalBookDateFrom" required>
              <input
                id="journalBookDateFrom"
                name="date_from"
                type="date"
                value={dateFrom}
                onChange={(event) => setDateFrom(event.currentTarget.value)}
                className={inputClass}
                required
              />
            </Field>
            <Field label="Fecha de Término" htmlFor="journalBookDateTo" required>
              <input
                id="journalBookDateTo"
                name="date_to"
                type="date"
                value={dateTo}
                onChange={(event) => setDateTo(event.currentTarget.value)}
                className={inputClass}
                required
              />
            </Field>
            <FormActions
              saving={busy}
              saveLabel="Generar Libro Diario"
              cancelLabel="Volver"
              onCancel={() => navigate('/reports/analytics')}
            />
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
