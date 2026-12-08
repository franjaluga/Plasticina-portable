'use strict';

const { pesosEnteros, normalizeUtmInteger } = require('../utils.cjs');

function montoEntero(value) {
  const parsed = pesosEnteros(value);
  if (parsed === null) throw new Error('Los montos del asiento rápido deben ser enteros en pesos.');
  return parsed;
}

function parseSources(raw) {
  if (raw === null || raw === undefined || raw === '') return [];
  try {
    const parsed = JSON.parse(String(raw));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function map(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    ownerId: Number(row.owner_id),
    slug: String(row.slug),
    year: Number(row.year),
    month: Number(row.month),
    journalId: Number(row.journal_id),
    ivaDebito: Number(row.iva_debito),
    ivaCredito: Number(row.iva_credito),
    resultKind: String(row.result_kind),
    resultAmount: Number(row.result_amount),
    previousRunId: row.previous_run_id === null || row.previous_run_id === undefined ? null : Number(row.previous_run_id),
    previousRemanente: Number(row.previous_remanente),
    remanenteApplied: Number(row.remanente_applied),
    reajuste: Number(row.reajuste),
    utmPreviousKey: String(row.utm_previous_key || ''),
    utmPrevious: normalizeUtmInteger(row.utm_previous) ?? '',
    utmCurrentKey: String(row.utm_current_key || ''),
    utmCurrent: normalizeUtmInteger(row.utm_current) ?? '',
    sources: parseSources(row.sources_json),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function listAll(db) {
  return db.prepare('SELECT * FROM quick_journal_runs ORDER BY owner_id, slug, year, month').all().map(map);
}

function list(db, ownerId, slug, year) {
  const clauses = ['owner_id = ?'];
  const params = [Number(ownerId)];
  if (slug !== undefined && slug !== null) {
    clauses.push('slug = ?');
    params.push(String(slug));
  }
  if (year !== undefined && year !== null) {
    clauses.push('year = ?');
    params.push(Number(year));
  }
  return db.prepare(`SELECT * FROM quick_journal_runs WHERE ${clauses.join(' AND ')} ORDER BY year, month`)
    .all(...params)
    .map(map);
}

function find(db, id) {
  return map(db.prepare('SELECT * FROM quick_journal_runs WHERE id = ?').get(Number(id)));
}

function byPeriod(db, ownerId, slug, year, month) {
  return map(db.prepare(`SELECT * FROM quick_journal_runs
    WHERE owner_id = ? AND slug = ? AND year = ? AND month = ?`).get(
    Number(ownerId),
    String(slug),
    Number(year),
    Number(month),
  ));
}

function byJournal(db, journalId) {
  return map(db.prepare('SELECT * FROM quick_journal_runs WHERE journal_id = ?').get(Number(journalId)));
}

function create(db, data, timestamp) {
  const result = db.prepare(`INSERT INTO quick_journal_runs
    (owner_id, slug, year, month, journal_id, iva_debito, iva_credito, result_kind, result_amount,
      previous_run_id, previous_remanente, remanente_applied, reajuste,
      utm_previous_key, utm_previous, utm_current_key, utm_current, sources_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    Number(data.ownerId),
    String(data.slug),
    Number(data.year),
    Number(data.month),
    Number(data.journalId),
    montoEntero(data.ivaDebito),
    montoEntero(data.ivaCredito),
    String(data.resultKind),
    montoEntero(data.resultAmount),
    data.previousRunId === undefined || data.previousRunId === null ? null : Number(data.previousRunId),
    montoEntero(data.previousRemanente),
    montoEntero(data.remanenteApplied),
    montoEntero(data.reajuste),
    String(data.utmPreviousKey || ''),
    String(data.utmPrevious || ''),
    String(data.utmCurrentKey || ''),
    String(data.utmCurrent || ''),
    JSON.stringify(Array.isArray(data.sources) ? data.sources : []),
    timestamp,
    timestamp,
  );
  return find(db, Number(result.lastInsertRowid));
}

function update(db, id, data, timestamp) {
  db.prepare(`UPDATE quick_journal_runs
    SET iva_debito = ?, iva_credito = ?, result_kind = ?, result_amount = ?,
      previous_run_id = ?, previous_remanente = ?, remanente_applied = ?, reajuste = ?,
      utm_previous_key = ?, utm_previous = ?, utm_current_key = ?, utm_current = ?,
      sources_json = ?, updated_at = ?
    WHERE id = ?`).run(
    montoEntero(data.ivaDebito),
    montoEntero(data.ivaCredito),
    String(data.resultKind),
    montoEntero(data.resultAmount),
    data.previousRunId === undefined || data.previousRunId === null ? null : Number(data.previousRunId),
    montoEntero(data.previousRemanente),
    montoEntero(data.remanenteApplied),
    montoEntero(data.reajuste),
    String(data.utmPreviousKey || ''),
    String(data.utmPrevious || ''),
    String(data.utmCurrentKey || ''),
    String(data.utmCurrent || ''),
    JSON.stringify(Array.isArray(data.sources) ? data.sources : []),
    timestamp,
    Number(id),
  );
  return find(db, Number(id));
}

function insertWithId(db, data, timestamp) {
  db.prepare(`INSERT INTO quick_journal_runs
    (id, owner_id, slug, year, month, journal_id, iva_debito, iva_credito, result_kind, result_amount,
      previous_run_id, previous_remanente, remanente_applied, reajuste,
      utm_previous_key, utm_previous, utm_current_key, utm_current, sources_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    Number(data.id),
    Number(data.ownerId),
    String(data.slug),
    Number(data.year),
    Number(data.month),
    Number(data.journalId),
    montoEntero(data.ivaDebito),
    montoEntero(data.ivaCredito),
    String(data.resultKind),
    montoEntero(data.resultAmount),
    data.previousRunId === undefined || data.previousRunId === null ? null : Number(data.previousRunId),
    montoEntero(data.previousRemanente),
    montoEntero(data.remanenteApplied),
    montoEntero(data.reajuste),
    String(data.utmPreviousKey || ''),
    String(data.utmPrevious || ''),
    String(data.utmCurrentKey || ''),
    String(data.utmCurrent || ''),
    JSON.stringify(Array.isArray(data.sources) ? data.sources : []),
    data.createdAt || timestamp,
    data.updatedAt || timestamp,
  );
  return find(db, Number(data.id));
}

function remove(db, id) {
  return db.prepare('DELETE FROM quick_journal_runs WHERE id = ?').run(Number(id)).changes > 0;
}

function removeByJournal(db, journalId) {
  return db.prepare('DELETE FROM quick_journal_runs WHERE journal_id = ?').run(Number(journalId)).changes > 0;
}

module.exports = {
  map,
  listAll,
  list,
  find,
  byPeriod,
  byJournal,
  create,
  update,
  insertWithId,
  remove,
  removeByJournal,
};
