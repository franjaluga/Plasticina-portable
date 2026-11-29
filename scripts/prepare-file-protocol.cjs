const fs = require('node:fs');
const path = require('node:path');

const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
const html = fs.readFileSync(indexPath, 'utf8');
const prepared = html.replace(/<script([^>]*)>/g, (_match, attributes) => {
  const clean = attributes
    .replace(/\s+(?:type="module"|crossorigin)/g, '')
    .replace(/\s+defer(?=\s|>)/g, '');
  return `<script defer${clean}>`;
});

if (prepared !== html) fs.writeFileSync(indexPath, prepared);
console.log('OK: renderer preparado para file://');
