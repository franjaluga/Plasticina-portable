'use strict';

function mapTemplate(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    slug: String(row.slug),
    name: String(row.name),
    description: row.description === null || row.description === undefined ? null : String(row.description),
  };
}

function mapItem(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    templateId: Number(row.template_id),
    code: String(row.code),
    name: String(row.name),
    category: String(row.category),
  };
}

const templates = {
  list(db) {
    return db.prepare('SELECT * FROM account_templates ORDER BY id').all().map(mapTemplate);
  },
  find(db, id) {
    return mapTemplate(db.prepare('SELECT * FROM account_templates WHERE id = ?').get(Number(id)));
  },
  bySlug(db, slug) {
    return mapTemplate(db.prepare('SELECT * FROM account_templates WHERE slug = ?').get(String(slug)));
  },
  create(db, data) {
    const result = db.prepare('INSERT INTO account_templates (slug, name, description) VALUES (?, ?, ?)').run(
      String(data.slug),
      String(data.name),
      data.description === undefined || data.description === null ? null : String(data.description),
    );
    return templates.find(db, Number(result.lastInsertRowid));
  },
  insertWithId(db, data) {
    db.prepare('INSERT INTO account_templates (id, slug, name, description) VALUES (?, ?, ?, ?)').run(
      Number(data.id),
      String(data.slug),
      String(data.name),
      data.description === undefined || data.description === null ? null : String(data.description),
    );
    return templates.find(db, Number(data.id));
  },
  update(db, id, data) {
    db.prepare('UPDATE account_templates SET name = ?, description = ? WHERE id = ?').run(
      String(data.name),
      data.description === undefined || data.description === null ? null : String(data.description),
      Number(id),
    );
    return templates.find(db, Number(id));
  },
  updateIdentity(db, id, data) {
    db.prepare('UPDATE account_templates SET slug = ?, name = ?, description = ? WHERE id = ?').run(
      String(data.slug),
      String(data.name),
      data.description === undefined || data.description === null ? null : String(data.description),
      Number(id),
    );
    return templates.find(db, Number(id));
  },
  remove(db, id) {
    return db.prepare('DELETE FROM account_templates WHERE id = ?').run(Number(id)).changes > 0;
  },
};

const items = {
  list(db, templateId) {
    const sql = templateId === undefined || templateId === null
      ? 'SELECT * FROM account_template_items ORDER BY template_id, id'
      : 'SELECT * FROM account_template_items WHERE template_id = ? ORDER BY id';
    const rows = templateId === undefined || templateId === null
      ? db.prepare(sql).all()
      : db.prepare(sql).all(Number(templateId));
    return rows.map(mapItem);
  },
  find(db, id) {
    return mapItem(db.prepare('SELECT * FROM account_template_items WHERE id = ?').get(Number(id)));
  },
  create(db, data) {
    const result = db.prepare(`INSERT INTO account_template_items (template_id, code, name, category)
      VALUES (?, ?, ?, ?)`).run(
      Number(data.templateId),
      String(data.code),
      String(data.name),
      String(data.category),
    );
    return items.find(db, Number(result.lastInsertRowid));
  },
  insertWithId(db, data) {
    db.prepare(`INSERT INTO account_template_items (id, template_id, code, name, category)
      VALUES (?, ?, ?, ?, ?)`).run(
      Number(data.id),
      Number(data.templateId),
      String(data.code),
      String(data.name),
      String(data.category),
    );
    return items.find(db, Number(data.id));
  },
  update(db, id, data) {
    db.prepare('UPDATE account_template_items SET code = ?, name = ?, category = ? WHERE id = ?').run(
      String(data.code),
      String(data.name),
      String(data.category),
      Number(id),
    );
    return items.find(db, Number(id));
  },
  remove(db, id) {
    return db.prepare('DELETE FROM account_template_items WHERE id = ?').run(Number(id)).changes > 0;
  },
  removeByTemplate(db, templateId) {
    return db.prepare('DELETE FROM account_template_items WHERE template_id = ?').run(Number(templateId)).changes;
  },
};

module.exports = {
  mapTemplate,
  mapItem,
  templates,
  items,
};
