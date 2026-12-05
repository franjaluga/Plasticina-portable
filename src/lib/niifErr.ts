import type { Account } from '../types/api';

export type NiifErrKind = 'funcion' | 'naturaleza';

export interface NiifErrLineDef {
  id: string;
  label: string;
  sign: 1 | -1 | 0;
  mode: 'income' | 'expense' | 'mixed';
}

export const NIIF_ERR_FUNCION_LINES: NiifErrLineDef[] = [
  { id: 'ingresos_ordinarios', label: 'Ingresos de actividades ordinarias', sign: 1, mode: 'income' },
  { id: 'costo_ventas', label: 'Costo de ventas', sign: -1, mode: 'expense' },
  { id: 'otros_ingresos_funcion', label: 'Otros ingresos, por función', sign: 1, mode: 'income' },
  { id: 'gastos_administracion', label: 'Gastos de Administración', sign: -1, mode: 'expense' },
  { id: 'gastos_ventas', label: 'Gastos de Ventas', sign: -1, mode: 'expense' },
  { id: 'ingresos_financieros', label: 'Ingresos financieros', sign: 1, mode: 'income' },
  { id: 'costos_financieros', label: 'Costos financieros', sign: -1, mode: 'expense' },
  { id: 'resultado_reajuste', label: 'Resultado por unidades de reajuste', sign: 0, mode: 'mixed' },
  { id: 'impuesto_ganancias', label: 'Impuesto a las ganancias', sign: -1, mode: 'expense' },
];

export const NIIF_ERR_NATURALEZA_LINES: NiifErrLineDef[] = [
  { id: 'ingresos_ordinarios', label: 'Ingresos de actividades ordinarias', sign: 1, mode: 'income' },
  { id: 'otros_ingresos_naturaleza', label: 'Otros ingresos por naturaleza', sign: 1, mode: 'income' },
  { id: 'materias_primas', label: 'Materias primas y consumibles utilizados', sign: -1, mode: 'expense' },
  { id: 'depreciacion_amortizacion', label: 'Gastos por depreciación y amortización', sign: -1, mode: 'expense' },
  { id: 'beneficios_empleados', label: 'Gastos por beneficios a los empleados', sign: -1, mode: 'expense' },
  { id: 'otros_gastos_naturaleza', label: 'Otros gastos por naturaleza', sign: -1, mode: 'expense' },
  { id: 'otras_perdidas', label: 'Otras pérdidas', sign: -1, mode: 'expense' },
  { id: 'costos_financieros', label: 'Costos financieros', sign: -1, mode: 'expense' },
  { id: 'diferencia_cambio', label: 'Ganancias de cambio en moneda extranjera', sign: 0, mode: 'mixed' },
  { id: 'impuesto_ganancias', label: 'Gasto por impuesto a las ganancias', sign: -1, mode: 'expense' },
];

export function niifErrLines(kind: NiifErrKind): NiifErrLineDef[] {
  return kind === 'naturaleza' ? NIIF_ERR_NATURALEZA_LINES : NIIF_ERR_FUNCION_LINES;
}

export function niifErrLineIds(kind: NiifErrKind): Set<string> {
  return new Set(niifErrLines(kind).map((line) => line.id));
}

export type NiifErrMapping = Record<string, string>;

export function defaultNiifErrLineId(code: string, kind: NiifErrKind): string | null {
  const c = String(code || '');
  const first = c.charAt(0);
  if (first !== '4' && first !== '5' && first !== '6') return null;

  if (/^4010[1-3]/.test(c) || /^4010602/.test(c)) return 'ingresos_ordinarios';
  if (/^40106/.test(c)) return kind === 'naturaleza' ? 'otros_ingresos_naturaleza' : 'otros_ingresos_funcion';
  if (/^4012[1-3]/.test(c)) return 'ingresos_financieros';
  if (/^40124/.test(c)) return kind === 'naturaleza' ? 'diferencia_cambio' : 'resultado_reajuste';
  if (/^40125/.test(c)) return kind === 'naturaleza' ? 'diferencia_cambio' : 'resultado_reajuste';
  if (/^40193/.test(c)) return kind === 'naturaleza' ? 'otras_perdidas' : 'otros_ingresos_funcion';

  if (/^40102/.test(c) || /^4010250/.test(c)) return kind === 'naturaleza' ? 'materias_primas' : 'costo_ventas';
  if (/^401081[0-8]/.test(c)) return kind === 'naturaleza' ? 'beneficios_empleados' : 'gastos_administracion';
  if (/^4010895/.test(c)) return kind === 'naturaleza' ? 'depreciacion_amortizacion' : 'gastos_administracion';
  if (/^4010822/.test(c)) return kind === 'naturaleza' ? 'beneficios_empleados' : 'gastos_administracion';
  if (/^401089|^401090|^401091[0-7]|^40107|^40108|^40109/.test(c)) return kind === 'naturaleza' ? 'otros_gastos_naturaleza' : 'gastos_administracion';
  if (/^4010999|^4019101/.test(c)) return 'impuesto_ganancias';
  if (/^4011021/.test(c)) return kind === 'naturaleza' ? 'otros_gastos_naturaleza' : 'gastos_administracion';
  if (/^4012210/.test(c)) return 'costos_financieros';
  if (/^4019320/.test(c)) return kind === 'naturaleza' ? 'otras_perdidas' : 'gastos_administracion';

  if (kind === 'naturaleza') return first === '5' || first === '6' ? 'otros_gastos_naturaleza' : null;
  return first === '5' || first === '6' ? 'gastos_administracion' : null;
}

export function defaultNiifErrMapping(accounts: Pick<Account, 'id' | 'code' | 'category'>[], kind: NiifErrKind): NiifErrMapping {
  const mapping: NiifErrMapping = {};
  accounts.forEach((account) => {
    const lineId = defaultNiifErrLineId(account.code, kind);
    if (lineId) mapping[String(account.id)] = lineId;
  });
  return mapping;
}

export function resolveNiifErrMapping(
  accounts: Pick<Account, 'id' | 'code' | 'category'>[],
  kind: NiifErrKind,
  stored: unknown,
): NiifErrMapping {
  const base = defaultNiifErrMapping(accounts, kind);
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return base;
  const validIds = new Set(accounts.map((account) => String(account.id)));
  const validLines = niifErrLineIds(kind);
  const source = stored as Record<string, unknown>;
  Object.entries(source).forEach(([key, value]) => {
    if (!validIds.has(key)) return;
    if (typeof value === 'string' && validLines.has(value)) base[key] = value;
    else if (value === null || value === '') delete base[key];
  });
  return base;
}
