import type { TaxPattern } from '../types/api';

export const COMMON_TAX_CODES = [
  { value: '14', label: '14 · Margen comercialización' },
  { value: '18', label: '18 · IVA anticipado carne' },
  { value: '19', label: '19 · IVA anticipado harina' },
  { value: '24', label: '24 · ILA' },
  { value: '25', label: '25 · ILA' },
  { value: '26', label: '26 · ILA' },
  { value: '27', label: '27 · IABA' },
  { value: '271', label: '271 · IABA' },
];

export const COMMON_TAX_RATES = ['5', '10', '18', '19', '20,5', '21', '31,5', '32'];

export function taxPatternMatches(pattern: string, code: string): boolean {
  const text = String(pattern ?? '').trim();
  if (!text) return false;
  const escaped = text
    .split('*')
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${escaped}$`, 'i').test(String(code));
}

export function resolveTaxPatternAccount(
  patterns: TaxPattern[],
  code: string,
  typeVc: 'V' | 'C',
  rateBp = -1,
): string | null {
  type TaxPatternMatch = {
    pattern: TaxPattern;
    rate: number;
    exact: number;
    sameSide: number;
    length: number;
  };
  const matches = patterns
    .filter((pattern) => pattern.isActive && (pattern.appliesTo === typeVc || pattern.appliesTo === 'both'))
    .filter((pattern) => taxPatternMatches(pattern.pattern, code))
    .map((pattern): TaxPatternMatch | null => {
      const sameRate = rateBp >= 0 && pattern.rateBp === rateBp;
      const anyRate = pattern.rateBp === -1;
      if (!sameRate && !anyRate) return null;
      return {
        pattern,
        rate: sameRate ? 2 : 1,
        exact: pattern.pattern.includes('*') ? 0 : 1,
        sameSide: pattern.appliesTo === typeVc ? 1 : 0,
        length: pattern.pattern.replace(/\*/g, '').length,
      };
    })
    .filter((match): match is TaxPatternMatch => match !== null);
  matches.sort((left, right) => right.rate - left.rate
    || right.exact - left.exact
    || right.sameSide - left.sameSide
    || right.length - left.length
    || left.pattern.id - right.pattern.id);
  return matches.length > 0 ? matches[0].pattern.accountCode : null;
}

export function formatTaxPatternRate(rateBp: number): string {
  return rateBp < 0 ? 'Cualquier tasa' : `${(rateBp / 100).toLocaleString('es-CL')} %`;
}

export function taxRateBpFromText(value: string): number | null {
  const text = String(value ?? '').trim().replace(',', '.');
  if (text === '') return -1;
  const numeric = Number(text);
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 100) return null;
  return Math.round(numeric * 100);
}
