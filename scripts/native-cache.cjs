'use strict';

const fs = require('node:fs');
const path = require('node:path');

function nativeCacheKey({ moduleVersion, electronVersion, platform, arch }) {
  return `better-sqlite3-${moduleVersion}-electron-${electronVersion}-${platform}-${arch}`;
}

function nativeCachePath(root, key) {
  return path.join(root, 'builds', 'native', `${key}.node`);
}

function restoreNativeModule({ root, releaseDir, key }) {
  const cached = nativeCachePath(root, key);
  if (!fs.existsSync(cached) || fs.statSync(cached).size === 0) return false;
  fs.mkdirSync(releaseDir, { recursive: true });
  fs.copyFileSync(cached, path.join(releaseDir, 'better_sqlite3.node'));
  return true;
}

function storeNativeModule({ root, releaseDir, key }) {
  const built = path.join(releaseDir, 'better_sqlite3.node');
  if (!fs.existsSync(built) || fs.statSync(built).size === 0) return false;
  const cached = nativeCachePath(root, key);
  fs.mkdirSync(path.dirname(cached), { recursive: true });
  fs.copyFileSync(built, cached);
  return true;
}

module.exports = { nativeCacheKey, nativeCachePath, restoreNativeModule, storeNativeModule };
