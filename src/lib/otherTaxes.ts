import type { TaxPattern } from '../types/api';

export const COMMON_TAX_CODES = [
  { value: '14', label: '14 · Margen comercialización' },
  { value: '18', label: '18 · Anticipado carne' },
  { value: '24', label: '24 · Impuesto alcoholes' },
  { value: '25', label: '25 · Impuesto alcoholes' },
  { value: '26', label: '26 · Impuesto alcoholes' },
  { value: '27', label: '27 · Impuesto analcohólicas' },
  { value: '271', label: '271 · Impuesto azúcares' },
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
): string | null {
  const matches = patterns
    .filter((pattern) => pattern.isActive && (pattern.appliesTo === typeVc || pattern.appliesTo === 'both'))
    .filter((pattern) => taxPatternMatches(pattern.pattern, code))
    .map((pattern) => ({
      pattern,
      exact: pattern.pattern.includes('*') ? 0 : 1,
      sameSide: pattern.appliesTo === typeVc ? 1 : 0,
      length: pattern.pattern.replace(/\*/g, '').length,
    }));
  matches.sort((left, right) => right.exact - left.exact
    || right.sameSide - left.sameSide
    || right.length - left.length
    || left.pattern.id - right.pattern.id);
  return matches.length > 0 ? matches[0].pattern.accountCode : null;
}
