// Source 3: plugin-shipped vi-VN copy that still has English words (or keys with no vi value at all).
// Usage: node scripts/i18n/plugin-vi.mjs   (needs the built plugin packages in node_modules)
import { readdirSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { KEEP, isEnglish } from './english-words.mjs';

const root = new URL('../../node_modules/@nocobase/', import.meta.url).pathname;
for (const pkg of readdirSync(root).filter((n) => n.startsWith('app-plugin-'))) {
  const dir = join(root, pkg, 'dist/client/locales');
  if (!existsSync(join(dir, 'vi-VN.js'))) {
    console.log(`${pkg}: NO vi-VN`);
    continue;
  }
  const vi = (await import(pathToFileURL(join(dir, 'vi-VN.js')).href)).default;
  const en = (await import(pathToFileURL(join(dir, 'en-US.js')).href)).default;
  const bad = [];
  let same = 0;
  const walk = (v, e, p) => {
    if (typeof v === 'string') {
      if (typeof e === 'string' && v === e && /\p{L}{3,}/u.test(v)) same++, bad.push(`${p} = SAME AS EN: ${v.slice(0, 60)}`);
      const w = (v.replace(/\{\{[^}]*\}\}/g, ' ').match(/\p{L}+/gu) ?? []).map((x) => x.toLowerCase()).filter((x) => !KEEP.has(x) && isEnglish(x));
      if (w.length && v !== e) bad.push(`${p} = ${v.slice(0, 80)} <${[...new Set(w)].join(',')}>`);
    } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, e?.[k], p ? `${p}.${k}` : k);
  };
  walk(vi, en, '');
  // keys of en with no vi
  const missing = [];
  const keys = (e, v, p) => {
    if (typeof e === 'string') {
      if (typeof v !== 'string') missing.push(p);
    } else if (e && typeof e === 'object') for (const [k, x] of Object.entries(e)) keys(x, v?.[k], p ? `${p}.${k}` : k);
  };
  keys(en, vi, '');
  console.log(`${pkg}: ${bad.length} english-looking, ${same} same-as-en, ${missing.length} missing keys`);
  for (const b of bad.slice(0, 15)) console.log('   ', b);
  for (const m of missing.slice(0, 5)) console.log('    MISSING', m);
}
