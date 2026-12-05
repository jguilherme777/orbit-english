import { readFileSync } from 'node:fs';
const html = readFileSync('index.html', 'utf8');
const ids = [...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
console.log([...new Set(ids)].join('\n'));
