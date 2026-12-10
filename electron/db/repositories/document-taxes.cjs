'use strict';

const { num } = require('../utils.cjs');

function mapDocumentTax(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    documentId: Number(row.document_id),
    code: String(row.code),
    rateBp: Number(row.rate_bp),
    amount: num(row.amount),
  };
}

function list(db, documentId) {
  const sql = documentId === undefined || documentId === null
    ? 'SELECT * FROM vc_document_taxes ORDER BY document_id, code, rate_bp, id'
    : 'SELECT * FROM vc_document_taxes WHERE document_id = ? ORDER BY code, rate_bp, id';
  const rows = documentId === undefined || documentId === null
    ? db.prepare(sql).all()
    : db.prepare(sql).all(Number(documentId));
  return rows.map(mapDocumentTax);
}

function find(db, id) {
  return mapDocumentTax(db.prepare('SELECT * FROM vc_document_taxes WHERE id = ?').get(Number(id)));
}

function create(db, data) {
  const timestamp = data.timestamp || new Date().toISOString();
  const result = db.prepare(`INSERT INTO vc_document_taxes
    (document_id, code, rate_bp, amount, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)`).run(
    Number(data.documentId),
    String(data.code),
    Number(data.rateBp),
    Number(data.amount),
    timestamp,
    timestamp,
  );
  return find(db, Number(result.lastInsertRowid));
}

function insertWithId(db, data, timestamp) {
  const stamp = timestamp || new Date().toISOString();
  db.prepare(`INSERT INTO vc_document_taxes
    (id, document_id, code, rate_bp, amount, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
    Number(data.id),
    Number(data.documentId),
    String(data.code),
    Number(data.rateBp),
    Number(data.amount),
    stamp,
    stamp,
  );
  return find(db, Number(data.id));
}

function removeByDocument(db, documentId) {
  return db.prepare('DELETE FROM vc_document_taxes WHERE document_id = ?').run(Number(documentId)).changes;
}

module.exports = {
  mapDocumentTax,
  list,
  find,
  create,
  insertWithId,
  removeByDocument,
};
