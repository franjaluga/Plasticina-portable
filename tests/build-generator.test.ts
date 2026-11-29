import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const script = path.join(root, 'scripts', 'generate-builds.cjs');

function invoke(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], {
    cwd: root,
    encoding: 'utf8',
  });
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
    expect(result.stdout).toContain('Recompilar better-sqlite3 para Electron');
    expect(result.stdout).toContain('Generar renderer');
    expect(result.stdout).toContain('--linux');
    expect(result.stdout).toContain('--win');
    expect(result.stdout).toContain('--x64');
  });

  it('rechaza una plataforma inválida', () => {
    const result = invoke(['--platform', 'mac']);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Plataforma no soportada: mac');
  });

  it('conecta los scripts npm con el generador', () => {
    const packageJson = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
    expect(packageJson.scripts['build:all']).toContain('generate-builds.cjs');
    expect(packageJson.scripts['build:linux']).toContain('--platform linux');
    expect(packageJson.scripts['build:windows']).toContain('--platform windows');
    expect(packageJson.scripts.dist).toContain('generate-builds.cjs');
  });
});
