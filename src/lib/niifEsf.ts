import type { Account, Category } from '../types/api';

export type NiifEsfGroup = 'activo_corriente' | 'activo_no_corriente' | 'pasivo_corriente' | 'pasivo_no_corriente' | 'patrimonio';
export type NiifEsfNature = 'activo' | 'pasivo' | 'patrimonio';

export interface NiifEsfClassification {
  id: string;
  label: string;
  natures: NiifEsfNature[];
}

export const NIIF_ESF_CLASSIFICATIONS: NiifEsfClassification[] = [
  { id: 'efectivo_equivalentes', label: 'Efectivo y equivalentes', natures: ['activo'] },
  { id: 'deudores_comerciales', label: 'Deudores comerciales y otras cuentas por cobrar', natures: ['activo'] },
  { id: 'activos_financieros', label: 'Activos financieros', natures: ['activo'] },
  { id: 'inventarios', label: 'Inventarios', natures: ['activo'] },
  { id: 'impuestos_por_recuperar', label: 'Impuestos por recuperar', natures: ['activo'] },
  { id: 'ppe', label: 'Propiedades, planta y equipo', natures: ['activo'] },
  { id: 'propiedades_inversion', label: 'Propiedades de Inversión', natures: ['activo'] },
  { id: 'activos_intangibles', label: 'Activos Intangibles', natures: ['activo'] },
  { id: 'activos_biologicos', label: 'Activos biológicos', natures: ['activo'] },
  { id: 'inversiones_asociadas', label: 'Inversiones en asociadas', natures: ['activo'] },
  { id: 'acreedores_comerciales', label: 'Acreedores comerciales y otras cuentas por pagar', natures: ['pasivo'] },
  { id: 'pasivos_financieros', label: 'Pasivos financieros', natures: ['pasivo'] },
  { id: 'impuestos_corrientes', label: 'Pasivos y activos por impuestos corrientes', natures: ['activo', 'pasivo'] },
  { id: 'provisiones', label: 'Provisiones', natures: ['pasivo'] },
  { id: 'capital', label: 'Capital', natures: ['patrimonio'] },
  { id: 'resultado_acumulado', label: 'Resultado Acumulado', natures: ['patrimonio'] },
  { id: 'resultado_ejercicio', label: 'Resultado del ejercicio', natures: ['patrimonio'] },
  { id: 'distribuciones', label: 'Distribuciones', natures: ['patrimonio'] },
  { id: 'reservas', label: 'Reservas', natures: ['patrimonio'] },
  { id: 'participaciones_no_controladoras', label: 'Participaciones no controladoras', natures: ['patrimonio'] },
  { id: 'otros_patrimonio', label: 'Otros patrimonio', natures: ['patrimonio'] },
  { id: 'patrimonio', label: 'Patrimonio', natures: ['patrimonio'] },
];

export const NIIF_ESF_CLASSIFICATION_IDS = new Set(NIIF_ESF_CLASSIFICATIONS.map((item) => item.id));

export type NiifEsfMapping = Record<string, string>;

export function isNiifClassificationId(value: unknown): value is string {
  return typeof value === 'string' && NIIF_ESF_CLASSIFICATION_IDS.has(value);
}

export function niifEsfClassificationLabel(id: string): string {
  return NIIF_ESF_CLASSIFICATIONS.find((item) => item.id === id)?.label ?? id;
}

export function accountNature(category: Category, code: string): NiifEsfNature {
  if (category === 'activo' || category === 'pasivo' || category === 'patrimonio') return category;
  // perdida/ganancia no se mapean al ESF (van a resultado)
  const first = code.charAt(0);
  if (first === '1') return 'activo';
  if (first === '2') return 'pasivo';
  return 'patrimonio';
}

export function accountCurrentNonCurrent(code: string, nature: NiifEsfNature): 'corriente' | 'no_corriente' | 'patrimonio' {
  if (nature === 'patrimonio') return 'patrimonio';
  const prefix3 = code.slice(0, 3);
  if (nature === 'activo') return prefix3 === '102' ? 'no_corriente' : 'corriente';
  return prefix3 === '202' ? 'no_corriente' : 'corriente';
}

export function niifEsfGroupFor(code: string, category: Category, balanceNature?: NiifEsfNature): NiifEsfGroup {
  const nature = balanceNature ?? accountNature(category, code);
  const bucket = accountCurrentNonCurrent(code, nature);
  if (nature === 'patrimonio' || bucket === 'patrimonio') return 'patrimonio';
  if (nature === 'activo') return bucket === 'no_corriente' ? 'activo_no_corriente' : 'activo_corriente';
  return bucket === 'no_corriente' ? 'pasivo_no_corriente' : 'pasivo_corriente';
}

