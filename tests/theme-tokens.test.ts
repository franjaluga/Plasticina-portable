import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(process.cwd(), 'src/styles/app.css'), 'utf8');

function themeBlocks(): Map<string, string[]> {
  const blocks = new Map<string, string[]>();
  for (const match of css.matchAll(/\[data-theme="([a-z]+)"\][^{]*\{([^}]*)\}/g)) {
    const props = [...match[2].matchAll(/(--[a-z0-9-]+)\s*:/g)].map((prop) => prop[1]);
    blocks.set(match[1], props);
  }
  return blocks;
}

describe('tokens de tema', () => {
  it('define las mismas variables de acento en todos los temas', () => {
    const blocks = themeBlocks();
    expect(blocks.size).toBe(7);
    const base = blocks.get('indigo');
    expect(base).toBeDefined();
    expect(base).toContain('--accent-600');
    for (const [theme, props] of blocks) {
      expect(new Set(props), theme).toEqual(new Set(base));
    }
  });

  it('define --on-accent de forma global', () => {
    expect(css).toMatch(/--on-accent:#ffffff/);
  });
});
