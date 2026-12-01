// Static scan: vi-VN values that still read as English. Output: /tmp/erp2-tiengviet/vi-values.json
import { writeFileSync } from 'node:fs';
import vi from "../../client/locales/vi-VN.ts";
import { englishWordsOf } from './english-words.mjs';

const out: { key: string; value: string; words: string[] }[] = [];
function walk(o: unknown, p: string) {
  if (typeof o === 'string') {
    const bad = englishWordsOf(o);
    if (bad.length) out.push({ key: p, value: o, words: [...new Set(bad)] });
  } else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) walk(v, p ? `${p}.${k}` : k);
}
walk(vi, '');
writeFileSync('/tmp/erp2-tiengviet/vi-values.json', JSON.stringify(out, null, 1));
console.log(out.length);
