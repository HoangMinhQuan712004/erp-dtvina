// Static scan: string literals in .ts/.tsx that read as English sentences/phrases (>=2 English words).
// Usage: node scripts/i18n/english-strings.mjs <dir> [--json out.json]
// Used for client/ code and for server/ code (user-visible text sent by the server).
// TypeScript 7 (the compiler the build uses) has no JavaScript syntax-tree API; this script reads the 6.x one,
// installed under an alias (package.json `typescript-js-api`).
import ts from 'typescript-js-api';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EN, KEEP } from './english-words.mjs';

const NOT_EN = new Set([
  'con',
  'can',
  'ten',
  'net',
  'tab',
  'mid',
  'min',
  'max',
  'sum',
  'ref',
  'pay',
  'sub',
  'ngo',
]);

function* files(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) {
      if (!/node_modules|\/locales|\/dist|\/ui$/.test(p)) yield* files(p);
    } else if (/\.tsx?$/.test(n)) yield p;
  }
}

export function scanDir(dir) {
  const out = [];
  for (const f of files(dir)) {
    const sf = ts.createSourceFile(
      f,
      readFileSync(f, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    );
    const v = (n) => {
      if (ts.isStringLiteralLike(n) || ts.isJsxText(n)) {
        const t = ts.isJsxText(n) ? n.getText() : n.text;
        const p = n.parent;
        const skip =
          ts.isImportDeclaration(p) ||
          ts.isExportDeclaration(p) ||
          ts.isLiteralTypeNode(p) ||
          (ts.isCallExpression(p) &&
            /^(require|import|describeRoute|logger\.\w+|console\.\w+)$/.test(
              p.expression.getText(),
            ));
        if (!skip) {
          const words = (t.match(/\p{L}{3,}/gu) ?? []).map((w) =>
            w.toLowerCase(),
          );
          const en = words.filter(
            (w) => EN.has(w) && !KEEP.has(w) && !NOT_EN.has(w),
          );
          if (
            words.length >= 2 &&
            en.length >= 2 &&
            /\s/.test(t.trim()) &&
            !/^[a-z_.:\-/{}$#@]+$/.test(t)
          ) {
            const { line } = sf.getLineAndCharacterOfPosition(n.getStart());
            out.push({
              file: f,
              line: line + 1,
              text: t.trim().replace(/\s+/g, ' ').slice(0, 140),
              words: [...new Set(en)],
            });
          }
        }
      }
      ts.forEachChild(n, v);
    };
    v(sf);
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const res = scanDir(process.argv[2]);
  const i = process.argv.indexOf('--json');
  if (i > 0) writeFileSync(process.argv[i + 1], JSON.stringify(res, null, 1));
  for (const r of res)
    console.log(
      `${r.file.replace(process.cwd() + '/', '')}:${r.line} ${r.text}`,
    );
  console.log(res.length);
}
