// One-off + repeatable normaliser for the Vietnamese copy: rewrites ONLY the text of string literals in
// client/**/vi-VN*.ts and the vi-VN JSON files (never comments or code). Rules, see .agents/rules/i18n-vi.md:
//   1. an English gloss in brackets after a Vietnamese word is dropped: "Cài đặt bán hàng (Selling Settings)" -> "Cài đặt bán hàng"
//   2. loanwords become the one Vietnamese name used everywhere (file -> tệp, link -> liên kết, ...)
//   3. exact replacements for phrases that need more than a word swap
// Usage: node scripts/i18n/fix-vi-values.mjs [--dry]
// TypeScript 7 (the compiler the build uses) has no JavaScript syntax-tree API; this script reads the 6.x one,
// installed under an alias (package.json `typescript-js-api`).
import ts from 'typescript-js-api';
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { EN, KEEP, isEnglish } from './english-words.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const dry = process.argv.includes('--dry');

// 3. phrases first (they contain words that rule 2 would otherwise change)
const PHRASES = [
  ['mail provider', 'provider thư'],
  ['model service', 'dịch vụ model'],
  ['Model service', 'Dịch vụ model'],
  ['Knowledge base', 'Cơ sở tri thức'],
  ['Theo series', 'Theo mẫu số'],
  ['theo series', 'theo mẫu số'],
  ['Stack trace', 'Dấu vết lỗi'],
  ['Backend memory', 'Backend bộ nhớ'],
  ['backend memory', 'backend bộ nhớ'],
  ['Cấp số như', 'Cấp số như'],
  ['Mở menu tài khoản', 'Mở trình đơn tài khoản'],
  ['Nhấn Escape để thoát', 'Nhấn Esc để thoát'],
  ['trên một framework linh hoạt', 'trên một bộ khung linh hoạt'],
  [
    'trên một framework giao diện linh hoạt',
    'trên một bộ khung giao diện linh hoạt',
  ],
  ['Quay lại terminal', 'Quay lại cửa sổ dòng lệnh'],
  ['internet URL', 'địa chỉ internet'],
  ['Namespace', 'Không gian tên'],
  ['Concurrency', 'Số việc chạy đồng thời'],
  ['Memory', 'Bộ nhớ'],
  ['model gateway', 'cổng model'],
  ['Script phần đầu', 'Mã lệnh phần đầu'],
  ['Script phần cuối', 'Mã lệnh phần cuối'],
  ['Materialized khung nhìn', 'Khung nhìn vật hoá'],
  [" (Banker's Rounding)", ''],
  ['Ràng buộc check', 'Ràng buộc kiểm tra'],
  ['System settings, Kế toán', 'Cài đặt hệ thống, Kế toán'],
  [', đặt như ERPNext', ''],
  ['gửi mail,', 'gửi thư,'],
  ['xem log của máy chủ', 'xem nhật ký của máy chủ'],
  ['file-mau', 'mau-nhap'],
  ['địa chỉ callback', 'địa chỉ gọi lại'],
  ['cài driver cơ sở dữ liệu', 'cài trình điều khiển cơ sở dữ liệu'],
  ['Bob tạm thời', 'Bình tạm thời'],
  [' (Stock UOM)', ''],
];
// 2. words, matched whole and not inside a code-like token (a.b, a_b, a/b, a-b, `a`, @a)
const WORDS = [
  ['files', 'tệp'],
  ['file', 'tệp'],
  ['links', 'liên kết'],
  ['link', 'liên kết'],
  ['menu', 'trình đơn'],
  ['logo', 'biểu trưng'],
  ['website', 'trang web'],
  ['modules', 'mô-đun'],
  ['module', 'mô-đun'],
  ['server', 'máy chủ'],
  ['process', 'tiến trình'],
  ['service', 'dịch vụ'],
  ['view', 'khung nhìn'],
];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const wordRes = WORDS.map(([w, to]) => [
  // not inside a code-like token; a full stop that ends a sentence is fine
  new RegExp('(?<![\\w./`@-])(' + w + ')(?![\\w/`@-]|\\.\\w)', 'gi'),
  to,
]);

