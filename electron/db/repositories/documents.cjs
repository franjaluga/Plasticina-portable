'use strict';

const { num, nullable, pesosEnteros } = require('../utils.cjs');

function montoEntero(value) {
  const parsed = pesosEnteros(value);
  if (parsed === null) throw new Error('Los montos deben ser enteros en pesos, sin decimales.');
  return parsed;
}

function mapDocument(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    ownerId: Number(row.owner_id),
    monthRegister: Number(row.month_register),
    yearRegister: Number(row.year_register),
    typeVc: String(row.type_vc),
    entityId: Number(row.entity_id),
    documentTypeId: Number(row.document_type_id),
    folio: Number(row.folio),
    date: String(row.date),
    rutRef: nullable(row.rut_ref),
    folioRef: row.folio_ref === null || row.folio_ref === undefined ? null : Number(row.folio_ref),
    tdRef: row.td_ref === null || row.td_ref === undefined ? null : Number(row.td_ref),
    dateCentralize: nullable(row.date_centralize),
    net: num(row.net),
    exempt: num(row.exempt),
    vatRec: num(row.vat_rec),
    vatNoRec: num(row.vat_no_rec),
    plusOthTax: num(row.plus_oth_tax),
    minusOthTax: num(row.minus_oth_tax),
    total: num(row.total),
  };
}

const COLUMNS = `owner_id, month_register, year_register, type_vc, entity_id, document_type_id,
  folio, date, rut_ref, folio_ref, td_ref, date_centralize,
  net, exempt, vat_rec, vat_no_rec, plus_oth_tax, minus_oth_tax, total`;

function values(data) {
  return [
    Number(data.ownerId),
    Number(data.monthRegister),
    Number(data.yearRegister),
    String(data.typeVc),
    Number(data.entityId),
    Number(data.documentTypeId),
    Number(data.folio),
    String(data.date),
    nullable(data.rutRef),
    data.folioRef === '' || data.folioRef === undefined ? null : data.folioRef,
    data.tdRef === '' || data.tdRef === undefined ? null : data.tdRef,
    nullable(data.dateCentralize),
    montoEntero(data.net),
    montoEntero(data.exempt),
    montoEntero(data.vatRec),
    montoEntero(data.vatNoRec),
    montoEntero(data.plusOthTax),
    montoEntero(data.minusOthTax),
    montoEntero(data.total),
  ];
}

function list(db, filters) {
  const source = filters || {};
  const clauses = [];
  const params = [];
  if (source.ownerId !== undefined && source.ownerId !== null) {
    clauses.push('owner_id = ?');
    params.push(Number(source.ownerId));
  }
  if (source.yearRegister !== undefined && source.yearRegister !== null) {
    clauses.push('year_register = ?');
    params.push(Number(source.yearRegister));
  }
  if (source.monthRegister !== undefined && source.monthRegister !== null) {
    clauses.push('month_register = ?');
    params.push(Number(source.monthRegister));
  }
  if (source.typeVc !== undefined && source.typeVc !== null) {
    clauses.push('type_vc = ?');
    params.push(String(source.typeVc));
  }
  const sql = `SELECT * FROM vc_documents${clauses.length ? ` WHERE ${clauses.join(' AND ')}` : ''}
    ORDER BY year_register, month_register, folio, id`;
  return db.prepare(sql).all(...params).map(mapDocument);
}

function find(db, id) {
  return mapDocument(db.prepare('SELECT * FROM vc_documents WHERE id = ?').get(Number(id)));
}

function findByTriple(db, rut, doctype, folio, ownerId) {
  if (ownerId !== undefined && ownerId !== null) {
    return mapDocument(db.prepare(`SELECT d.* FROM vc_documents d
      JOIN entities e ON e.id = d.entity_id
      WHERE e.rut = ? AND d.document_type_id = ? AND d.folio = ? AND d.owner_id = ? LIMIT 1`).get(
      String(rut),
      Number(doctype),
      Number(folio),
      Number(ownerId),
    ));
  }
  return mapDocument(db.prepare(`SELECT d.* FROM vc_documents d
    JOIN entities e ON e.id = d.entity_id
    WHERE e.rut = ? AND d.document_type_id = ? AND d.folio = ? LIMIT 1`).get(
    String(rut),
    Number(doctype),
    Number(folio),
  ));
}

function findByEntityTriple(db, entityId, doctype, folio, ownerId) {
  if (ownerId !== undefined && ownerId !== null) {
    return mapDocument(db.prepare(`SELECT * FROM vc_documents
      WHERE entity_id = ? AND document_type_id = ? AND folio = ? AND owner_id = ? LIMIT 1`).get(
      Number(entityId),
      Number(doctype),
      Number(folio),
      Number(ownerId),
    ));
  }
  return mapDocument(db.prepare(`SELECT * FROM vc_documents
    WHERE entity_id = ? AND document_type_id = ? AND folio = ? LIMIT 1`).get(
    Number(entityId),
    Number(doctype),
    Number(folio),
  ));
}

function create(db, data) {
  const result = db.prepare(`INSERT INTO vc_documents (${COLUMNS}) VALUES (${values(data).map(() => '?').join(', ')})`).run(...values(data));
  return find(db, Number(result.lastInsertRowid));
}

function insertWithId(db, data) {
  db.prepare(`INSERT INTO vc_documents (id, ${COLUMNS}) VALUES (${values(data).map(() => '?,').join('')}?)`)
    .run(Number(data.id), ...values(data));
  return find(db, Number(data.id));
}

function remove(db, id) {
  return db.prepare('DELETE FROM vc_documents WHERE id = ?').run(Number(id)).changes > 0;
}

function removeMany(db, ids) {
  if (!ids.length) return 0;
  const placeholders = ids.map(() => '?').join(', ');
  return db.prepare(`DELETE FROM vc_documents WHERE id IN (${placeholders})`).run(...ids.map(Number)).changes;
}

module.exports = {
  mapDocument,
  list,
  find,
  findByTriple,
  findByEntityTriple,
  create,
  insertWithId,
  remove,
  removeMany,
};
