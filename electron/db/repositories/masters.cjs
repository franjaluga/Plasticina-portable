'use strict';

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
    return mapEntity(db.prepare('SELECT * FROM entities WHERE rut = ?').get(String(rut)));
  },
  create(db, data) {
    const result = db.prepare('INSERT INTO entities (rut, name) VALUES (?, ?)').run(String(data.rut), String(data.name));
    return entities.find(db, Number(result.lastInsertRowid));
  },
  insertWithId(db, data) {
    db.prepare('INSERT INTO entities (id, rut, name) VALUES (?, ?, ?)').run(Number(data.id), String(data.rut), String(data.name));
    return entities.find(db, Number(data.id));
  },
  findOrCreate(db, data) {
    return entities.byRut(db, data.rut) || entities.create(db, data);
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
