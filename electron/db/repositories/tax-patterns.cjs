'use strict';

function mapTaxPattern(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    ownerId: Number(row.owner_id),
    pattern: String(row.pattern),
    label: String(row.label),
    accountCode: String(row.account_code),
    appliesTo: String(row.applies_to),
    rateBp: Number(row.rate_bp),
    isActive: Number(row.is_active) === 1,
  };
}

function list(db, ownerId) {
  const sql = ownerId === undefined || ownerId === null
    ? 'SELECT * FROM tax_patterns ORDER BY owner_id, pattern, applies_to, rate_bp, id'
    : 'SELECT * FROM tax_patterns WHERE owner_id = ? ORDER BY pattern, applies_to, rate_bp, id';
  const rows = ownerId === undefined || ownerId === null
    ? db.prepare(sql).all()
    : db.prepare(sql).all(Number(ownerId));
  return rows.map(mapTaxPattern);
}

function find(db, id) {
  return mapTaxPattern(db.prepare('SELECT * FROM tax_patterns WHERE id = ?').get(Number(id)));
}

function byKey(db, ownerId, pattern, appliesTo, rateBp) {
  return mapTaxPattern(db.prepare(`SELECT * FROM tax_patterns
    WHERE owner_id = ? AND pattern = ? AND applies_to = ? AND rate_bp = ?`).get(
    Number(ownerId),
    String(pattern),
    String(appliesTo),
    Number(rateBp),
  ));
}

function create(db, data) {
  const timestamp = data.timestamp || new Date().toISOString();
  const result = db.prepare(`INSERT INTO tax_patterns
    (owner_id, pattern, label, account_code, applies_to, rate_bp, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    Number(data.ownerId),
    String(data.pattern),
    String(data.label),
    String(data.accountCode),
    String(data.appliesTo || 'both'),
    Number(data.rateBp === undefined || data.rateBp === null ? -1 : data.rateBp),
    data.isActive === false ? 0 : 1,
    timestamp,
    timestamp,
  );
  return find(db, Number(result.lastInsertRowid));
}

function insertWithId(db, data, timestamp) {
  const stamp = timestamp || new Date().toISOString();
  db.prepare(`INSERT INTO tax_patterns
    (id, owner_id, pattern, label, account_code, applies_to, rate_bp, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    Number(data.id),
    Number(data.ownerId),
    String(data.pattern),
    String(data.label),
    String(data.accountCode),
    String(data.appliesTo || 'both'),
    Number(data.rateBp === undefined || data.rateBp === null ? -1 : data.rateBp),
    data.isActive === false ? 0 : 1,
    stamp,
    stamp,
  );
  return find(db, Number(data.id));
}

function update(db, id, data) {
  const timestamp = new Date().toISOString();
  db.prepare(`UPDATE tax_patterns
    SET pattern = ?, label = ?, account_code = ?, applies_to = ?, rate_bp = ?, is_active = ?, updated_at = ?
    WHERE id = ?`).run(
    String(data.pattern),
    String(data.label),
    String(data.accountCode),
    String(data.appliesTo || 'both'),
    Number(data.rateBp === undefined || data.rateBp === null ? -1 : data.rateBp),
    data.isActive === false ? 0 : 1,
    timestamp,
    Number(id),
  );
  return find(db, Number(id));
}

function remove(db, id) {
  return db.prepare('DELETE FROM tax_patterns WHERE id = ?').run(Number(id)).changes > 0;
}

function countByAccount(db, ownerId, accountCode) {
  const row = db.prepare(`SELECT COUNT(*) AS count FROM tax_patterns
    WHERE owner_id = ? AND account_code = ?`).get(Number(ownerId), String(accountCode));
  return Number(row.count);
}

function renameAccountCode(db, ownerId, previousCode, nextCode) {
  return db.prepare(`UPDATE tax_patterns SET account_code = ?, updated_at = ?
    WHERE owner_id = ? AND account_code = ?`).run(
    String(nextCode),
    new Date().toISOString(),
    Number(ownerId),
    String(previousCode),
  ).changes;
}

module.exports = {
  mapTaxPattern,
  list,
  find,
  byKey,
  create,
  insertWithId,
  update,
  remove,
  countByAccount,
  renameAccountCode,
};
