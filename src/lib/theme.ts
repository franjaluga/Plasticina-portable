export type ThemeId = 'indigo' | 'oceano' | 'esmeralda' | 'vino' | 'ambar' | 'grafito' | 'rosa';

export interface ThemeOption {
  id: ThemeId;
  name: string;
  color: string;
}

export const THEME_KEY = 'plasticina.theme';

export const THEMES: ThemeOption[] = [
  { id: 'indigo', name: 'Índigo', color: '#4f46e5' },
  { id: 'oceano', name: 'Océano', color: '#0284c7' },
  { id: 'esmeralda', name: 'Esmeralda', color: '#059669' },
  { id: 'vino', name: 'Vino', color: '#e11d48' },
  { id: 'rosa', name: 'Rosa', color: '#db2777' },
  { id: 'ambar', name: 'Ámbar', color: '#d97706' },
  { id: 'grafito', name: 'Grafito', color: '#475569' },
];

export const DEFAULT_THEME: ThemeId = 'indigo';

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && THEMES.some((theme) => theme.id === value);
}

export function resolveTheme(value: unknown): ThemeId {
  return isThemeId(value) ? value : DEFAULT_THEME;
}

export function getStoredTheme(): ThemeId {
  if (typeof window === 'undefined') return DEFAULT_THEME;
  try {
    return resolveTheme(window.localStorage.getItem(THEME_KEY));
  } catch {
    return DEFAULT_THEME;
  }
}

export function applyTheme(theme: ThemeId): ThemeId {
  const resolved = resolveTheme(theme);
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = resolved;
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_KEY, resolved);
    } catch {
      return resolved;
    }
  }
  return resolved;
}
