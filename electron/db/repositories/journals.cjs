'use strict';

const { num, pesosEnteros } = require('../utils.cjs');

function montoEntero(value) {
  const parsed = pesosEnteros(value);
  if (parsed === null) throw new Error('Los montos deben ser enteros en pesos, sin decimales.');
  return parsed;
}

function mapJournal(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    ownerId: Number(row.owner_id),
    vcDocumentId: row.vc_document_id === null || row.vc_document_id === undefined ? null : Number(row.vc_document_id),
    refDocPayed: row.ref_doc_payed === null || row.ref_doc_payed === undefined ? null : Number(row.ref_doc_payed),
    year: Number(row.year),
    entryNumber: Number(row.entry_number),
    date: String(row.date),
    description: row.description === null || row.description === undefined ? null : String(row.description),
    totalDebit: num(row.total_debit),
    totalCredit: num(row.total_credit),
    isBalanced: Number(row.is_balanced) === 1,
    imported: Number(row.imported) === 1,
    createdAt: row.created_at === null || row.created_at === undefined ? null : String(row.created_at),
    updatedAt: row.updated_at === null || row.updated_at === undefined ? null : String(row.updated_at),
  };
}

function mapEntry(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    journalId: Number(row.journal_id),
    accountCode: String(row.account_code),
    componentName: String(row.component_name || 'manual'),
    debit: num(row.debit),
    credit: num(row.credit),
    taxBaseOverride: row.tax_base_override === null || row.tax_base_override === undefined
      ? null
      : num(row.tax_base_override),
  };
}

function list(db, filters) {
  const source = filters || {};
  const clauses = [];
  const params = [];
  if (source.ownerId !== undefined && source.ownerId !== null) {
    clauses.push('owner_id = ?');
    params.push(Number(source.ownerId));
  }
  if (source.year !== undefined && source.year !== null) {
    clauses.push('year = ?');
    params.push(Number(source.year));
  }
  if (source.dateFrom !== undefined && source.dateFrom !== null) {
    clauses.push('date >= ?');
    params.push(String(source.dateFrom));
  }
  if (source.dateTo !== undefined && source.dateTo !== null) {
    clauses.push('date <= ?');
    params.push(String(source.dateTo));
  }
  if (source.vcDocumentId !== undefined && source.vcDocumentId !== null) {
    clauses.push('vc_document_id = ?');
    params.push(Number(source.vcDocumentId));
  }
  if (source.refDocPayed !== undefined && source.refDocPayed !== null) {
    clauses.push('ref_doc_payed = ?');
    params.push(Number(source.refDocPayed));
  }
  const sql = `SELECT * FROM journals${clauses.length ? ` WHERE ${clauses.join(' AND ')}` : ''}
    ORDER BY date, entry_number, id`;
  return db.prepare(sql).all(...params).map(mapJournal);
}

function find(db, id) {
  return mapJournal(db.prepare('SELECT * FROM journals WHERE id = ?').get(Number(id)));
}

function hasForDocument(db, documentId) {
  return Boolean(db.prepare('SELECT 1 AS found FROM journals WHERE vc_document_id = ? LIMIT 1').get(Number(documentId)));
}

function relatedIds(db, documentId) {
  return db.prepare(`SELECT id FROM journals WHERE vc_document_id = ? OR ref_doc_payed = ?`).all(
    Number(documentId),
    Number(documentId),
  ).map((row) => Number(row.id));
}

function nextEntryNumber(db, ownerId, year) {
  const row = db.prepare(`SELECT COALESCE(MAX(entry_number), 0) + 1 AS next
    FROM journals WHERE owner_id = ? AND year = ?`).get(Number(ownerId), Number(year));
  return Number(row.next);
}

function entryNumbers(db, ownerId, year) {
  return db.prepare('SELECT entry_number FROM journals WHERE owner_id = ? AND year = ? ORDER BY entry_number')
    .all(Number(ownerId), Number(year))
    .map((row) => Number(row.entry_number));
}

