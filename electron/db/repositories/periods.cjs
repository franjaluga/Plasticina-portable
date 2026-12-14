'use strict';

function map(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    ownerId: Number(row.owner_id),
    year: Number(row.year),
    closedAt: String(row.closed_at),
    reopenedAt: row.reopened_at === null || row.reopened_at === undefined ? null : String(row.reopened_at),
  };
}

function listAll(db) {
  return db.prepare('SELECT * FROM periods ORDER BY owner_id, year').all().map(map);
}

function list(db, ownerId) {
  return db.prepare('SELECT * FROM periods WHERE owner_id = ? ORDER BY year').all(Number(ownerId)).map(map);
}

function byPeriod(db, ownerId, year) {
  return map(db.prepare('SELECT * FROM periods WHERE owner_id = ? AND year = ?').get(
    Number(ownerId),
    Number(year),
  ));
}

function isClosed(db, ownerId, year) {
  const row = byPeriod(db, ownerId, year);
  return Boolean(row && row.reopenedAt === null);
}

function close(db, ownerId, year, timestamp) {
  db.prepare(`INSERT INTO periods (owner_id, year, closed_at, reopened_at)
    VALUES (?, ?, ?, NULL)
    ON CONFLICT(owner_id, year) DO UPDATE SET closed_at = excluded.closed_at, reopened_at = NULL`).run(
    Number(ownerId),
    Number(year),
    timestamp,
  );
  return byPeriod(db, ownerId, year);
}

function reopen(db, ownerId, year, timestamp) {
  db.prepare('UPDATE periods SET reopened_at = ? WHERE owner_id = ? AND year = ?').run(
    timestamp,
    Number(ownerId),
    Number(year),
  );
  return byPeriod(db, ownerId, year);
}

module.exports = { map, listAll, list, byPeriod, isClosed, close, reopen };
