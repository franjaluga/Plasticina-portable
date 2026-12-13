'use strict';

const path = require('node:path');
const { rebuild } = require('@electron/rebuild');
const { nativeCacheKey, restoreNativeModule, storeNativeModule } = require('./native-cache.cjs');

const packageJson = require('../package.json');

const root = path.resolve(__dirname, '..');
const releaseDir = path.join(root, 'node_modules', 'better-sqlite3', 'build', 'Release');
const key = nativeCacheKey({
  moduleVersion: packageJson.dependencies['better-sqlite3'],
  electronVersion: packageJson.devDependencies.electron,
  platform: process.platform,
  arch: process.arch,
});

async function main() {
  if (restoreNativeModule({ root, releaseDir, key })) {
    console.log(`better-sqlite3 restaurado desde caché para Electron ${packageJson.devDependencies.electron}`);
    return;
  }

  await rebuild({
    buildPath: root,
    electronVersion: packageJson.devDependencies.electron,
    onlyModules: ['better-sqlite3'],
    mode: 'sequential',
    force: true,
  });

  storeNativeModule({ root, releaseDir, key });
  console.log(`better-sqlite3 recompilado para Electron ${packageJson.devDependencies.electron}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
