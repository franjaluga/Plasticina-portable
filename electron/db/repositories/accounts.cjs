'use strict';

const CATEGORIES = ['activo', 'pasivo', 'patrimonio', 'perdida', 'ganancia'];

function mapAccount(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    ownerId: Number(row.owner_id),
    code: String(row.code),
    name: String(row.name),
    category: String(row.category),
  };
}

function list(db, ownerId) {
  const sql = ownerId === undefined || ownerId === null
    ? 'SELECT * FROM accounts ORDER BY owner_id, code'
    : 'SELECT * FROM accounts WHERE owner_id = ? ORDER BY code';
  const rows = ownerId === undefined || ownerId === null
    ? db.prepare(sql).all()
    : db.prepare(sql).all(Number(ownerId));
  return rows.map(mapAccount);
}

function find(db, id) {
  return mapAccount(db.prepare('SELECT * FROM accounts WHERE id = ?').get(Number(id)));
}

function byCode(db, ownerId, code) {
  return mapAccount(db.prepare('SELECT * FROM accounts WHERE owner_id = ? AND code = ?').get(Number(ownerId), String(code)));
}

function hasMovements(db, ownerId, code) {
  const row = db.prepare(`SELECT 1 AS found FROM journal_entries e
    JOIN journals j ON j.id = e.journal_id
    WHERE j.owner_id = ? AND e.account_code = ? LIMIT 1`).get(Number(ownerId), String(code));
  return Boolean(row);
}

function create(db, data) {
  const result = db.prepare(`INSERT INTO accounts (owner_id, code, name, category)
    VALUES (?, ?, ?, ?)`).run(
    Number(data.ownerId),
    String(data.code),
    String(data.name),
    String(data.category),
  );
  return find(db, Number(result.lastInsertRowid));
}

function insertWithId(db, data) {
  db.prepare(`INSERT INTO accounts (id, owner_id, code, name, category)
    VALUES (?, ?, ?, ?, ?)`).run(
    Number(data.id),
    Number(data.ownerId),
    String(data.code),
    String(data.name),
    String(data.category),
  );
  return find(db, Number(data.id));
}

function update(db, id, data) {
  db.prepare('UPDATE accounts SET code = ?, name = ?, category = ? WHERE id = ?').run(
    String(data.code),
    String(data.name),
    String(data.category),
    Number(id),
  );
  return find(db, Number(id));
}

function remove(db, id) {
  return db.prepare('DELETE FROM accounts WHERE id = ?').run(Number(id)).changes > 0;
}

function removeByOwner(db, ownerId) {
  return db.prepare('DELETE FROM accounts WHERE owner_id = ?').run(Number(ownerId)).changes;
}

module.exports = {
  CATEGORIES,
  mapAccount,
  list,
  find,
  byCode,
  hasMovements,
  create,
  insertWithId,
  update,
  remove,
  removeByOwner,
};
