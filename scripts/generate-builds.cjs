const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { rebuild } = require('@electron/rebuild');
const { nativeCacheKey, restoreNativeModule, storeNativeModule } = require('./native-cache.cjs');

const root = path.resolve(__dirname, '..');
const packageJson = require('../package.json');
const builderCli = require.resolve('electron-builder/cli.js');
const electronVersion = packageJson.devDependencies.electron;
const betterSqlite3Version = packageJson.dependencies['better-sqlite3'];
const nativeReleaseDir = path.join(root, 'node_modules', 'better-sqlite3', 'build', 'Release');

const expectedArtifactName = (key) => {
  const { productName } = packageJson.build;
  const { version } = packageJson;
  if (key === 'linux') return `${productName}-${version}-linux-x86_64.AppImage`;
  return `${productName}-${version}-win-x64-portable.exe`;
};

const platforms = {
  linux: { 
    flag: '--linux', 
    target: 'AppImage', 
    label: 'Linux (AppImage)', 
    artifact: /\.AppImage$/, 
    rebuildPlatform: 'linux' 
  },
  windows: { 
    flag: '--win', 
    target: 'portable', 
    label: 'Windows (Portable)', 
    artifact: /win-x64-portable\.exe$/i, 
    rebuildPlatform: 'win32',
  },
};

function npmCommand() {
  return process.platform === 'win32' ? 'npm.cmd' : 'npm';
}

function parseArgs(argv) {
  const options = {
    platform: 'all',
    arch: 'x64',
    clean: false,
    dryRun: false,
    maxCompression: false,
    help: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--clean') {
      options.clean = true;
      continue;
    }

    if (arg === '--dry-run') {
      options.dryRun = true;
      continue;
    }

    if (arg === '--max-compression') {
      options.maxCompression = true;
      continue;
    }

    if (arg === '--help' || arg === '-h') {
      options.help = true;
      continue;
    }

    if (arg === '--platform' || arg === '--arch') {
      const value = argv[index + 1];
      if (!value || value.startsWith('--')) throw new Error(`Falta valor para ${arg}`);
      options[arg.slice(2)] = value.toLowerCase();
      index += 1;
      continue;
    }

    throw new Error(`Opción desconocida: ${arg}`);
  }

  if (!['all', 'linux', 'windows'].includes(options.platform)) {
    throw new Error(`Plataforma no soportada: ${options.platform}`);
  }

  if (options.arch !== 'x64') {
    throw new Error(`Arquitectura no soportada: ${options.arch}; se genera solo x64`);
  }

  return options;
}

function selectedPlatforms(platform) {
  return platform === 'all' ? ['linux', 'windows'] : [platform];
}

function plan(options) {
  const steps = [];

  if (options.clean) {
    steps.push({ name: 'Limpieza de dist/ y packages/', kind: 'clean' });
  }

  steps.push({
    name: 'Generar renderer',
    command: npmCommand(),
    args: ['run', 'build'],
  });

  for (const key of selectedPlatforms(options.platform)) {
    const currentPlatform = platforms[key];
    
    steps.push({
      name: `Recompilar better-sqlite3 para ${currentPlatform.label}`,
      kind: 'rebuild',
      platform: key,
    });

    const builderArgs = [
      builderCli, 
      currentPlatform.flag, 
      currentPlatform.target, 
      `--${options.arch}`, 
      '--publish', 'never'
    ];

    if (options.maxCompression) {
      builderArgs.push('-c.compression=maximum');
    }
    
    steps.push({
      name: `Empaquetar ${currentPlatform.label}`,
      command: process.execPath,
      args: builderArgs,
      platform: key,
    });
  }

  return steps;
}

function formatCommand(step) {
  if (step.kind === 'clean') return 'node: limpieza de dist/ y packages/';
  if (step.kind === 'rebuild') {
    return `node: rebuild better-sqlite3 (${platforms[step.platform].rebuildPlatform}, Electron ${electronVersion}, x64, force)`;
  }
  return [step.command, ...step.args]
    .map((part) => (/\s/.test(part) ? `"${part}"` : part))
    .join(' ');
}

function clean() {
  for (const directory of ['dist', 'packages']) {
    fs.rmSync(path.join(root, directory), { recursive: true, force: true });
    console.log(`Eliminado ${directory}/`);
  }
}

