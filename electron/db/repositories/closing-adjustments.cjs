'use strict';

const { num, pesosEnteros } = require('../utils.cjs');

function montoEntero(value) {
  const parsed = pesosEnteros(value);
  if (parsed === null) throw new Error('Los montos deben ser enteros en pesos, sin decimales.');
  return parsed;
}

const KINDS = ['a', 'b', 'c', 'd'];

const LABELS = {
  a: 'Art. 21 no afecto inciso primero',
  b: 'Art. 21 afecto inciso primero',
  c: 'Art. 21 no gravado inciso segundo',
  d: 'Art. 21 inciso tercero',
};

const DESTINATIONS = {
  a: 'Resultado de diciembre',
  b: 'Base impuesto adicional 40%',
  c: 'Resultado de diciembre',
  d: 'Base gasto rechazado que afecta a los dueños',
};

function map(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    ownerId: Number(row.owner_id),
    sourceEntryId: Number(row.source_entry_id),
    year: Number(row.year),
    date: String(row.date),
    kind: String(row.kind),
    amount: num(row.amount),
  };
}

function listAll(db) {
  return db.prepare('SELECT * FROM closing_adjustments ORDER BY date, id').all().map(map);
}

function byId(db, id) {
  return map(db.prepare('SELECT * FROM closing_adjustments WHERE id = ?').get(Number(id)));
}

function bySourceEntry(db, sourceEntryId) {
  return map(db.prepare('SELECT * FROM closing_adjustments WHERE source_entry_id = ?').get(Number(sourceEntryId)));
}

function create(db, data, timestamp) {
  const result = db.prepare(`INSERT INTO closing_adjustments
    (owner_id, source_entry_id, year, date, kind, amount, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
    Number(data.ownerId),
    Number(data.sourceEntryId),
    Number(data.year),
    String(data.date),
    String(data.kind),
    montoEntero(data.amount),
    timestamp,
    timestamp,
  );
  return byId(db, Number(result.lastInsertRowid));
}

function insertWithId(db, data, timestamp) {
  db.prepare(`INSERT INTO closing_adjustments
    (id, owner_id, source_entry_id, year, date, kind, amount, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    Number(data.id),
    Number(data.ownerId),
    Number(data.sourceEntryId),
    Number(data.year),
    String(data.date),
    String(data.kind),
    montoEntero(data.amount),
    timestamp,
    timestamp,
  );
  return byId(db, Number(data.id));
}

function update(db, id, data) {
  db.prepare('UPDATE closing_adjustments SET kind = ?, amount = ?, updated_at = ? WHERE id = ?').run(
    String(data.kind),
    montoEntero(data.amount),
    new Date().toISOString(),
    Number(id),
  );
  return byId(db, Number(id));
}

function updateSourceEntry(db, id, sourceEntryId) {
  db.prepare('UPDATE closing_adjustments SET source_entry_id = ?, updated_at = ? WHERE id = ?').run(
    Number(sourceEntryId),
    new Date().toISOString(),
    Number(id),
  );
  return byId(db, Number(id));
}

function remove(db, id) {
  return db.prepare('DELETE FROM closing_adjustments WHERE id = ?').run(Number(id)).changes > 0;
}

function removeBySourceEntryIds(db, ids) {
  if (!ids.length) return 0;
  const placeholders = ids.map(() => '?').join(', ');
  return db.prepare(`DELETE FROM closing_adjustments WHERE source_entry_id IN (${placeholders})`).run(
    ...ids.map(Number),
  ).changes;
}

module.exports = {
  KINDS,
  LABELS,
  DESTINATIONS,
  map,
  listAll,
  byId,
  bySourceEntry,
  create,
  insertWithId,
  update,
  updateSourceEntry,
  remove,
  removeBySourceEntryIds,
};
