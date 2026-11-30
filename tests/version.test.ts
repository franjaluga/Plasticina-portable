import { describe, expect, it } from 'vitest';
import packageInfo from '../package.json';
import { APP_VERSION } from '../src/config/app';

describe('versión general de la aplicación', () => {
  it('se lee desde package.json', () => {
    expect(APP_VERSION).toBe(packageInfo.version);
  });
});
