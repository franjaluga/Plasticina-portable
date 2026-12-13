'use strict';

function get(db, key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(String(key));
  return row ? row.value : undefined;
}

function getNumber(db, key, fallback) {
  const raw = get(db, key);
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

function set(db, key, value) {
  db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(String(key), value === null || value === undefined ? null : String(value));
}

function remove(db, key) {
  return db.prepare('DELETE FROM settings WHERE key = ?').run(String(key)).changes > 0;
}

function all(db) {
  const result = {};
  db.prepare('SELECT key, value FROM settings ORDER BY key').all().forEach((row) => {
    result[row.key] = row.value;
  });
  return result;
}

module.exports = { get, getNumber, set, remove, all };
