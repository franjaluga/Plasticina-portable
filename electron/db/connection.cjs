'use strict';

const Database = require('better-sqlite3');
const { applySchema } = require('./schema.cjs');
const systemRepo = require('./repositories/system.cjs');

function createDatabase(filePath) {
  const db = new Database(filePath || ':memory:');
  applySchema(db);
  systemRepo.seedIfEmpty(db);
  return db;
}

module.exports = { createDatabase };