async function rebuildBetterSqlite3(platform) {
  const key = nativeCacheKey({
    moduleVersion: betterSqlite3Version,
    electronVersion,
    platform: platforms[platform].rebuildPlatform,
    arch: 'x64',
  });

  if (restoreNativeModule({ root, releaseDir: nativeReleaseDir, key })) {
    console.log(`better-sqlite3 restaurado desde caché (${key})`);
    return;
  }

  fs.rmSync(nativeReleaseDir, { recursive: true, force: true });
  await rebuild({
    buildPath: root,
    electronVersion,
    platform: platforms[platform].rebuildPlatform,
    arch: 'x64',
    force: true,
    onlyModules: ['better-sqlite3'],
    mode: 'sequential',
  });

  if (storeNativeModule({ root, releaseDir: nativeReleaseDir, key })) {
    console.log(`better-sqlite3 guardado en caché (${key})`);
  }
}

async function runStep(step, dryRun) {
  console.log(`\n== ${step.name} ==`);
  console.log(formatCommand(step));

  if (dryRun) return 0;
  if (step.kind === 'clean') {
    clean();
    return 0;
  }
  if (step.kind === 'rebuild') {
    try {
      await rebuildBetterSqlite3(step.platform);
      return 0;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Error al ejecutar ${step.name}: ${message}`);
      return 1;
    }
  }

  const result = spawnSync(step.command, step.args, {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  if (result.error) {
    console.error(`Error al ejecutar ${step.name}: ${result.error.message}`);
    return 1;
  }

  return result.status === null ? 1 : result.status;
}

function sizeLabel(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.ceil(bytes / 1024)} KB`;
}

function sha256File(fullPath) {
  return crypto.createHash('sha256').update(fs.readFileSync(fullPath)).digest('hex');
}

function expectedArtifact(key) {
  const fullPath = path.join(root, 'packages', expectedArtifactName(key));
  if (!fs.existsSync(fullPath)) return null;
  const stat = fs.statSync(fullPath);
  return { fullPath, size: stat.size, mtimeMs: stat.mtimeMs };
}

function artifactsFor(key) {
  const directory = path.join(root, 'packages');
  if (!fs.existsSync(directory)) return [];

  return fs
    .readdirSync(directory)
    .filter((file) => platforms[key].artifact.test(file))
    .map((file) => {
      const fullPath = path.join(directory, file);
      const size = fs.statSync(fullPath).size;
      return `  ${path.relative(root, fullPath)} (${sizeLabel(size)})`;
    });
}

function printHelp() {
  console.log('Uso: node scripts/generate-builds.cjs [opciones]');
  console.log('');
  console.log('Opciones:');
  console.log('  --platform all|linux|windows  Plataforma a generar (por defecto all)');
  console.log('  --arch x64                    Arquitectura (por defecto x64)');
  console.log('  --clean                       Elimina dist/ y packages/ antes de empezar');
  console.log('  --max-compression             Empaqueta con compresión máxima (más lento, artefactos más chicos)');
  console.log('  --dry-run                     Muestra los comandos sin ejecutarlos');
  console.log('  --help, -h                    Muestra esta ayuda');
}

async function run(argv) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(error.message);
    return 1;
  }

  if (options.help) {
    printHelp();
    return 0;
  }

  const startedAt = Date.now();
  const steps = plan(options);
  console.log(`Generando builds para: ${selectedPlatforms(options.platform).map((key) => platforms[key].label).join(', ')}`);
  if (options.dryRun) console.log('Modo simulación: no se ejecuta ningún comando');

  for (const step of steps) {
    const status = await runStep(step, options.dryRun);
    if (status !== 0) return status;
  }

  if (options.dryRun) return 0;

  let failed = false;
  const verified = [];
  for (const key of selectedPlatforms(options.platform)) {
    const artifacts = artifactsFor(key);
    console.log(`\nArtefactos ${platforms[key].label}:`);
    if (artifacts.length === 0) {
      console.log('  No se encontraron artefactos');
      failed = true;
    } else {
      console.log(artifacts.join('\n'));
    }
    const expected = expectedArtifact(key);
    if (!expected || expected.size === 0) {
      console.error(`  Falta el artefacto esperado ${expectedArtifactName(key)}`);
      failed = true;
    } else if (expected.mtimeMs < startedAt) {
      console.error(`  El artefacto ${expectedArtifactName(key)} es de una ejecución anterior`);
      failed = true;
    } else {
      verified.push({ key, ...expected, name: expectedArtifactName(key) });
    }
  }

  if (!failed && verified.length > 0) {
    const lines = verified.map((item) => `${sha256File(item.fullPath)}  ${item.name}`);
    fs.writeFileSync(path.join(root, 'packages', 'SHA256SUMS'), `${lines.join('\n')}\n`);
    console.log('\nSHA-256:');
    lines.forEach((line) => console.log(`  ${line}`));
    console.log('  Escrito packages/SHA256SUMS');
  }

  console.log(failed ? '\nGeneración incompleta.' : '\nGeneración completada.');
  return failed ? 1 : 0;
}

module.exports = { parseArgs, plan, selectedPlatforms, run };

if (require.main === module) {
  run(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exit(1);
    });
}