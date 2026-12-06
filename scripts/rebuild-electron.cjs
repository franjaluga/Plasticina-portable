'use strict';

const path = require('node:path');
const { rebuild } = require('@electron/rebuild');

const packageJson = require('../package.json');

rebuild({
  buildPath: path.resolve(__dirname, '..'),
  electronVersion: packageJson.devDependencies.electron,
  onlyModules: ['better-sqlite3'],
  mode: 'sequential',
  force: true,
})
  .then(() => {
    console.log(`better-sqlite3 recompilado para Electron ${packageJson.devDependencies.electron}`);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
