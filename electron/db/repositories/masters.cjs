'use strict';

const { normalizeRut } = require('../utils.cjs');

function mapEntity(row) {
  if (!row) return null;
  return { id: Number(row.id), rut: String(row.rut), name: String(row.name) };
}

function mapDocumentType(row) {
  if (!row) return null;
  return { id: Number(row.id), doctype: Number(row.doctype), name: String(row.name) };
}

const entities = {
  list(db) {
    return db.prepare('SELECT * FROM entities ORDER BY id').all().map(mapEntity);
  },
  find(db, id) {
    return mapEntity(db.prepare('SELECT * FROM entities WHERE id = ?').get(Number(id)));
  },
  byRut(db, rut) {
    return mapEntity(db.prepare('SELECT * FROM entities WHERE rut = ?').get(normalizeRut(rut)));
  },
  create(db, data) {
    const result = db.prepare('INSERT INTO entities (rut, name) VALUES (?, ?)').run(normalizeRut(data.rut), String(data.name));
    return entities.find(db, Number(result.lastInsertRowid));
  },
  insertWithId(db, data) {
    db.prepare('INSERT INTO entities (id, rut, name) VALUES (?, ?, ?)').run(Number(data.id), normalizeRut(data.rut), String(data.name));
    return entities.find(db, Number(data.id));
  },
  findOrCreate(db, data) {
    const existing = entities.byRut(db, data.rut);
    if (!existing) return entities.create(db, data);
    if (data.name && existing.name !== data.name) {
      db.prepare('UPDATE entities SET name = ? WHERE id = ?').run(String(data.name), existing.id);
      return entities.find(db, existing.id);
    }
    return existing;
  },
};

const documentTypes = {
  list(db) {
    return db.prepare('SELECT * FROM document_types ORDER BY doctype').all().map(mapDocumentType);
  },
  find(db, id) {
    return mapDocumentType(db.prepare('SELECT * FROM document_types WHERE id = ?').get(Number(id)));
  },
  byDoctype(db, doctype) {
    return mapDocumentType(db.prepare('SELECT * FROM document_types WHERE doctype = ?').get(Number(doctype)));
  },
  create(db, data) {
    const result = db.prepare('INSERT INTO document_types (doctype, name) VALUES (?, ?)').run(
      Number(data.doctype),
      String(data.name),
    );
    return documentTypes.find(db, Number(result.lastInsertRowid));
  },
  insertWithId(db, data) {
    db.prepare('INSERT INTO document_types (id, doctype, name) VALUES (?, ?, ?)').run(
      Number(data.id),
      Number(data.doctype),
      String(data.name),
    );
    return documentTypes.find(db, Number(data.id));
  },
  findOrCreate(db, data) {
    return documentTypes.byDoctype(db, data.doctype) || documentTypes.create(db, data);
  },
};

module.exports = {
  mapEntity,
  mapDocumentType,
  entities,
  documentTypes,
};
