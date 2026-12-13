'use strict';

function mapShortcut(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    ownerId: Number(row.owner_id),
    scope: String(row.scope),
    name: String(row.name),
    description: row.description === null || row.description === undefined ? null : String(row.description),
    glosa: String(row.glosa),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapItem(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    shortcutId: Number(row.shortcut_id),
    lineOrder: Number(row.line_order),
    accountCode: String(row.account_code),
    accountName: String(row.account_name),
    side: String(row.side),
  };
}

const shortcuts = {
  listAll(db) {
    return db.prepare('SELECT * FROM journal_shortcuts ORDER BY id').all().map(mapShortcut);
  },
  find(db, id) {
    return mapShortcut(db.prepare('SELECT * FROM journal_shortcuts WHERE id = ?').get(Number(id)));
  },
  create(db, data, timestamp) {
    const result = db.prepare(`INSERT INTO journal_shortcuts
      (owner_id, scope, name, description, glosa, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
      Number(data.ownerId),
      String(data.scope),
      String(data.name),
      data.description === undefined || data.description === null ? null : String(data.description),
      String(data.glosa),
      timestamp,
      timestamp,
    );
    return shortcuts.find(db, Number(result.lastInsertRowid));
  },
  update(db, id, data, timestamp) {
    db.prepare(`UPDATE journal_shortcuts
      SET scope = ?, name = ?, description = ?, glosa = ?, updated_at = ?
      WHERE id = ?`).run(
      String(data.scope),
      String(data.name),
      data.description === undefined || data.description === null ? null : String(data.description),
      String(data.glosa),
      timestamp,
      Number(id),
    );
    return shortcuts.find(db, Number(id));
  },
  insertWithId(db, data, timestamp) {
    db.prepare(`INSERT INTO journal_shortcuts
      (id, owner_id, scope, name, description, glosa, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
      Number(data.id),
      Number(data.ownerId),
      String(data.scope),
      String(data.name),
      data.description === undefined || data.description === null ? null : String(data.description),
      String(data.glosa),
      data.createdAt || timestamp,
      data.updatedAt || timestamp,
    );
    return shortcuts.find(db, Number(data.id));
  },
  remove(db, id) {
    return db.prepare('DELETE FROM journal_shortcuts WHERE id = ?').run(Number(id)).changes > 0;
  },
};

const items = {
  listAll(db) {
    return db.prepare('SELECT * FROM journal_shortcut_items ORDER BY shortcut_id, line_order').all().map(mapItem);
  },
  listByShortcut(db, shortcutId) {
    return db.prepare('SELECT * FROM journal_shortcut_items WHERE shortcut_id = ? ORDER BY line_order')
      .all(Number(shortcutId))
      .map(mapItem);
  },
  create(db, data) {
    const result = db.prepare(`INSERT INTO journal_shortcut_items
      (shortcut_id, line_order, account_code, account_name, side)
      VALUES (?, ?, ?, ?, ?)`).run(
      Number(data.shortcutId),
      Number(data.lineOrder),
      String(data.accountCode),
      String(data.accountName),
      String(data.side),
    );
    return mapItem(db.prepare('SELECT * FROM journal_shortcut_items WHERE id = ?').get(Number(result.lastInsertRowid)));
  },
  insertWithId(db, data) {
    db.prepare(`INSERT INTO journal_shortcut_items
      (id, shortcut_id, line_order, account_code, account_name, side)
      VALUES (?, ?, ?, ?, ?, ?)`).run(
      Number(data.id),
      Number(data.shortcutId),
      Number(data.lineOrder),
      String(data.accountCode),
      String(data.accountName),
      String(data.side),
    );
    return mapItem(db.prepare('SELECT * FROM journal_shortcut_items WHERE id = ?').get(Number(data.id)));
  },
  removeByShortcut(db, shortcutId) {
    return db.prepare('DELETE FROM journal_shortcut_items WHERE shortcut_id = ?').run(Number(shortcutId)).changes;
  },
};

module.exports = { mapShortcut, mapItem, shortcuts, items };
