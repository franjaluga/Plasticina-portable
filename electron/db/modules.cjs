'use strict';

const MODULE_IDS = [
  'documents',
  'document-book-detail',
  'utm',
  'tax-balance',
  'quick-journals',
  'cash-book',
  'audit',
  'manual-journals',
  'system-journals',
  'ledger',
  'payments',
  'niif-financial-position',
  'niif-income-statement',
  'financial-ratios',
  'conta-rj-import',
];

const DISABLED_BY_DEFAULT = new Set(['conta-rj-import']);

const MODULE_DEPENDENCIES = {
  'quick-journals': ['utm'],
  'financial-ratios': ['niif-financial-position', 'niif-income-statement'],
};

const DEFAULT_MODULES = MODULE_IDS.filter((id) => !DISABLED_BY_DEFAULT.has(id));

const COUNTRY_PRESETS = {
  CL: [...DEFAULT_MODULES],
  other: [
    'documents',
    'document-book-detail',
    'tax-balance',
    'audit',
    'manual-journals',
    'system-journals',
    'ledger',
    'payments',
    'niif-financial-position',
    'niif-income-statement',
    'financial-ratios',
  ],
  manual: [...MODULE_IDS],
};

function normalizeCountry(value) {
  if (value === 'CL' || value === 'other' || value === 'manual') return value;
  return null;
}

function expandModules(ids) {
  const selected = new Set(ids);
  let changed = true;
  while (changed) {
    changed = false;
    selected.forEach((id) => {
      (MODULE_DEPENDENCIES[id] || []).forEach((dependency) => {
        if (selected.has(dependency)) return;
        selected.add(dependency);
        changed = true;
      });
    });
  }
  return MODULE_IDS.filter((id) => selected.has(id));
}

function normalizeModules(value) {
  if (value === undefined || value === null) return [...DEFAULT_MODULES];
  let source = value;
  if (typeof source === 'string') {
    try {
      source = JSON.parse(source);
    } catch {
      source = null;
    }
  }
  if (!Array.isArray(source)) return [...DEFAULT_MODULES];
  const known = new Set(MODULE_IDS);
  const ids = [...new Set(source.map((id) => String(id)).filter((id) => known.has(id)))];
  return expandModules(ids);
}

module.exports = { MODULE_IDS, MODULE_DEPENDENCIES, DEFAULT_MODULES, COUNTRY_PRESETS, normalizeCountry, expandModules, normalizeModules };
