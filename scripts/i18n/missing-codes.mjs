// Server error/reason codes (ALL_CAPS literals in server/) that have no key in any client vi-VN locale, neither as the
// code nor in camelCase. Their message reaches the person in the server's English. Usage: node scripts/i18n/missing-codes.mjs
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const sh = (c) => execSync(c, { cwd: new URL('../../', import.meta.url).pathname, encoding: 'utf8', maxBuffer: 1 << 28 });
const codes = [...new Set(sh(`grep -rhoE "'[A-Z][A-Z0-9]+(_[A-Z0-9]+)+'" server --include=*.ts`).split('\n').filter(Boolean).map((s) => s.replace(/'/g, '')))].sort();
const viFiles = sh(`find client -name 'vi-VN*' -type f`).trim().split('\n');
const vi = viFiles.map((f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8')).join('\n');
const camel = (s) => s.toLowerCase().replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
const missing = codes.filter((c) => !new RegExp(`['"\\s.]${c}['"]?\\s*:`).test(vi) && !new RegExp(`['"\\s.]${camel(c)}['"]?\\s*:`).test(vi));
console.log(missing.length, 'of', codes.length);
console.log(missing.join('\n'));
