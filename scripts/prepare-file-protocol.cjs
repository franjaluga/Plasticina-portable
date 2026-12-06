const fs = require('node:fs');
const path = require('node:path');

const distDir = path.join(__dirname, '..', 'dist');
const indexPath = path.join(distDir, 'index.html');
const html = fs.readFileSync(indexPath, 'utf8');

let prepared = html.replace(/<link[^>]*\brel\s*=\s*["']modulepreload["'][^>]*>/gi, '');
prepared = prepared.replace(/<script([^>]*)>/g, (_match, attributes) => {
  const clean = attributes
    .replace(/\s+type\s*=\s*(?:"module"|'module')/gi, '')
    .replace(/\s+crossorigin(?:\s*=\s*(?:"[^"]*"|'[^']*'))?/gi, '')
    .replace(/\s+defer(?=\s|>)/gi, '');
  return `<script defer${clean}>`;
});

const problems = [];
if (/type\s*=\s*(?:"module"|'module')/i.test(prepared)) problems.push('aún queda type="module" en el HTML');
if (/modulepreload/i.test(prepared)) problems.push('aún quedan enlaces modulepreload en el HTML');
const scriptTags = prepared.match(/<script[^>]*\bdefer\b[^>]*>/gi) || [];
if (scriptTags.length === 0) problems.push('no se encontró ningún script con defer');

for (const tag of scriptTags) {
  const srcMatch = /\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')/i.exec(tag);
  if (!srcMatch) continue;
  const src = srcMatch[1] || srcMatch[2];
  if (/^(https?:)?\/\//i.test(src) || src.startsWith('data:')) continue;
  const assetPath = path.join(distDir, src.replace(/^\.\//, ''));
  if (!fs.existsSync(assetPath)) problems.push(`no existe el asset referenciado: ${src}`);
}

if (problems.length) {
  console.error(`ERROR: el renderer no quedó preparado para file:// (${problems.join('; ')}).`);
  process.exit(1);
}

if (prepared !== html) fs.writeFileSync(indexPath, prepared);
console.log('OK: renderer preparado para file://');
