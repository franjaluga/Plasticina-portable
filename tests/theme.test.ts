import { afterEach, describe, expect, it } from 'vitest';
import {
  applyTheme,
  DEFAULT_THEME,
  getStoredTheme,
  resolveTheme,
  THEME_KEY,
  THEMES,
} from '../src/lib/theme';

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe('tema', () => {
  it('resuelve ids válidos y normaliza los inválidos', () => {
    expect(resolveTheme('oceano')).toBe('oceano');
    expect(resolveTheme('no-existe')).toBe(DEFAULT_THEME);
    expect(resolveTheme(null)).toBe(DEFAULT_THEME);
    expect(resolveTheme(42)).toBe(DEFAULT_THEME);
  });

  it('lee el tema guardado en localStorage', () => {
    expect(getStoredTheme()).toBe(DEFAULT_THEME);
    window.localStorage.setItem(THEME_KEY, 'vino');
    expect(getStoredTheme()).toBe('vino');
    window.localStorage.setItem(THEME_KEY, 'invalido');
    expect(getStoredTheme()).toBe(DEFAULT_THEME);
  });

  it('aplica el tema al documento y lo persiste', () => {
    expect(applyTheme('rosa')).toBe('rosa');
    expect(document.documentElement.dataset.theme).toBe('rosa');
    expect(window.localStorage.getItem(THEME_KEY)).toBe('rosa');
  });

  it('define siete temas con ids únicos', () => {
    expect(THEMES).toHaveLength(7);
    expect(new Set(THEMES.map((theme) => theme.id)).size).toBe(7);
    expect(THEMES.every((theme) => /^#[0-9a-f]{6}$/i.test(theme.color))).toBe(true);
  });
});
