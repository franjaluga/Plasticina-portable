'use strict';

function map(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    ownerId: Number(row.owner_id),
    year: Number(row.year),
    month: Number(row.month),
    closedAt: String(row.closed_at),
    reopenedAt: row.reopened_at === null || row.reopened_at === undefined ? null : String(row.reopened_at),
  };
}

function listAll(db) {
  return db.prepare('SELECT * FROM periods ORDER BY owner_id, year, month').all().map(map);
}

function list(db, ownerId) {
  return db.prepare('SELECT * FROM periods WHERE owner_id = ? ORDER BY year, month').all(Number(ownerId)).map(map);
}

function byPeriod(db, ownerId, year, month) {
  return map(db.prepare('SELECT * FROM periods WHERE owner_id = ? AND year = ? AND month = ?').get(
    Number(ownerId),
    Number(year),
    Number(month),
  ));
}

function isClosed(db, ownerId, year, month) {
  const row = byPeriod(db, ownerId, year, month);
  return Boolean(row && row.reopenedAt === null);
}

function close(db, ownerId, year, month, timestamp) {
  db.prepare(`INSERT INTO periods (owner_id, year, month, closed_at, reopened_at)
    VALUES (?, ?, ?, ?, NULL)
    ON CONFLICT(owner_id, year, month) DO UPDATE SET closed_at = excluded.closed_at, reopened_at = NULL`).run(
    Number(ownerId),
    Number(year),
    Number(month),
    timestamp,
  );
  return byPeriod(db, ownerId, year, month);
}

function reopen(db, ownerId, year, month, timestamp) {
  db.prepare('UPDATE periods SET reopened_at = ? WHERE owner_id = ? AND year = ? AND month = ?').run(
    timestamp,
    Number(ownerId),
    Number(year),
    Number(month),
  );
  return byPeriod(db, ownerId, year, month);
}

module.exports = { map, listAll, list, byPeriod, isClosed, close, reopen };
