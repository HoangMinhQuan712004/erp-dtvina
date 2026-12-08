// Static scan: user-visible English text hard-coded in client .tsx (JSX text, string attributes, toast/title strings).
// Usage: node scripts/i18n/hardcoded-tsx.mjs [--json out.json]   (also imported by tests/client/vi-copy-english.test.ts)
// TypeScript 7 (the compiler the build uses) has no JavaScript syntax-tree API; this script reads the 6.x one,
// installed under an alias (package.json `typescript-js-api`).
import ts from 'typescript-js-api';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { englishWordsOf } from './english-words.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const ATTRS = new Set([
  'placeholder',
  'title',
  'aria-label',
  'alt',
  'label',
  'description',
  'emptyText',
  'tooltip',
  'ariaLabel',
  'text',
  'heading',
  'subtitle',
  'caption',
  'hint',
  'helperText',
  'confirmLabel',
  'cancelLabel',
]);
const SKIP_DIRS = [
  'client/components/ui',
  'client/locales',
  'client/theme',
  'client/extensions/nocobase-workflow-management',
];

function* files(dir) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.tsx$/.test(n)) yield p;
  }
}

// Codes, numbers and capital-letter tokens (HDB-2026-00003, ABCD-EFGH, sm) are not copy.
function englishWords(text) {
  const t = text
    .replace(/\S*[\d{}[\]]\S*/g, ' ')
    .replace(/\b[A-Z][A-Z-]+\b/g, ' ')
    .replace(/\b(?:sm|md|lg|xl)\b/g, ' ');
  return englishWordsOf(t);
}

export function scan() {
  const out = [];
  for (const f of files(join(ROOT, 'client'))) {
    const rel = relative(ROOT, f);
    if (SKIP_DIRS.some((d) => rel.startsWith(d))) continue;
    const src = readFileSync(f, 'utf8');
    const sf = ts.createSourceFile(
      f,
      src,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    const push = (node, kind, text) => {
      const words = englishWords(text);
      if (!words.length) return;
      const { line } = sf.getLineAndCharacterOfPosition(node.getStart());
      out.push({
        file: rel,
        line: line + 1,
        kind,
        text: text.trim().slice(0, 120),
        words,
      });
    };
    const visit = (n) => {
      if (ts.isJsxText(n)) {
        const t = n.getText().replace(/\s+/g, ' ').trim();
        if (t && /\p{L}/u.test(t)) push(n, 'jsx', t);
      } else if (
        ts.isJsxAttribute(n) &&
        n.initializer &&
        ATTRS.has(n.name.getText()) &&
        ts.isStringLiteral(n.initializer)
      ) {
        push(n, `attr:${n.name.getText()}`, n.initializer.text);
      } else if (
        ts.isCallExpression(n) &&
        /^(toast(\.\w+)?|alert|confirm)$/.test(n.expression.getText()) &&
        n.arguments[0] &&
        ts.isStringLiteralLike(n.arguments[0])
      ) {
        push(n, 'toast', n.arguments[0].text);
      } else if (
        ts.isPropertyAssignment(n) &&
        /^(title|label|description|placeholder|emptyText|header)$/.test(
          n.name.getText(),
        ) &&
        ts.isStringLiteralLike(n.initializer) &&
        /\s|^[A-Z]/.test(n.initializer.text)
      ) {
        push(n, `prop:${n.name.getText()}`, n.initializer.text);
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const res = scan();
  const i = process.argv.indexOf('--json');
  if (i > 0) writeFileSync(process.argv[i + 1], JSON.stringify(res, null, 1));
  for (const r of res)
    console.log(
      `${r.file}:${r.line} [${r.kind}] ${r.text} <${r.words.join(',')}>`,
    );
  console.log(res.length);
}
