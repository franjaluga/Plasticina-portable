const { spawnSync } = require('node:child_process');

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const result = spawnSync(npm, ['rebuild', 'better-sqlite3'], {
  stdio: 'inherit',
  env: { ...process.env, npm_config_target: process.versions.node },
});

process.exit(result.status === null ? 1 : result.status);
