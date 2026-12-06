import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Icon } from '../src/components/Icon';
import type { IconName } from '../src/components/Icon';

const SRC = resolve(process.cwd(), 'src');

const NAMES: IconName[] = [
  'home',
  'palette',
  'help',
  'user',
  'warning',
  'edit',
  'trash',
  'upload',
  'chart',
  'settings',
  'mail',
  'chevron-down',
  'clock',
  'banknotes',
  'book-open',
  'clipboard-document-list',
  'arrows-right-left',
  'queue-list',
  'magnifying-glass',
  'scale',
  'presentation-chart-line',
  'calculator',
  'wallet',
];

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}

describe('Icon', () => {
  it('renderiza todos los iconos con currentColor y sin colores fijos', () => {
    for (const name of NAMES) {
      const { container } = render(<Icon name={name} />);
      const svg = container.querySelector('svg');
      expect(svg, name).not.toBeNull();
      const colors = [svg?.getAttribute('fill'), svg?.getAttribute('stroke')];
      expect(colors, name).toContain('currentColor');
      expect(svg?.outerHTML, name).not.toMatch(/(fill|stroke)="#/);
    }
  });

  it('marca los iconos como decorativos por defecto', () => {
    const { container } = render(<Icon name="home" />);
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('define en app.css las utilidades de tamaño y padding usadas por iconos de acciones', () => {
    const css = readFileSync(join(SRC, 'styles/app.css'), 'utf8');
    expect(css).toContain('.h-3\\.5 {');
    expect(css).toContain('.w-3\\.5 {');
    expect(css).toContain('.p-1 {');
  });

  it('no deja SVG inline ni colores hex fuera de Icon.tsx', () => {
    const files = walk(SRC).filter((file) => file.endsWith('.tsx'));
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      expect(content, relative(SRC, file)).not.toMatch(/(fill|stroke)="#/);
      if (relative(SRC, file) === join('components', 'Icon.tsx')) continue;
      expect(content, relative(SRC, file)).not.toContain('<svg');
    }
  });
});
