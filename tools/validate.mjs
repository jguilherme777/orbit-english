import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const locales = ['pt-BR', 'en', 'es', 'fr', 'uk', 'de'];
const dicts = {};
for (const locale of locales) {
  dicts[locale] = JSON.parse(readFileSync(resolve(root, `i18n/${locale}.json`), 'utf8'));
}

const flat = (obj, prefix = '') => Object.entries(obj).flatMap(([key, value]) => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? flat(value, `${prefix}${key}.`)
    : [`${prefix}${key}`]
));

const allEn = new Set(Object.keys(dicts['en']));
const used = new Set();
const indexHtml = readFileSync(resolve(root, 'index.html'), 'utf8');
for (const match of indexHtml.matchAll(/data-i18n(?:-aria)?="([^"]+)"/g)) used.add(match[1]);
for (const file of readdirSync(resolve(root, 'js'))) {
  if (!file.endsWith('.js')) continue;
  const source = readFileSync(resolve(root, `js/${file}`), 'utf8');
  for (const match of source.matchAll(/t\(\s*['"]([a-z][a-z0-9-]*(?:\.[a-z0-9-]+)+)['"]/g)) used.add(match[1]);
  for (const match of source.matchAll(/t\(\s*`([^`]+)`/g)) used.add(match[1].replace(/\{[^}]*\}/g, ''));
}

const placeholderOk = (value, key) => {
  const pattern = new RegExp(`\\{[^}]+\\}`, 'g');
  const placeholders = new Set([...String(value).matchAll(pattern)].map((m) => m[0]));
  for (const other of locales) {
    const otherValue = dicts[other][key];
    if (otherValue === undefined) return `missing ${other} for ${key}`;
    const otherPlaceholders = new Set([...String(otherValue).matchAll(pattern)].map((m) => m[0]));
    if (placeholders.size && [...placeholders].some((p) => !otherPlaceholders.has(p))) {
      return `placeholder mismatch ${other} ${key} ${[...placeholders]} vs ${[...otherPlaceholders]}`;
    }
    if (placeholders.size !== otherPlaceholders.size) return `placeholder count mismatch ${other} ${key}`;
  }
  return null;
};

const missing = [];
const mismatched = [];
const emptyValues = [];
for (const key of [...used].sort()) {
  for (const locale of locales) {
    if (!Object.prototype.hasOwnProperty.call(dicts[locale], key)) missing.push(`${locale}:${key}`);
  }
  const problem = placeholderOk(dicts['en'], key);
  if (problem) mismatched.push(problem);
  for (const locale of locales) {
    const value = dicts[locale][key];
    if (typeof value === 'string' && value.trim() === '') emptyValues.push(`${locale}:${key}`);
  }
}
const enKeys = new Set(flat(dicts['en']));
const badLocales = locales.filter((locale) => new Set(flat(dicts[locale])).size !== enKeys.size || [...flat(dicts[locale])].some((k) => !enKeys.has(k)));
const badOrder = locales.filter((locale) => Object.keys(dicts[locale]).join('|') !== Object.keys(dicts['en']).join('|'));

console.log('used keys:', used.size, 'en keys:', enKeys.size);
console.log('missing:', missing.length ? missing : 'none');
console.log('placeholder problems:', mismatched.length ? mismatched : 'none');
console.log('empty values:', emptyValues.length ? emptyValues : 'none');
console.log('locale key drift:', badLocales.length ? badLocales : 'none');
console.log('locale key order drift:', badOrder.length ? badOrder : 'none');

const datasets = {};
for (const file of ['phrasal-verbs.json', 'idioms.json', 'us-uk.json']) {
  const data = JSON.parse(readFileSync(resolve(root, `data/${file}`), 'utf8'));
  datasets[file] = data;
  const entries = Array.isArray(data) ? data : Object.values(data)[0];
  console.log(file, Array.isArray(data) ? `${entries.length} entries` : Object.keys(data));
}
