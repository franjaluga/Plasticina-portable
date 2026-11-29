'use strict';

function mapOwner(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    rut: String(row.rut),
    name: String(row.name),
    isActive: Number(row.is_active) === 1,
    accountPlanType: String(row.account_plan_type || 'standard_pyme'),
    startMonth: Number(row.start_month),
    startYear: Number(row.start_year),
  };
}

function list(db) {
  return db.prepare('SELECT * FROM owners ORDER BY id').all().map(mapOwner);
}

function active(db) {
  return mapOwner(db.prepare('SELECT * FROM owners WHERE is_active = 1 ORDER BY id LIMIT 1').get());
}

function find(db, id) {
  return mapOwner(db.prepare('SELECT * FROM owners WHERE id = ?').get(id));
}

function byRut(db, rut) {
  return mapOwner(db.prepare('SELECT * FROM owners WHERE rut = ?').get(rut));
}

function hasJournals(db, id) {
  const row = db.prepare('SELECT 1 AS found FROM journals WHERE owner_id = ? LIMIT 1').get(id);
  return Boolean(row);
}

function create(db, data) {
  const result = db.prepare(`INSERT INTO owners (rut, name, is_active, account_plan_type, start_month, start_year)
    VALUES (?, ?, ?, ?, ?, ?)`).run(
    String(data.rut),
    String(data.name),
    data.isActive ? 1 : 0,
    String(data.accountPlanType || 'standard_pyme'),
    Number(data.startMonth),
    Number(data.startYear),
  );
  return find(db, Number(result.lastInsertRowid));
}

function insertWithId(db, data) {
  db.prepare(`INSERT INTO owners (id, rut, name, is_active, account_plan_type, start_month, start_year)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
    Number(data.id),
    String(data.rut),
    String(data.name),
    data.isActive ? 1 : 0,
    String(data.accountPlanType || 'standard_pyme'),
    Number(data.startMonth),
    Number(data.startYear),
  );
  return find(db, Number(data.id));
}

function update(db, id, data) {
  db.prepare(`UPDATE owners SET rut = ?, name = ?, account_plan_type = ?, start_month = ?, start_year = ?
    WHERE id = ?`).run(
    String(data.rut),
    String(data.name),
    String(data.accountPlanType || 'standard_pyme'),
    Number(data.startMonth),
    Number(data.startYear),
    Number(id),
  );
  return find(db, Number(id));
}

function setActiveOnly(db, id) {
  db.prepare('UPDATE owners SET is_active = 0').run();
  db.prepare('UPDATE owners SET is_active = 1 WHERE id = ?').run(Number(id));
  return find(db, Number(id));
}

function remove(db, id) {
  return db.prepare('DELETE FROM owners WHERE id = ?').run(Number(id)).changes > 0;
}

module.exports = {
  mapOwner,
  list,
  active,
  find,
  byRut,
  hasJournals,
  create,
  insertWithId,
  update,
  setActiveOnly,
  remove,
};
