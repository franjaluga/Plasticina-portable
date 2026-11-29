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

export function number(value: number | null | undefined, decimals = 0): string {
  return new Intl.NumberFormat('es-CL', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number(value ?? 0));
}

export function money(value: number | null | undefined): string {
  return `$${number(value, 0)}`;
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

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function currentYear(): number {
  return new Date().getFullYear();
}