export const NIIF_ESF_GROUP_LABELS: Record<NiifEsfGroup, string> = {
  activo_corriente: 'Activos corrientes',
  activo_no_corriente: 'Activos no corrientes',
  pasivo_corriente: 'Pasivos corrientes',
  pasivo_no_corriente: 'Pasivos no corrientes',
  patrimonio: 'Patrimonio',
};

export function defaultNiifEsfClassificationId(account: Pick<Account, 'code' | 'category'>): string | null {
  const code = String(account.code || '');
  const first = code.charAt(0);
  if (first === '4' || first === '5' || first === '6') return null;
  if (first === '3') {
    if (/^301/.test(code)) return 'capital';
    if (/^3020[12]/.test(code)) return 'resultado_acumulado';
    if (/^30203/.test(code)) return 'resultado_ejercicio';
    if (/^302/.test(code)) return 'resultado_acumulado';
    if (/^303/.test(code)) return 'distribuciones';
    if (/^306/.test(code)) return 'reservas';
    if (/^308/.test(code)) return 'participaciones_no_controladoras';
    if (/^304|^305|^307/.test(code)) return 'otros_patrimonio';
    return 'otros_patrimonio';
  }

  if (code.startsWith('101')) {
    if (/^10101/.test(code)) return 'efectivo_equivalentes';
    if (/^10102(10|20)/.test(code)) return 'activos_financieros';
    if (/^10103(10|20|50|51|52|53|70|80)/.test(code)) return 'deudores_comerciales';
    if (/^10104(01|15|20|30|31|32)/.test(code)) return 'deudores_comerciales';
    if (/^101044[01]/.test(code)) return 'impuestos_por_recuperar';
    if (/^10105/.test(code)) return 'deudores_comerciales';
    if (/^10106/.test(code)) return 'inventarios';
    if (/^10107/.test(code)) return 'activos_biologicos';
    if (/^10108/.test(code)) return 'impuestos_por_recuperar';
    if (/^10109/.test(code)) return 'deudores_comerciales';
    return 'deudores_comerciales';
  }

  if (code.startsWith('102')) {
    if (/^10201/.test(code)) return 'activos_financieros';
    if (/^10202|^10203|^10204/.test(code)) return 'deudores_comerciales';
    if (/^10205/.test(code)) return 'inversiones_asociadas';
    if (/^10206|^10207/.test(code)) return 'activos_intangibles';
    if (/^10208/.test(code)) return 'ppe';
    if (/^10209/.test(code)) return 'activos_biologicos';
    if (/^10210/.test(code)) return 'propiedades_inversion';
    if (/^10211/.test(code)) return 'impuestos_corrientes';
    return 'ppe';
  }

  if (code.startsWith('201')) {
    if (/^20101/.test(code)) return 'pasivos_financieros';
    if (/^20102/.test(code)) return 'acreedores_comerciales';
    if (/^20109/.test(code)) return 'impuestos_corrientes';
    if (/^20104|^20105|^20110|^20111/.test(code)) return 'acreedores_comerciales';
    return 'acreedores_comerciales';
  }

  if (code.startsWith('202')) {
    if (/^20206/.test(code)) return 'provisiones';
    if (/^20201|^20202|^20203/.test(code)) return 'pasivos_financieros';
    return 'pasivos_financieros';
  }

  if (account.category === 'activo') return 'deudores_comerciales';
  if (account.category === 'pasivo') return 'acreedores_comerciales';
  return null;
}

export function defaultNiifEsfMapping(accounts: Pick<Account, 'id' | 'code' | 'category'>[]): NiifEsfMapping {
  const mapping: NiifEsfMapping = {};
  accounts.forEach((account) => {
    const classificationId = defaultNiifEsfClassificationId(account);
    if (classificationId) mapping[String(account.id)] = classificationId;
  });
  return mapping;
}

export function resolveNiifEsfMapping(
  accounts: Pick<Account, 'id' | 'code' | 'category'>[],
  stored: unknown,
): NiifEsfMapping {
  const base = defaultNiifEsfMapping(accounts);
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return base;
  const source = stored as Record<string, unknown>;
  const validIds = new Set(accounts.map((account) => String(account.id)));
  Object.entries(source).forEach(([key, value]) => {
    if (!validIds.has(key)) return;
    if (typeof value === 'string' && NIIF_ESF_CLASSIFICATION_IDS.has(value)) base[key] = value;
  });
  return base;
}