// 1. gloss in brackets: every word English, none a kept term
function stripGlosses(text) {
  return text.replace(/\s*\(([A-Za-z][A-Za-z' -]+)\)/g, (m, inner) => {
    const words = inner
      .toLowerCase()
      .split(/[\s-]+/)
      .filter(Boolean);
    if (words.some((w) => KEEP.has(w))) return m;
    if (words.every((w) => EN.has(w) || isEnglish(w) || w.length > 3))
      return /^[a-z]+$/.test(inner) && inner.length < 4 ? m : '';
    return m;
  });
}

// Words that are names when written with a capital inside a sentence (the File plugin, the Server entry): only the
// lower-case form and a capital at the start of the text or of a sentence are swapped.
function swapWord(text, re, to) {
  return text.replace(re, (m, _w, offset) => {
    const before = text.slice(0, offset);
    const startOfSentence = /(^|[.!?:;]\s+|["“(]\s*)$/.test(before);
    const capital = m[0] !== m[0].toLowerCase();
    if (capital && !startOfSentence) return m;
    return capital ? cap(to) : to;
  });
}

function fixPlain(text) {
  let out = stripGlosses(text);
  for (const [from, to] of PHRASES) {
    const esc = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pre = /^[\p{L}\w]/u.test(from) ? '(?<![\\p{L}\\w])' : '';
    const post = /[\p{L}\w]$/u.test(from) ? '(?![\\p{L}\\w])' : '';
    out = out.replace(new RegExp(pre + esc + post, 'gu'), to);
  }
  for (const [re, to] of wordRes) out = swapWord(out, re, to);
  return out;
}

// {{interpolations}} and {single} placeholders are code: split them out and fix only the text between.
function fixText(text) {
  return text
    .split(/(\{\{[^}]*\}\}|\{[A-Za-z_.]+\}|\\u[0-9a-fA-F]{4})/)
    .map((part, i) => (i % 2 ? part : fixPlain(part)))
    .join('');
}

const files = execSync(
  `find client server/locales -name 'vi-VN*' -type f -o -name '*vi-VN.json' -type f`,
  { cwd: ROOT, encoding: 'utf8' },
)
  .trim()
  .split('\n')
  .sort();
let changedFiles = 0;
let changes = 0;
for (const rel of files) {
  const path = ROOT + rel;
  const src = readFileSync(path, 'utf8');
  let out = src;
  if (rel.endsWith('.json')) {
    const data = JSON.parse(src);
    const walk = (v) => {
      if (typeof v === 'string') {
        const n = fixText(v);
        if (n !== v) changes++;
        return n;
      }
      if (Array.isArray(v)) return v.map(walk);
      if (v && typeof v === 'object')
        return Object.fromEntries(
          Object.entries(v).map(([k, x]) => [k, walk(x)]),
        );
      return v;
    };
    const next = walk(data);
    out =
      JSON.stringify(next, null, src.includes('\n  ') ? 2 : 0) +
      (src.endsWith('\n') ? '\n' : '');
  } else {
    const sf = ts.createSourceFile(path, src, ts.ScriptTarget.Latest, true);
    const edits = [];
    const visit = (n) => {
      let start;
      let end;
      if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
        start = n.getStart() + 1;
        end = n.getEnd() - 1;
      } else if (ts.isTemplateHead(n)) {
        start = n.getStart() + 1;
        end = n.getEnd() - 2;
      } else if (ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) {
        start = n.getStart() + 1;
        end = n.getEnd() - (ts.isTemplateTail(n) ? 1 : 2);
      }
      if (start !== undefined) {
        const p = n.parent;
        const isImport =
          ts.isImportDeclaration(p) ||
          ts.isExportDeclaration(p) ||
          ts.isLiteralTypeNode(p);
        const isKey = ts.isPropertyAssignment(p) && p.name === n;
        if (!isImport && !isKey) {
          const raw = src.slice(start, end);
          const next = fixText(raw);
          if (next !== raw) edits.push([start, end, next]);
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
    for (const [s, e, t] of edits.sort((a, b) => b[0] - a[0]))
      out = out.slice(0, s) + t + out.slice(e);
    changes += edits.length;
  }
  if (out !== src) {
    changedFiles++;
    if (!dry) writeFileSync(path, out);
  }
}
console.log(
  `${dry ? 'would change' : 'changed'} ${changes} strings in ${changedFiles} files`,
);