function insert(db, data, timestamp) {
  const result = db.prepare(`INSERT INTO journals
    (owner_id, vc_document_id, ref_doc_payed, year, entry_number, date, description,
      total_debit, total_credit, is_balanced, imported, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    Number(data.ownerId),
    data.vcDocumentId === undefined || data.vcDocumentId === null ? null : Number(data.vcDocumentId),
    data.refDocPayed === undefined || data.refDocPayed === null ? null : Number(data.refDocPayed),
    Number(data.year),
    Number(data.entryNumber),
    String(data.date),
    data.description === undefined || data.description === null ? null : String(data.description),
    montoEntero(data.totalDebit),
    montoEntero(data.totalCredit),
    data.isBalanced === false ? 0 : 1,
    data.imported === true ? 1 : 0,
    timestamp,
    timestamp,
  );
  return find(db, Number(result.lastInsertRowid));
}

function insertWithId(db, data, timestamp) {
  db.prepare(`INSERT INTO journals
    (id, owner_id, vc_document_id, ref_doc_payed, year, entry_number, date, description,
      total_debit, total_credit, is_balanced, imported, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    Number(data.id),
    Number(data.ownerId),
    data.vcDocumentId === undefined || data.vcDocumentId === null ? null : Number(data.vcDocumentId),
    data.refDocPayed === undefined || data.refDocPayed === null ? null : Number(data.refDocPayed),
    Number(data.year),
    Number(data.entryNumber),
    String(data.date),
    data.description === undefined || data.description === null ? null : String(data.description),
    montoEntero(data.totalDebit),
    montoEntero(data.totalCredit),
    data.isBalanced === false ? 0 : 1,
    data.imported === true ? 1 : 0,
    timestamp,
    timestamp,
  );
  return find(db, Number(data.id));
}

function update(db, id, data) {
  if (data.year !== undefined && data.entryNumber !== undefined) {
    db.prepare(`UPDATE journals SET date = ?, year = ?, entry_number = ?, description = ?, total_debit = ?, total_credit = ?,
      is_balanced = ?, updated_at = ? WHERE id = ?`).run(
      String(data.date),
      Number(data.year),
      Number(data.entryNumber),
      data.description === undefined || data.description === null ? null : String(data.description),
      montoEntero(data.totalDebit),
      montoEntero(data.totalCredit),
      data.isBalanced === false ? 0 : 1,
      data.updatedAt || new Date().toISOString(),
      Number(id),
    );
    return find(db, Number(id));
  }
  db.prepare(`UPDATE journals SET date = ?, description = ?, total_debit = ?, total_credit = ?,
    is_balanced = ?, updated_at = ? WHERE id = ?`).run(
    String(data.date),
    data.description === undefined || data.description === null ? null : String(data.description),
    montoEntero(data.totalDebit),
    montoEntero(data.totalCredit),
    data.isBalanced === false ? 0 : 1,
    data.updatedAt || new Date().toISOString(),
    Number(id),
  );
  return find(db, Number(id));
}

function remove(db, id) {
  return db.prepare('DELETE FROM journals WHERE id = ?').run(Number(id)).changes > 0;
}

function removeMany(db, ids) {
  if (!ids.length) return 0;
  const placeholders = ids.map(() => '?').join(', ');
  return db.prepare(`DELETE FROM journals WHERE id IN (${placeholders})`).run(...ids.map(Number)).changes;
}

function paidAmount(db, ownerId, documentId, accountCode, column) {
  const safeColumn = column === 'debit' ? 'debit' : 'credit';
  const row = db.prepare(`SELECT COALESCE(SUM(e.${safeColumn}), 0) AS paid
    FROM journal_entries e JOIN journals j ON j.id = e.journal_id
    WHERE j.owner_id = ? AND j.ref_doc_payed = ? AND e.account_code = ?`).get(
    Number(ownerId),
    Number(documentId),
    String(accountCode),
  );
  return num(row.paid);
}

const entries = {
  listAll(db) {
    return db.prepare('SELECT * FROM journal_entries ORDER BY journal_id, id').all().map(mapEntry);
  },
  byJournal(db, journalId) {
    return db.prepare('SELECT * FROM journal_entries WHERE journal_id = ? ORDER BY id').all(Number(journalId)).map(mapEntry);
  },
  find(db, id) {
    return mapEntry(db.prepare('SELECT * FROM journal_entries WHERE id = ?').get(Number(id)));
  },
  setTaxBaseOverride(db, id, value) {
    db.prepare('UPDATE journal_entries SET tax_base_override = ?, updated_at = ? WHERE id = ?').run(
      value === null || value === undefined ? null : montoEntero(value),
      new Date().toISOString(),
      Number(id),
    );
    return mapEntry(db.prepare('SELECT * FROM journal_entries WHERE id = ?').get(Number(id)));
  },
  create(db, journalId, entry, timestamp) {
    const result = db.prepare(`INSERT INTO journal_entries
      (journal_id, account_code, component_name, debit, credit, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
      Number(journalId),
      String(entry.accountCode),
      String(entry.componentName || 'manual'),
      montoEntero(entry.debit),
      montoEntero(entry.credit),
      timestamp,
      timestamp,
    );
    return mapEntry(db.prepare('SELECT * FROM journal_entries WHERE id = ?').get(Number(result.lastInsertRowid)));
  },
  insertWithId(db, data, timestamp) {
    db.prepare(`INSERT INTO journal_entries
      (id, journal_id, account_code, component_name, debit, credit, tax_base_override, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      Number(data.id),
      Number(data.journalId),
      String(data.accountCode),
      String(data.componentName || 'manual'),
      num(data.debit),
      num(data.credit),
      data.taxBaseOverride === undefined || data.taxBaseOverride === null ? null : montoEntero(data.taxBaseOverride),
      timestamp,
      timestamp,
    );
  },
  removeByJournal(db, journalId) {
    return db.prepare('DELETE FROM journal_entries WHERE journal_id = ?').run(Number(journalId)).changes;
  },
  removeMany(db, ids) {
    if (!ids.length) return 0;
    const placeholders = ids.map(() => '?').join(', ');
    return db.prepare(`DELETE FROM journal_entries WHERE journal_id IN (${placeholders})`).run(...ids.map(Number)).changes;
  },
  removeByIds(db, ids) {
    if (!ids.length) return 0;
    const placeholders = ids.map(() => '?').join(', ');
    return db.prepare(`DELETE FROM journal_entries WHERE id IN (${placeholders})`).run(...ids.map(Number)).changes;
  },
};

module.exports = {
  mapJournal,
  mapEntry,
  list,
  find,
  hasForDocument,
  relatedIds,
  nextEntryNumber,
  entryNumbers,
  insert,
  insertWithId,
  update,
  remove,
  removeMany,
  paidAmount,
  entries,
};
