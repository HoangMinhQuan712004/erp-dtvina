// Source 2: English words left in the server's Vietnamese words (server/locales/vi-VN.ts) and keys it lacks.
// Usage: npx tsx scripts/i18n/server-vi.ts
import en from '../../server/locales/en-US.ts';
import vi from '../../server/locales/vi-VN.ts';
import { englishWordsOf } from './english-words.mjs';

const bad: string[] = [];
const missing: string[] = [];
function walk(v: unknown, e: unknown, p: string) {
  if (typeof v === 'string') {
    const w = englishWordsOf(v);
    if (w.length) bad.push(`${p} = ${v.slice(0, 90)} <${w.join(',')}>`);
  } else if (v && typeof v === 'object')
    for (const [k, x] of Object.entries(v)) walk(x, (e as Record<string, unknown>)?.[k], p ? `${p}.${k}` : k);
}
function keys(e: unknown, v: unknown, p: string) {
  if (typeof e === 'string') {
    if (typeof v !== 'string') missing.push(p);
  } else if (e && typeof e === 'object')
    for (const [k, x] of Object.entries(e)) keys(x, (v as Record<string, unknown>)?.[k], p ? `${p}.${k}` : k);
}
walk(vi, en, '');
keys(en, vi, '');
console.log(`english in vi: ${bad.length}; keys missing in vi: ${missing.length}`);
for (const b of bad) console.log(b);
for (const m of missing) console.log('MISSING', m);
