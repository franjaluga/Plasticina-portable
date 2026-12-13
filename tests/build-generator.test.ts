import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const root = process.cwd();
const script = path.join(root, 'scripts', 'generate-builds.cjs');
const temporales: string[] = [];

afterEach(() => {
  while (temporales.length) {
    const temporal = temporales.pop();
    if (temporal) rmSync(temporal, { recursive: true, force: true });
  }
});

function invoke(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], {
    cwd: root,
    encoding: 'utf8',
  });
}

function prepararRenderer(html: string) {
  const temporal = mkdtempSync(path.join(tmpdir(), 'plasticina-file-protocol-'));
  temporales.push(temporal);
  mkdirSync(path.join(temporal, 'scripts'));
  mkdirSync(path.join(temporal, 'dist'));
  writeFileSync(
    path.join(temporal, 'scripts', 'prepare-file-protocol.cjs'),
    readFileSync(path.join(root, 'scripts', 'prepare-file-protocol.cjs')),
  );
  mkdirSync(path.join(temporal, 'dist', 'assets'), { recursive: true });
  writeFileSync(path.join(temporal, 'dist', 'assets', 'index.js'), '// fixture');
  const indexPath = path.join(temporal, 'dist', 'index.html');
  writeFileSync(indexPath, html);
  const preparador = path.join(temporal, 'scripts', 'prepare-file-protocol.cjs');
  return {
    cwd: temporal,
    indexPath,
    resultado: spawnSync(process.execPath, [preparador], { cwd: temporal, encoding: 'utf8' }),
  };
}

describe('generador de builds', () => {
  it('muestra la ayuda', () => {
    const result = invoke(['--help']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('--platform all|linux|windows');
  });

  it('planea Linux y Windows en modo simulación', () => {
    const result = invoke(['--platform', 'all', '--clean', '--dry-run']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Limpieza de dist/ y packages/');
    expect(result.stdout).toContain('Recompilar better-sqlite3 para Linux');
    expect(result.stdout).toContain('Recompilar better-sqlite3 para Windows');
    expect(result.stdout).toContain('Generar renderer');
    expect(result.stdout).toContain('--linux');
    expect(result.stdout).toContain('--win');
    expect(result.stdout).toContain('--x64');
  });

  it('no planifica el artefacto windows81', () => {
    const result = invoke(['--platform', 'all', '--dry-run']);
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain('win81');
    expect(result.stdout).not.toContain('Windows 8.1');
  });

  it('aplica compresión máxima solo cuando se pide', () => {
    const normal = invoke(['--platform', 'linux', '--dry-run']);
    expect(normal.status).toBe(0);
    expect(normal.stdout).not.toContain('-c.compression=maximum');

    const maxima = invoke(['--platform', 'linux', '--max-compression', '--dry-run']);
    expect(maxima.status).toBe(0);
    expect(maxima.stdout).toContain('-c.compression=maximum');
  });

  it('rechaza una plataforma inválida', () => {
    const result = invoke(['--platform', 'mac']);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Plataforma no soportada: mac');
  });

  it('conecta los scripts npm con el generador', () => {
    const packageJson = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
    expect(packageJson.scripts.build).toContain('prepare-file-protocol.cjs');
    expect(packageJson.scripts['build:all']).toContain('generate-builds.cjs');
    expect(packageJson.scripts['build:linux']).toContain('--platform linux');
    expect(packageJson.scripts['build:windows']).toContain('--platform windows');
    expect(packageJson.scripts.dist).toContain('generate-builds.cjs');
    expect(packageJson.build.win.target[0].target).toBe('portable');
    expect(packageJson.scripts['rebuild:electron']).toContain('rebuild-electron.cjs');
    expect(packageJson.build.npmRebuild).toBe(false);
  });
});

describe('preparación del renderer para file://', () => {
  const htmlVite =
    '<!doctype html><html><head><script type="module" crossorigin src="./assets/index.js"></script></head><body><div id="root"></div></body></html>';

  it('convierte el módulo de Vite en un script diferido', () => {
    const { indexPath, resultado } = prepararRenderer(htmlVite);

    expect(resultado.status).toBe(0);
    expect(resultado.stdout).toContain('OK: renderer preparado para file://');

    const preparado = readFileSync(indexPath, 'utf8');
    expect(preparado).toContain('<script defer src="./assets/index.js">');
    expect(preparado).not.toContain('type="module"');
    expect(preparado).not.toContain('crossorigin');
    expect(preparado.indexOf('<script')).toBeLessThan(preparado.indexOf('id="root"'));
  });

  it('mantiene un único defer al ejecutarse dos veces', () => {
    const { cwd, indexPath, resultado } = prepararRenderer(htmlVite);
    expect(resultado.status).toBe(0);

    const primero = readFileSync(indexPath, 'utf8');
    const segunda = spawnSync(
      process.execPath,
      [path.join(cwd, 'scripts', 'prepare-file-protocol.cjs')],
      { cwd, encoding: 'utf8' },
    );

    expect(segunda.status).toBe(0);
    const preparado = readFileSync(indexPath, 'utf8');
    expect(preparado).toBe(primero);
    expect(preparado.match(/\bdefer\b/g) ?? []).toHaveLength(1);
  });
});
