const monthNames = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

export function monthName(month: number): string {
  return monthNames[month - 1] ?? '';
}

export function monthOptions(): Array<{ value: number; label: string }> {
  return monthNames.map((name, index) => ({ value: index + 1, label: name }));
}

export function yearOptions(min: number, max: number): Array<{ value: number; label: string }> {
  const values: Array<{ value: number; label: string }> = [];
  for (let year = min; year <= max; year += 1) values.push({ value: year, label: String(year) });
  return values;
}

const formatters = new Map<number, Intl.NumberFormat>();

function formatter(decimals: number): Intl.NumberFormat {
  let cached = formatters.get(decimals);
  if (!cached) {
    cached = new Intl.NumberFormat('es-CL', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    formatters.set(decimals, cached);
  }
  return cached;
}

export function number(value: number | null | undefined, decimals = 0): string {
  return formatter(decimals).format(Number(value ?? 0));
}

export function money(value: number | null | undefined): string {
  const amount = Number(value ?? 0);
  return amount < 0 ? `-$${number(-amount, 0)}` : `$${number(amount, 0)}`;
}

export function date(iso: string | null | undefined): string {
  if (!iso) return '';
  const [year, month, day] = iso.slice(0, 10).split('-');
  if (!year || !month || !day) return iso;
  return `${day}/${month}/${year}`;
}

export function monthEnd(year: number, month: number): string {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

export function monthBounds(reference: string): { from: string; to: string } {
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

export function today(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function currentYear(): number {
  return new Date().getFullYear();
}
