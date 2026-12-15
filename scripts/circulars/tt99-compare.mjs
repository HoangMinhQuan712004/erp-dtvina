#!/usr/bin/env node
/**
 * Read-only comparison of what erp2 says is "per Thông tư 99/2025/TT-BTC" against the circular's own text, kept as machine
 * readable fixtures in tests/fixtures/circulars/tt99/ (accounts.json, b01-dn.json, b02-dn.json, b03-dn-direct.json,
 * b03-dn-indirect.json, forms.json). Writes nothing; prints extras, missing, wrong names, wrong numbers, wrong parents,
 * wrong order and wrong formulas.
 *
 *   node --no-warnings scripts/circulars/tt99-compare.mjs            text report
 *   node --no-warnings scripts/circulars/tt99-compare.mjs --json     the same findings as JSON
 *   node --no-warnings scripts/circulars/tt99-compare.mjs --strict   exit 1 when any finding is left (for a test)
 *
 * `--strict` counts every finding except the counts, the lines for a human eye, the signals that have a verdict, and the
 * EXEMPT list below: each hidden row of a statement and each indicator that needs accounts the company opens itself, with the reason.
 * Anything else, one letter of a name included, makes it exit 1.
 *
 * Signals (the four "lấy số" kinds: an account the guidance names that erp2 does not sum, or the other way round) are settled by a person
 * in tests/fixtures/circulars/<tt99|tt133>/howto-verdicts.json, one entry per signal under the id the report prints with `--verdict-ids`:
 * `{ "verdict": "khớp", "reason": "…" }` where the reason cites the circular's text. A signal with no verdict, any verdict other than `khớp`
 * (`lệch`, and the retired `chủ đích`: a deliberate difference from the text is not allowed), and a verdict whose signal no longer exists make
 * `--strict` exit 1.
 *
 * It imports TypeScript (Node strips the types), so it needs Node 22.6 or newer.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// A template module that builds on another imports it as `./x.js` (the TypeScript convention); Node strips types but does not map
// the extension, so this hook does.
register(
  `data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
    try {
      return await next(specifier, context);
    } catch (error) {
      if (specifier.startsWith('.') && specifier.endsWith('.js'))
        return next(specifier.slice(0, -3) + '.ts', context);
      throw error;
    }
  }`)}`,
);

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);
// The circular compared: `CIRCULAR_PROFILE=tt133` for Thông tư 133/2016 (default tt99). Each profile names its chart, its template and
// category modules, the statements, the print templates and the roots of the tree; the checks are the same.
const PROFILE_KEY = process.env.CIRCULAR_PROFILE === 'tt133' ? 'tt133' : 'tt99';
const PROFILES = {
  tt99: {
    chart: 'vn_tt99_2025',
    templatesModule: 'tt99-templates.ts',
    templatesExport: 'TT99_TEMPLATES',
    // B01-DNKLT, of an enterprise that is not a going concern; B02-DNKLT and B03-DNKLT run the templates of B02-DN and B03-DN
    extraTemplatesModule: 'tt99-sets-templates.ts',
    extraTemplatesExport: 'TT99_SET_TEMPLATES',
    categoriesModule: 'tt99-categories.ts',
    categoriesExport: 'TT99_CATEGORIES',
    categoryPrefix: /^TT99-/u,
    categoryLabel: 'nhóm chỉ tiêu TT99-…',
    categoryFile: 'tt99-categories.ts',
    flowFile: 'flow-profiles.ts',
    flowConst: 'const TT99_FLOW_RULES',
    indirectRules: { 14: '04', 15: '05', 16: '06', 17: '07' },
    statements: [
      { key: 'B01', file: 'b01-dn.json', label: 'B01-DN' },
      { key: 'B02', file: 'b02-dn.json', label: 'B02-DN' },
      { key: 'B03I', file: 'b03-dn-indirect.json', label: 'B03-DN gián tiếp' },
      { key: 'B03D', file: 'b03-dn-direct.json', label: 'B03-DN trực tiếp' },
      { key: 'B01KLT', file: 'b01-dnklt.json', label: 'B01-DNKLT' },
    ],
    print: [
      { file: 'b01-dn.docx', fx: 'b01-dn.json', label: 'mẫu in B01-DN' },
      { file: 'b02-dn.docx', fx: 'b02-dn.json', label: 'mẫu in B02-DN' },
      {
        file: 'b03-dn-truc-tiep.docx',
        fx: 'b03-dn-direct.json',
        label: 'mẫu in B03-DN trực tiếp',
      },
      {
        file: 'b03-dn-gian-tiep.docx',
        fx: 'b03-dn-indirect.json',
        label: 'mẫu in B03-DN gián tiếp',
      },
      {
        file: 'b01-tt99-dnklt.docx',
        fx: 'b01-dnklt.json',
        label: 'mẫu in B01-DNKLT',
      },
      // Điều 24 khoản 3: B02-DNKLT and B03-DNKLT are the layouts of B02-DN and B03-DN under their own form numbers.
      {
        file: 'b02-tt99-dnklt.docx',
        fx: 'b02-dn.json',
        formLine: 'Mẫu số B 02 – DNKLT',
        label: 'mẫu in B02-DNKLT',
      },
      {
        file: 'b03-tt99-dnklt-truc-tiep.docx',
        fx: 'b03-dn-direct.json',
        formLine: 'Mẫu số B 03 – DNKLT',
        label: 'mẫu in B03-DNKLT trực tiếp',
      },
      {
        file: 'b03-tt99-dnklt-gian-tiep.docx',
        fx: 'b03-dn-indirect.json',
        formLine: 'Mẫu số B 03 – DNKLT',
        label: 'mẫu in B03-DNKLT gián tiếp',
      },
      {
        file: 'b01a-tt99.docx',
        fx: 'b01a-dn.json',
        // The circular prints "..." for the lines of a full interim form: they are those of the annual form.
        rowsFrom: 'b01-dn.json',
        label: 'mẫu in B01a-DN',
      },
      {
        file: 'b02a-tt99.docx',
        fx: 'b02a-dn.json',
        // The circular prints "..." for the lines of a full interim form: they are those of the annual form.
        rowsFrom: 'b02-dn.json',
        label: 'mẫu in B02a-DN',
      },
      {
        file: 'b03a-tt99-truc-tiep.docx',
        fx: 'b03a-dn-direct.json',
        // The circular prints "..." for the lines of a full interim form: they are those of the annual form.
        rowsFrom: 'b03-dn-direct.json',
        label: 'mẫu in B03a-DN trực tiếp',
      },
      {
        file: 'b03a-tt99-gian-tiep.docx',
        fx: 'b03a-dn-indirect.json',
        // The circular prints "..." for the lines of a full interim form: they are those of the annual form.
        rowsFrom: 'b03-dn-indirect.json',
        label: 'mẫu in B03a-DN gián tiếp',
      },
      {
        file: 'b01b-tt99.docx',
        fx: 'b01b-dn.json',
        label: 'mẫu in B01b-DN',
      },
      {
        file: 'b02b-tt99.docx',
        fx: 'b02b-dn.json',
        label: 'mẫu in B02b-DN',
      },
      {
        file: 'b03b-tt99.docx',
        fx: 'b03b-dn.json',
        label: 'mẫu in B03b-DN',
      },
    ],
    forms: { '01-TT': 'phieu-thu-01-tt.docx', '02-TT': 'phieu-chi-02-tt.docx' },
    roots: [
      ['Loại tài khoản tài sản', 'Asset'],
      ['Loại tài khoản nợ phải trả', 'Liability'],
      [
        'Loại tài khoản vốn chủ sở hữu, tài khoản xác định kết quả kinh doanh',
        'Equity',
      ],
      ['Loại tài khoản doanh thu, loại tài khoản thu nhập khác', 'Income'],
      [
        'Loại tài khoản chi phí sản xuất, kinh doanh, loại tài khoản chi phí khác',
        'Expense',
      ],
    ],
  },
  tt133: {
    chart: 'vn_tt133_2016',
    templatesModule: 'tt133-templates.ts',
    templatesExport: 'TT133_TEMPLATES',
    // the templates of the other bases (not a going concern, micro enterprise): docs/design/accounting-fields/bctc-bo-sung.md 2
    extraTemplatesModule: 'tt133-sets-templates.ts',
    extraTemplatesExport: 'TT133_SET_TEMPLATES',
    categoriesModule: 'tt133-categories.ts',
    categoriesExport: 'TT133_CATEGORIES',
    categoryPrefix: /^TT133-/u,
    categoryLabel: 'nhóm chỉ tiêu TT133-…',
    categoryFile: 'tt133-categories.ts',
    flowFile: 'flow-profiles.ts',
    flowConst: 'const TT133_FLOW_RULES',
    indirectRules: { 15: '04', 16: '05', 17: '06', 18: '07' },
    statements: [
      { key: 'B01a', file: 'b01a-dnn.json', label: 'B01a-DNN' },
      { key: 'B01b', file: 'b01b-dnn.json', label: 'B01b-DNN' },
      { key: 'B01KLT', file: 'b01-dnnklt.json', label: 'B01-DNNKLT' },
      { key: 'B01SN', file: 'b01-dnsn.json', label: 'B01-DNSN' },
      { key: 'B02', file: 'b02-dnn.json', label: 'B02-DNN' },
      { key: 'B02SN', file: 'b02-dnsn.json', label: 'B02-DNSN' },
      {
        key: 'B03I',
        file: 'b03-dnn-indirect.json',
        label: 'B03-DNN gián tiếp',
      },
      { key: 'B03D', file: 'b03-dnn-direct.json', label: 'B03-DNN trực tiếp' },
    ],
    print: [
      { file: 'b01a-dnn.docx', fx: 'b01a-dnn.json', label: 'mẫu in B01a-DNN' },
      { file: 'b01b-dnn.docx', fx: 'b01b-dnn.json', label: 'mẫu in B01b-DNN' },
      {
        file: 'b01-dnnklt.docx',
        fx: 'b01-dnnklt.json',
        label: 'mẫu in B01-DNNKLT',
      },
      { file: 'b01-dnsn.docx', fx: 'b01-dnsn.json', label: 'mẫu in B01-DNSN' },
      { file: 'b02-dnn.docx', fx: 'b02-dnn.json', label: 'mẫu in B02-DNN' },
      { file: 'b02-dnsn.docx', fx: 'b02-dnsn.json', label: 'mẫu in B02-DNSN' },
      {
        file: 'b03-dnn-truc-tiep.docx',
        fx: 'b03-dnn-direct.json',
        label: 'mẫu in B03-DNN trực tiếp',
      },
      {
        file: 'b03-dnn-gian-tiep.docx',
        fx: 'b03-dnn-indirect.json',
        label: 'mẫu in B03-DNN gián tiếp',
      },
      { file: 'f01-dnn.docx', fx: 'f01-dnn.json', label: 'mẫu in F01-DNN' },
    ],
    forms: {
      '01-TT': 'phieu-thu-01-tt-133.docx',
      '02-TT': 'phieu-chi-02-tt-133.docx',
    },
    roots: [
      ['Tài sản', 'Asset'],
      ['Nợ phải trả', 'Liability'],
      ['Vốn chủ sở hữu', 'Equity'],
      ['Doanh thu và thu nhập khác', 'Income'],
      ['Chi phí', 'Expense'],
    ],
  },
};
const PROFILE = PROFILES[PROFILE_KEY];
// The folder of the circular's fixtures: by default that of the profile; `CIRCULAR_FIXTURES` points at another one.
const FIX = process.env.CIRCULAR_FIXTURES
  ? path.resolve(process.env.CIRCULAR_FIXTURES)
  : path.join(ROOT, `tests/fixtures/circulars/${PROFILE_KEY}`);
const args = new Set(process.argv.slice(2));
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const fixture = (name) => readJson(path.join(FIX, name));

/**
 * The hidden rows of the statements (helpers that compute and checks that guard), each with its reason. A hidden row that is not
 * here is a finding.
 */
const HIDDEN_ROWS = [
  [
    /^h\d+[a-z]?_[a-z]+$/u,
    'dòng trợ giúp: một nửa của chỉ tiêu có hai phần (phần "Có chi tiết" trừ phần "Nợ chi tiết")',
  ],
  [/^h_[a-z0-9_]+$/u, 'dòng trợ giúp tính, không hiện'],
  [
    /^h(40|50)$/u,
    'dòng tính: chỉ tiêu 40 và 50 mà mẫu gián tiếp của thông tư không in nhưng hướng dẫn lập có công thức (mã 70 = 50 + 60 + 61); chỉ để cộng ra mã 70',
  ],
  [
    /^check_balance$/u,
    'dòng kiểm: tổng tài sản trừ tổng nguồn vốn (test đọc qua includeHidden)',
  ],
  [/^check_pl$/u, 'dòng kiểm: tài khoản doanh thu, chi phí chưa gán nhóm'],
  [/^check_cash$/u, 'dòng kiểm: dòng tiền chưa phân loại'],
  [
    /^cash_unclassified$/u,
    'dòng kiểm: tiền chưa phân loại (luôn 0 vì phần còn lại vào mã 06 và 07)',
  ],
];
const hiddenReason = (code) =>
  HIDDEN_ROWS.find(([rx]) => rx.test(code))?.[1] ?? null;

/**
 * Indicators whose accounts the circular does not split by maturity or purpose in the chart: the guidance asks for "số dư chi tiết"
 * of an account (e.g. what is due in more than 12 months). The company opens those detail accounts (Điều 11 khoản 2) and gives them
 * the group; until it does the row stays 0. Keyed by statement label and code.
 */
const NEED_DETAIL_ACCOUNTS = `cần tài khoản chi tiết do công ty tự mở theo ${PROFILE_KEY === 'tt133' ? 'Điều 10' : 'Điều 11 khoản 2'} (tách theo kỳ hạn hoặc mục đích) và gán nhóm; sơ đồ mẫu không tách`;

/** @type {{ section: string, kind: string, key: string, circular?: string, erp2?: string, note?: string }[]} */
const findings = [];
const add = (section, kind, key, circular, erp2, note) =>
  findings.push({
    section,
    kind,
    key,
    ...(circular !== undefined ? { circular } : {}),
    ...(erp2 !== undefined ? { erp2 } : {}),
    ...(note ? { note } : {}),
  });

const nfc = (s) => (s ?? '').normalize('NFC');
const squash = (s) => nfc(s).replace(/\s+/gu, ' ').trim();
/** Differences that are not about words: dashes, spacing, braces. */
const loose = (s) =>
  squash(s)
    .replace(/[–—]/gu, '-')
    .replace(/\s*([+\-=(){}])\s*/gu, '$1')
    .replace(/[.]+$/u, '');
const bare = (s) =>
  nfc(s)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gu, 'd')
    .replace(/Đ/gu, 'D')
    .toLowerCase();
function nameKind(circ, mine) {
  if (nfc(circ) === nfc(mine)) return null;
  if (squash(circ) === squash(mine)) return 'khoảng trắng';
  if (loose(circ) === loose(mine))
    return 'dấu gạch/khoảng trắng quanh dấu phép tính';
  if (nfc(circ).toLowerCase() === nfc(mine).toLowerCase()) return 'hoa thường';
  if (bare(circ) === bare(mine))
    return 'sai dấu hoặc kiểu dấu (hoá/hóa, luỹ/lũy…)';
  return 'khác chữ';
}

// ------------------------------------------------------------------ 1. chart of accounts
{
  const S = 'sơ đồ tài khoản';
  const circ = fixture('accounts.json').accounts;
  const chart = readJson(
    path.join(ROOT, `server/accounting/charts/${PROFILE.chart}.json`),
  );
  const RESERVED = new Set([
    'account_number',
    'account_type',
    'account_category',
    'balance_must_be',
    'is_group',
    'root_type',
    'tax_rate',
    'account_currency',
  ]);
  /** @type {Map<string, {number:string,name:string,parent:string|null,isGroup:boolean,root:string,order:number,type?:string,category?:string}>} */
  const mine = new Map();
  const chartBalance = new Map(); // account number -> balance_must_be as the chart file gives it
  const containers = []; // nodes with no account number
  let order = 0;
  function walk(obj, parentNumber, rootName, pathNames) {
    for (const [name, node] of Object.entries(obj)) {
      if (RESERVED.has(name) || typeof node !== 'object' || node === null)
        continue;
      const number = node.account_number ? String(node.account_number) : null;
      if (number) {
        if (node.balance_must_be)
          chartBalance.set(number, String(node.balance_must_be).toLowerCase());
        mine.set(number, {
          number,
          name,
          parent: parentNumber,
          isGroup:
            Boolean(node.is_group) ||
            Object.keys(node).some(
              (k) => !RESERVED.has(k) && typeof node[k] === 'object',
            ),
          root: rootName,
          order: order++,
          type: node.account_type,
          category: node.account_category,
          under: pathNames,
        });
        walk(node, number, rootName, pathNames);
      } else {
        containers.push({ name, under: pathNames.join(' > '), root: rootName });
        walk(node, parentNumber, rootName, [...pathNames, name]);
      }
    }
  }
  for (const [rootName, root] of Object.entries(chart.tree))
    walk(root, null, rootName, [rootName]);
  const circByNumber = new Map(circ.map((a) => [a.number, a]));
  for (const a of circ) {
    const m = mine.get(a.number);
    if (!m) {
      add(S, 'thiếu', a.number, a.name, undefined, `cấp ${a.level}`);
      continue;
    }
    const k = nameKind(a.name, m.name);
    if (k) add(S, 'sai tên (' + k + ')', a.number, a.name, m.name);
    if ((m.parent ?? null) !== (a.parent ?? null))
      add(S, 'sai cha', a.number, String(a.parent), String(m.parent));
    const hasChildren = circ.some((x) => x.parent === a.number);
    if (hasChildren !== m.isGroup)
      add(
        S,
        'sai nhóm/chi tiết',
        a.number,
        hasChildren ? 'có tài khoản con' : 'không có con',
        m.isGroup ? 'nhóm' : 'chi tiết',
      );
  }
  for (const m of mine.values())
    if (!circByNumber.has(m.number))
      add(
        S,
        'thừa',
        m.number,
        undefined,
        m.name,
        `dưới ${m.parent ?? 'gốc ' + m.root}${m.type ? '; loại ' + m.type : ''}`,
      );
  for (const c of containers)
    add(
      S,
      'thừa (nút nhóm không có số hiệu)',
      c.name,
      undefined,
      c.name,
      `dưới ${c.under}`,
    );
  // balance_must_be: the side the circular's "kết cấu và nội dung phản ánh" gives each account whose structure names one side only.
  {
    const rows = fixture('accounts.json').balanceMustBe.rows;
    const expected = new Map(rows.map((r) => [r.number, r.side]));
    for (const r of rows) {
      const got = chartBalance.get(r.number);
      if (got !== r.side)
        add(
          S,
          'sai bên số dư bắt buộc',
          r.number,
          r.side,
          String(got),
          r.source,
        );
    }
    for (const [number, side] of chartBalance)
      if (!expected.has(number))
        add(S, 'thừa bên số dư bắt buộc', number, undefined, side);
  }
  // order: siblings in the circular's order (by position in accounts.json) must be in erp2's order, per parent (level 1: per erp2 root)
  const pos = new Map(circ.map((a, i) => [a.number, i]));
  const groupsOf = new Map();
  for (const m of mine.values()) {
    if (!pos.has(m.number)) continue;
    const g = (m.parent ?? '') + '@' + (m.parent ? '' : m.root);
    if (!groupsOf.has(g)) groupsOf.set(g, []);
    groupsOf.get(g).push(m);
  }
  for (const [g, list] of groupsOf) {
    const byMine = [...list]
      .sort((x, y) => x.order - y.order)
      .map((m) => m.number);
    const byCirc = [...list]
      .sort((x, y) => pos.get(x.number) - pos.get(y.number))
      .map((m) => m.number);
    if (byMine.join() !== byCirc.join())
      add(S, 'sai thứ tự', g || 'cấp 1', byCirc.join(' '), byMine.join(' '));
  }
  add(
    S,
    'đếm',
    'tài khoản',
    String(circ.length),
    String(mine.size),
    'cấp 1/2/3/4 của thông tư: ' +
      [1, 2, 3, 4]
        .map((l) => circ.filter((a) => a.level === l).length)
        .join('/'),
  );
  // the roots: ERPNext needs five, named as the circular names the groups of accounts (decision of 2026-12-09)
  const EXPECTED_ROOTS = PROFILE.roots;
  const rootNames = Object.keys(chart.tree);
  EXPECTED_ROOTS.forEach(([name, rootType], index) => {
    if (rootNames[index] !== name || chart.tree[name]?.root_type !== rootType)
      add(S, 'sai tên gốc cây', rootType, name, rootNames[index]);
  });
  if (rootNames.length !== EXPECTED_ROOTS.length)
    add(
      S,
      'sai số gốc cây',
      'gốc',
      String(EXPECTED_ROOTS.length),
      String(rootNames.length),
    );
  // defaults file
  const defaults = readJson(
    path.join(ROOT, `server/accounting/charts/${PROFILE.chart}.defaults.json`),
  );
  for (const [field, number] of Object.entries(defaults)) {
    if (field.startsWith('_')) continue;
    if (!circByNumber.has(String(number)))
      add(
        S,
        'tài khoản mặc định không có trong thông tư',
        field,
        undefined,
        String(number),
      );
  }
  // taxes file
  const taxes = readJson(
    path.join(ROOT, `server/accounting/charts/${PROFILE.chart}.taxes.json`),
  );
  const heads = new Set();
  for (const t of [
    ...taxes.sales_tax_templates,
    ...taxes.purchase_tax_templates,
  ])
    for (const x of t.taxes) heads.add(String(x.account_head));
  for (const t of taxes.item_tax_templates)
    for (const x of t.taxes) heads.add(String(x.tax_type));
  for (const h of heads)
    if (!circByNumber.has(h))
      add(S, 'tài khoản thuế không có trong thông tư', h);
  globalThis.__chart = { mine, circ, circByNumber };
}

// ------------------------------------------------------------------ 2. statements
const TT99_TEMPLATES = [
  ...(
    await import(
      path.join(ROOT, 'server/accounting/financial', PROFILE.templatesModule)
    )
  )[PROFILE.templatesExport],
  ...(PROFILE.extraTemplatesModule
    ? (
        await import(
          path.join(
            ROOT,
            'server/accounting/financial',
            PROFILE.extraTemplatesModule,
          )
        )
      )[PROFILE.extraTemplatesExport]
    : []),
];
const TT99_CATEGORIES = (
  await import(
    path.join(ROOT, 'server/accounting/financial', PROFILE.categoriesModule)
  )
)[PROFILE.categoriesExport];

/** Linear expansion of an expression of indicator codes: `a + b - (c + d)` → {a:1,b:1,c:-1,d:-1}. */
function linear(expr) {
  const tokens =
    expr
      .replace(/ms_/gu, '')
      .replace(/Mã số\s*/gu, '')
      .match(/[0-9]+[a-z]?|[a-z_0-9]+|[+\-–()]/gu) ?? [];
  let i = 0;
  const parse = (sign) => {
    const out = {};
    let s = sign;
    while (i < tokens.length) {
      const t = tokens[i++];
      if (t === '+') s = sign;
      else if (t === '-' || t === '–') s = -sign;
      else if (t === '(') {
        const inner = parse(s);
        for (const [k, v] of Object.entries(inner)) out[k] = (out[k] ?? 0) + v;
        s = sign;
      } else if (t === ')') return out;
      else {
        out[t] = (out[t] ?? 0) + s;
        s = sign;
      }
    }
    return out;
  };
  const r = parse(1);
  return Object.fromEntries(Object.entries(r).filter(([, v]) => v !== 0));
}
const showLin = (o) =>
  Object.entries(o)
    .sort()
    .map(([k, v]) => (v < 0 ? '-' : '+') + k)
    .join(' ');

/** Formula of a total as the circular states it: in the row's name "(280 = 100 + 200)" or "{30 = …}", else the guidance "Mã số 100 = Mã số 110 + …". */
function circularFormula(row) {
  const fromName = /[({]\s*(\d+[a-z]?)\s*=\s*([^)}]+)[)}]/u.exec(row.name);
  if (fromName && fromName[1] === row.code)
    return { source: 'tên dòng', text: fromName[2] };
  if (row.howTo) {
    const m = new RegExp(
      `Mã số\\s*${row.code}\\s*=\\s*((?:Mã số\\s*)?\\d+[a-z]?(?:\\s*[+\\-–]\\s*(?:\\(?\\s*)?(?:Mã số\\s*)?\\d+[a-z]?\\)?)*(?:\\s*[+\\-–]\\s*\\([^)]*\\))*)`,
      'u',
    ).exec(row.howTo);
    if (m) return { source: 'hướng dẫn lập', text: m[1] };
  }
  return null;
}

const STATEMENTS = PROFILE.statements;
const accountsByCategory = new Map();
for (const m of globalThis.__chart.mine.values())
  if (m.category) {
    if (!accountsByCategory.has(m.category))
      accountsByCategory.set(m.category, []);
    accountsByCategory.get(m.category).push(m.number);
  }

function categoriesOf(row) {
  const out = [];
  const grab = (v) => {
    if (Array.isArray(v)) v.forEach(grab);
    else if (typeof v === 'string' && PROFILE.categoryPrefix.test(v))
      out.push(v);
  };
  try {
    const parsed = JSON.parse(row.calculationFormula ?? 'null');
    if (row.dataSource === 'accountData') grab(parsed);
    else if (row.dataSource === 'customSource')
      grab(parsed?.params?.categories);
  } catch {
    /* not JSON */
  }
  return out;
}
const numbersIn = (text) => {
  const out = new Set();
  for (const m of text.matchAll(
    /(?:Tài khoản|TK|tài khoản)\s*((?:\d{3,6}(?:\s*(?:,|;|và|hoặc|đến|-)\s*)?)+)/gu,
  ))
    for (const n of m[1].match(/\d{3,6}/gu) ?? []) out.add(n);
  return out;
};

for (const st of STATEMENTS) {
  const S = st.label;
  const fx = fixture(st.file);
  const tpl = TT99_TEMPLATES.find((t) => t.key === st.key);
  if (!tpl) {
    add(S, 'thiếu', 'khuôn', fx.title, undefined, 'erp2 không có khuôn này');
    continue;
  }
  const rowsMine = tpl.rows;
  const byCode = new Map();
  for (const r of rowsMine)
    if (r.referenceCode.startsWith('ms_'))
      byCode.set(r.referenceCode.slice(3), r);
  const coded = fx.rows.filter((r) => r.code);
  const headings = fx.rows.filter((r) => !r.code);
  add(
    S,
    'đếm',
    'chỉ tiêu có mã số',
    String(coded.length),
    String(byCode.size),
    `dòng tiêu đề không mã số của thông tư: ${headings.length}`,
  );
  for (const r of coded) {
    const m = byCode.get(r.code);
    if (!m) {
      add(S, 'thiếu', r.code, r.name);
      continue;
    }
    // TT133 fixtures keep the printed "(50 = 20 + 30 + 40)" of a total row apart from its name in `formula`; the circular prints it in the
    // name, so the name erp2 shows is name + " (" + formula + ")" (TT99 fixtures already carry it inside `name`). Only the cash-flow forms (B03) are checked so far: the totals of TT133 B01 and B02 lack the same
    // part and are a recorded finding awaiting the owner (storage/ui-workflow/vong-3/du-lieu-mac-dinh/b03-doi-chieu.md).
    const printed =
      /b03/iu.test(st.file) && r.formula && !r.name.includes(r.formula)
        ? `${r.name} (${r.formula})`
        : r.name;
    const k = nameKind(printed, m.displayName);
    if (k) add(S, 'sai tên (' + k + ')', r.code, printed, m.displayName);
    if (/\(\*\)/u.test(r.name) !== /\(\*\)/u.test(m.displayName))
      add(S, 'sai dấu (*)', r.code, r.name, m.displayName);
  }
  for (const [code, m] of byCode)
    if (!coded.some((r) => r.code === code))
      add(
        S,
        'thừa (mã số không có trong thông tư)',
        code,
        undefined,
        m.displayName,
      );
  // rows that are not indicators: a hidden row is a helper or a check (it never reaches a screen, a print or an Excel file) and must be
  // in HIDDEN_ROWS with its reason; a heading is a `blankLine` row with a name and must be one of the form's own headings; anything else
  // is a row the form does not have.
  for (const m of rowsMine) {
    if (m.referenceCode.startsWith('ms_')) continue;
    const heading =
      m.dataSource === 'blankLine' && (m.displayName ?? '') !== '';
    if (heading) {
      if (!headings.some((h) => nameKind(h.name, m.displayName) === null))
        add(
          S,
          'thừa (tiêu đề không có trong mẫu)',
          m.referenceCode,
          undefined,
          m.displayName,
        );
      continue;
    }
    if (m.hiddenCalculation) {
      const reason = hiddenReason(m.referenceCode);
      add(
        S,
        reason ? 'miễn trừ: dòng ẩn' : 'thừa (dòng ẩn chưa có lý do)',
        m.referenceCode,
        undefined,
        m.displayName || '(không tên)',
        reason ?? `${m.dataSource}`,
      );
      continue;
    }
    add(
      S,
      'thừa (dòng ngoài mẫu, hiện ra)',
      m.referenceCode,
      undefined,
      m.displayName || '(không tên)',
      `${m.dataSource}`,
    );
  }
  // what a person sees, in order: the headings and the indicators that are not hidden must be exactly the form's lines
  {
    const visible = rowsMine
      .filter(
        (m) =>
          !m.hiddenCalculation &&
          (m.referenceCode.startsWith('ms_') ||
            (m.dataSource === 'blankLine' && (m.displayName ?? '') !== '')),
      )
      .map((m) => nfc(m.displayName));
    const formLines = fx.rows.map((r) =>
      nfc(
        /b03/iu.test(st.file) && r.formula && !r.name.includes(r.formula)
          ? `${r.name} (${r.formula})`
          : r.name,
      ),
    );
    if (visible.join('\n') !== formLines.join('\n')) {
      const at = formLines.findIndex((l, i) => l !== visible[i]);
      add(
        S,
        'sai các dòng nhìn thấy (thứ tự hoặc chữ)',
        String(at + 1),
        formLines[at],
        visible[at],
        `thông tư ${formLines.length} dòng, erp2 ${visible.length} dòng`,
      );
    }
  }
  // headings of the circular (no code) must exist as rows
  for (const h of headings) {
    const m = rowsMine.find(
      (x) => nameKind(h.name, x.displayName ?? '') === null,
    );
    if (!m) add(S, 'thiếu (dòng tiêu đề không mã số)', '-', h.name);
  }
  // order of indicators
  const common = coded.filter((r) => byCode.has(r.code)).map((r) => r.code);
  const minePos = new Map(
    rowsMine.map((r, i) => [r.referenceCode.slice(3), i]),
  );
  const inMineOrder = [...common].sort(
    (a, b) => minePos.get(a) - minePos.get(b),
  );
  if (common.join() !== inMineOrder.join()) {
    const firstDiff = common.findIndex((c, i) => c !== inMineOrder[i]);
    add(
      S,
      'sai thứ tự',
      common[firstDiff],
      common.join(' '),
      inMineOrder.join(' '),
    );
  }
  // formulas of the totals
  for (const r of coded) {
    const m = byCode.get(r.code);
    if (!m) continue;
    const cf = circularFormula(r);
    if (!cf) continue;
    if (m.dataSource !== 'calculatedAmount') {
      add(
        S,
        'sai công thức (thông tư cho công thức, erp2 không tính)',
        r.code,
        `${r.code} = ${cf.text}`,
        `${m.dataSource}`,
        cf.source,
      );
      continue;
    }
    const a = linear(cf.text);
    // h40 and h50 are the hidden rows of the indirect form for the codes 40 and 50 it does not print (see HIDDEN_ROWS)
    const b = linear(
      (m.calculationFormula ?? '').replace(/\bh(40|50)\b/gu, '$1'),
    );
    if (showLin(a) !== showLin(b))
      add(
        S,
        'sai công thức',
        r.code,
        `${r.code} = ${cf.text.trim()}  [${cf.source}]`,
        `${m.calculationFormula}`,
        `thông tư: ${showLin(a)} | erp2: ${showLin(b)}`,
      );
  }
  // account coverage: accounts the guidance names against accounts of the categories erp2 sums (a signal for a human, not a verdict)
  for (const r of coded) {
    const m = byCode.get(r.code);
    if (!m || !r.howTo) continue;
    const cats = categoriesOf(m);
    if (!cats.length) continue;
    const empty = cats.filter((c) => !(accountsByCategory.get(c) ?? []).length);
    if (empty.length)
      add(
        S,
        'miễn trừ: nhóm trống, cần tài khoản chi tiết của công ty',
        r.code,
        r.howTo
          ? numbersIn(r.howTo).size
            ? [...numbersIn(r.howTo)].join(', ')
            : '(hướng dẫn không nêu số hiệu)'
          : undefined,
        empty.join(' + '),
        NEED_DETAIL_ACCOUNTS,
      );
    const mineAcc = [
      ...new Set(cats.flatMap((c) => accountsByCategory.get(c) ?? [])),
    ];
    const circNums = [...numbersIn(r.howTo)];
    if (!circNums.length) continue;
    const uncovered = circNums.filter(
      (n) =>
        !mineAcc.some((a) => a === n || a.startsWith(n) || n.startsWith(a)),
    );
    const stray = mineAcc.filter(
      (a) =>
        !circNums.some((n) => a === n || a.startsWith(n) || n.startsWith(a)),
    );
    if (uncovered.length)
      add(
        S,
        'lấy số: tài khoản hướng dẫn nêu mà erp2 không cộng',
        r.code,
        uncovered.join(', '),
        cats.join(' + '),
        'tín hiệu cho người rà',
      );
    if (stray.length)
      add(
        S,
        'lấy số: tài khoản erp2 cộng mà hướng dẫn không nêu',
        r.code,
        circNums.join(', '),
        stray.join(', '),
        'tín hiệu cho người rà',
      );
  }
  // direct cash-flow rules (tt99.cashDirect): the table FLOW_RULES in tt99-sources.ts, read as text and evaluated here
  if (st.key === 'B03D' || st.key === 'B03I') {
    const text = fs.readFileSync(
      path.join(ROOT, 'server/accounting/financial', PROFILE.flowFile),
      'utf8',
    );
    const start = text.indexOf(PROFILE.flowConst);
    const body = text.slice(
      text.indexOf('[', text.indexOf('=', start)),
      text.indexOf('\n];', start) + 2,
    );
    const rules = new Function('r', `return ${body};`)(
      (indicator, direction, categories = [], accounts = []) => ({
        indicator,
        direction,
        categories,
        accounts,
      }),
    );
    // B03 indirect: rows 14 to 17 use the rules 04 to 07, rows 21 and up use their own; rows 01 to 13 are not cash rules
    const ruleCode = (code) =>
      st.key === 'B03I'
        ? (PROFILE.indirectRules[Number(code)] ??
          (Number(code) >= 21 ? code : null))
        : code;
    for (const r of coded) {
      const rc = ruleCode(r.code);
      const rule = rc ? rules.find((x) => x.indicator === rc) : null;
      if (!rule || !r.howTo) continue;
      const catAcc = rule.categories.flatMap((c) =>
        (accountsByCategory.get(c.split(' ')[0]) ?? []).concat(
          [...accountsByCategory]
            .filter(([k]) => k.startsWith(c + ' '))
            .flatMap(([, v]) => v),
        ),
      );
      const mineAcc = [...new Set([...rule.accounts, ...catAcc])];
      // the cash side (111, 112, 113) is implicit in the rule; the rule names the counter accounts
      const circNums = [...numbersIn(r.howTo)].filter(
        (n) => !['111', '112', '113'].includes(n),
      );
      const uncovered = circNums.filter(
        (n) =>
          !mineAcc.some((a) => a === n || a.startsWith(n) || n.startsWith(a)),
      );
      const stray = mineAcc.filter(
        (a) =>
          !circNums.some((n) => a === n || a.startsWith(n) || n.startsWith(a)),
      );
      if (uncovered.length)
        add(
          S,
          'lấy số (tiền): tài khoản hướng dẫn nêu mà quy tắc erp2 không có',
          r.code,
          uncovered.join(', '),
          `đối ứng: ${mineAcc.join(', ') || '(không có)'}`,
          'tín hiệu cho người rà',
        );
      if (stray.length)
        add(
          S,
          'lấy số (tiền): tài khoản quy tắc erp2 có mà hướng dẫn không nêu',
          r.code,
          circNums.join(', '),
          stray.join(', '),
          'tín hiệu cho người rà',
        );
    }
  }
  // columns of the print data
  void fx.columns;
}

// ------------------------------------------------------------------ 3. print templates and forms
function docxLines(file) {
  const xml = execFileSync('unzip', ['-p', file, 'word/document.xml'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const text = xml
    .replace(/<w:tab\/>/gu, ' ')
    .replace(/<\/w:p>/gu, '\n')
    .replace(/<\/w:tc>/gu, '\n\u0001\n')
    .replace(/<[^>]+>/gu, '');
  return text
    .replace(/&amp;/gu, '&')
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&quot;/gu, '"')
    .replace(/&apos;/gu, "'")
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && l !== '\u0001');
}
const PRINT = PROFILE.print;
for (const p of PRINT) {
  const S = p.label;
  const fx = fixture(p.fx);
  if (p.formLine) fx.formLine = p.formLine;
  if (p.rowsFrom) fx.rows = fixture(p.rowsFrom).rows;
  // Circular 133 fixtures keep the page furniture under `layout` (and F01-DNN's signature at the top); give them the shape the checks read.
  if (fx.layout) {
    fx.dateLine ??= fx.layout.periodLine;
    // the subtitle as printed, in its brackets
    if (fx.layout.subtitleLine) fx.subtitle = fx.layout.subtitleLine;
    const sg = fx.layout.signature ?? fx.signature;
    if (sg && !fx.signatureBlock)
      fx.signatureBlock = {
        approvalLine: sg.dateLine ?? null,
        titles: sg.signers.map((t) => t.title),
        hints: sg.signers.map((t) => t.hint),
      };
  }
  const printFile = path.join(ROOT, 'server/print/templates', p.file);
  if (!fs.existsSync(printFile)) {
    add(S, 'thiếu', 'mẫu in', p.file, undefined, 'chưa có tệp mẫu in');
    continue;
  }
  const lines = docxLines(printFile);
  const has = (text) => lines.some((l) => squash(l) === squash(text));
  const hasLoose = (text) => lines.some((l) => loose(l) === loose(text));
  if (!has(fx.formLine))
    add(
      S,
      hasLoose(fx.formLine) ? 'sai dấu gạch' : 'thiếu',
      'dòng "Mẫu số"',
      fx.formLine,
      lines.find((l) => /Mẫu số/u.test(l)) ?? '(không có)',
    );
  if (!has(fx.issuedLine))
    add(
      S,
      'sai dòng ban hành',
      'dòng ban hành theo thông tư',
      fx.issuedLine,
      lines.find((l) => /Thông tư/u.test(l)) ?? '(không có)',
    );
  if (!has(fx.title)) add(S, 'thiếu', 'tiêu đề', fx.title);
  // A subtitle of two lines is printed as two paragraphs.
  if (fx.subtitle && !fx.subtitle.split('\n').every(hasLoose))
    add(
      S,
      'thiếu/sai',
      'dòng phụ đề',
      fx.subtitle,
      lines.find((l) => /Áp dụng|phương pháp/u.test(l)) ?? '(không có)',
    );
  for (const label of ['Đơn vị báo cáo', 'Địa chỉ', 'Đơn vị tính'])
    if (!lines.some((l) => l.startsWith(label)))
      add(S, 'thiếu', `dòng "${label}"`, label);
  for (const note of fx.notes ?? [])
    if (!lines.some((l) => loose(l) === loose(note)))
      add(S, 'thiếu', 'ghi chú dưới mẫu', note);
  if (fx.signatureBlock) {
    const sb = fx.signatureBlock;
    if (
      sb.approvalLine &&
      !lines.some((l) => loose(l) === loose(sb.approvalLine))
    )
      add(S, 'thiếu', 'dòng phê duyệt', sb.approvalLine);
    const at = sb.titles.map((t) => lines.findIndex((l) => l === t));
    if (
      at.some((i) => i < 0) ||
      at.join() !== [...at].sort((a, b) => a - b).join()
    )
      add(
        S,
        'sai chữ ký',
        'người ký',
        sb.titles.join(' | '),
        lines.filter((l) => /^[A-ZÀ-Ỹ ]{6,}$/u.test(l)).join(' | '),
      );
    for (const hint of new Set(sb.hints))
      if (!lines.some((l) => l === hint))
        add(S, 'thiếu', 'dòng dưới chữ ký', hint);
  }
  // A heading over some of the columns; the quarter's number is filled in where the form has dots.
  for (const group of fx.columnGroups ?? [])
    if (
      group.label &&
      !hasLoose(group.label.replace(/^Quý\.+$/u, 'Quý {d.period.quarterText}'))
    )
      add(S, 'thiếu/sai', 'tiêu đề nhóm cột', group.label);
  const dateRoot = fx.dateLine.replace(/\s*\.+.*$/u, '').trim();
  if (
    !lines.some(
      (l) =>
        l.startsWith(dateRoot) ||
        /\{d\.period\.(text|endText|startText)\}/u.test(l),
    )
  )
    add(S, 'thiếu', 'dòng kỳ báo cáo', fx.dateLine);
  // the period columns are filled in by tags ({d.period.curLabel}); only the fixed headings are compared
  const heads = fx.layout?.columnHeads;
  if (heads) {
    // F01-DNN: the three pairs of columns have a heading over two sub-headings; compare each, and the letters of the columns
    for (const h of heads) {
      if (!hasLoose(h.label)) add(S, 'thiếu/sai', 'tiêu đề cột', h.label);
      for (const c of h.columns)
        if (!hasLoose(c))
          add(S, 'thiếu/sai', 'tiêu đề cột con', `${h.label}: ${c}`);
    }
    for (const n of fx.layout.columnNumbers)
      if (!lines.includes(n)) add(S, 'thiếu', 'số thứ tự cột', n);
    if (!lines.some((l) => loose(l) === loose(fx.layout.totalRow.label)))
      add(S, 'thiếu', 'dòng tổng cộng', fx.layout.totalRow.label);
  }
  for (const col of heads ? [] : fx.columns)
    if (
      !/Số cuối năm|Số đầu năm|Năm nay|Năm trước/u.test(col) &&
      !hasLoose(col.replace(/\s*\(\d\)$/u, ''))
    )
      add(S, 'thiếu/sai', 'tiêu đề cột', col);
  if (
    !heads &&
    !lines.some((l) =>
      /\{d\.period\.curLabel\}|Số cuối năm|Số cuối quý|Năm nay/u.test(l),
    )
  )
    add(S, 'thiếu', 'cột kỳ này', fx.columns[3]);
  // extra header lines
  for (const l of lines.slice(0, 12))
    if (
      /Mã số thuế|Đơn vị báo cáo|Địa chỉ/u.test(l) &&
      !/Đơn vị báo cáo|Địa chỉ/u.test(fx.formLine + ' Đơn vị báo cáo Địa chỉ')
    )
      add(S, 'thừa', 'dòng đầu mẫu', undefined, l);
  for (const l of lines.slice(0, 12))
    if (/Mã số thuế/u.test(l))
      add(
        S,
        'thừa',
        'dòng đầu mẫu không có trong mẫu của thông tư',
        undefined,
        l,
      );
  for (const row of fx.rows) {
    // same rule as the statement check: a B03 total prints its formula in the name (TT133 fixtures keep it in `formula`)
    const r =
      /b03/iu.test(p.file) && row.formula && !row.name.includes(row.formula)
        ? { ...row, name: `${row.name} (${row.formula})` }
        : row;
    if (!has(r.name) && !hasLoose(r.name)) {
      add(S, 'thiếu/sai tên', r.code ?? '-', r.name, undefined);
      continue;
    }
    if (!has(r.name))
      add(
        S,
        'sai dấu gạch/khoảng trắng',
        r.code ?? '-',
        r.name,
        lines.find((l) => loose(l) === loose(r.name)),
      );
    if (
      r.code &&
      !lines.some(
        (l, i) => loose(l) === loose(r.name) && lines[i + 1] === r.code,
      )
    )
      add(
        S,
        'sai mã số',
        r.code,
        `${r.name} → ${r.code}`,
        lines
          .filter((l) => loose(l) === loose(r.name))
          .map((l) => lines[lines.indexOf(l) + 1])
          .join(' / '),
      );
  }
}
{
  const forms = fixture('forms.json').forms;
  const FILES = PROFILE.forms;
  for (const f of forms) {
    const S = `mẫu in ${f.form}`;
    const formFile = path.join(ROOT, 'server/print/templates', FILES[f.form]);
    if (!fs.existsSync(formFile)) {
      add(S, 'thiếu', 'mẫu in', FILES[f.form], undefined, 'chưa có tệp mẫu in');
      continue;
    }
    const lines = docxLines(formFile);
    const has = (t) => lines.some((l) => loose(l) === loose(t));
    if (!has(f.formLine))
      add(
        S,
        'sai',
        'dòng "Mẫu số"',
        f.formLine,
        lines.find((l) => /Mẫu số/u.test(l)),
      );
    if (!has(f.issuedLine))
      add(
        S,
        'sai dòng ban hành',
        'dòng ban hành',
        f.issuedLine,
        lines.find((l) => /Thông tư/u.test(l)),
      );
    if (!has(f.title)) add(S, 'thiếu', 'tiêu đề', f.title);
    const label = (s) =>
      s
        .replace(/[:.…\s]+$/u, '')
        .replace(/\s*\(Ký.*$/u, '')
        .trim();
    for (const field of [
      ...f.fields,
      ...(f.receiptLines ?? []),
      ...(f.signedDateLine ? [f.signedDateLine] : []),
      ...(f.footerLine ? [f.footerLine] : []),
    ]) {
      const lb = label(field.split(/:\s*\.{2,}|\s*\.{4,}/u)[0]);
      if (!lb) continue;
      if (!lines.some((l) => loose(l).includes(loose(lb))))
        add(S, 'thiếu', 'nhãn', field.slice(0, 80), undefined);
    }
    const sig = f.signatures
      ? f.signatures.map((x) => x.title)
      : [
          'Giám đốc',
          'Kế toán trưởng',
          ...(f.form === '01-TT'
            ? ['Người nộp tiền', 'Người lập phiếu', 'Thủ quỹ']
            : ['Thủ quỹ', 'Người lập phiếu', 'Người nhận tiền']),
        ];
    const idx = sig.map((s) => lines.findIndex((l) => l.startsWith(s)));
    if (
      idx.some((i) => i < 0) ||
      idx.join() !== [...idx].sort((a, b) => a - b).join()
    )
      add(
        S,
        'sai thứ tự ký',
        'chữ ký',
        sig.join(' | '),
        lines.filter((l) => sig.some((s) => l.startsWith(s))).join(' | '),
      );
    for (const l of lines)
      if (/Mã số thuế/u.test(l)) add(S, 'thừa', 'dòng ngoài mẫu', undefined, l);
    if (!lines.some((l) => /đóng dấu/u.test(l)))
      add(
        S,
        'sai',
        'chữ ký Giám đốc',
        'Giám đốc (Ký, họ tên, đóng dấu)',
        'không có "đóng dấu"',
      );
  }
}

// ------------------------------------------------------------------ 4. wording elsewhere
{
  const S = 'chuỗi nhắc thông tư';
  const files = [
    'server/locales/vi-VN.ts',
    'server/locales/en-US.ts',
    'server/locales/zh-CN.ts',
    'server/ai-reports/catalog-words.ts',
    'server/print/seeds.ts',
    'server/print/report-data.ts',
    'scripts/print/build-templates.ts',
  ];
  const rx = /Thông tư|Circular|TT99|TT133|B01|B02|B03|01 ?- ?TT|02 ?- ?TT/u;
  for (const f of files) {
    const p = path.join(ROOT, f);
    if (!fs.existsSync(p)) continue;
    fs.readFileSync(p, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        if (rx.test(line) && /Thông tư|TT99|TT133/u.test(line))
          add(
            S,
            'để rà bằng mắt',
            `${f}:${i + 1}`,
            undefined,
            line.trim().slice(0, 200),
          );
      });
  }
}
// categories are erp2's own internal groups: report the count only
add(
  PROFILE.categoryLabel,
  'đếm',
  `nhóm trong ${PROFILE.categoryFile}`,
  undefined,
  String(TT99_CATEGORIES.length),
  'nhóm nội bộ, không phải nội dung thông tư; chỉ đối chiếu qua cách chúng cộng ra mã số (mục "lấy số")',
);

// ------------------------------------------------------------------ the notes (B09) of both circulars
// The Thuyết minh forms are generated from the fixtures (`scripts/circulars/tt133_gen_notes.py`, `tt99_gen_notes.py`) and their figures come
// from a registry of sources (`server/accounting/notes/b09-*-sources.ts`); `note-sources-report.ts` compares both with the fixtures (it runs
// under `tsx`) for the circular named by `CIRCULAR_PROFILE`.
if (!process.env.CIRCULAR_FIXTURES) {
  const raw = execFileSync(
    'npx',
    [
      '--no-install',
      'tsx',
      path.join(ROOT, 'scripts/circulars/note-sources-report.ts'),
    ],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
  );
  for (const f of JSON.parse(raw.slice(raw.indexOf('[')))) {
    add(
      `thuyết minh ${f.form}`,
      `thuyết minh: ${f.kind}`,
      f.key,
      f.circular,
      f.erp2,
      f.kind === 'dòng bảng chưa có nguồn số'
        ? 'cần một mục trong registry nguồn của mẫu (số tự lấy hoặc nhập tay kèm lý do)'
        : undefined,
    );
  }
}

// ------------------------------------------------------------------ verdicts of the signals
const UNSETTLED = new Set([
  'lấy số: chưa có phán quyết',
  'lấy số: phán quyết không phải khớp',
  'lấy số: phán quyết không còn tín hiệu',
]);
const signalId = (f) =>
  [f.section, f.key, f.kind, f.circular ?? '', f.erp2 ?? ''].join('|');
const verdictFile = path.join(
  ROOT,
  'tests/fixtures/circulars',
  PROFILE_KEY,
  'howto-verdicts.json',
);
const verdicts = fs.existsSync(verdictFile)
  ? JSON.parse(fs.readFileSync(verdictFile, 'utf8'))
  : {};
if (args.has('--verdict-ids')) {
  const ids = {};
  for (const f of findings)
    if (f.kind.startsWith('lấy số') && !UNSETTLED.has(f.kind))
      ids[signalId(f)] = verdicts[signalId(f)] ?? { verdict: '', reason: '' };
  process.stdout.write(JSON.stringify(ids, null, 1) + '\n');
  process.exit(0);
}
const seen = new Set();
for (const f of [...findings]) {
  if (!f.kind.startsWith('lấy số') || UNSETTLED.has(f.kind)) continue;
  const id = signalId(f);
  seen.add(id);
  const v = verdicts[id];
  if (!v || !v.verdict || !v.reason) {
    f.note = 'chưa có phán quyết trong howto-verdicts.json';
    findings.push({ ...f, kind: 'lấy số: chưa có phán quyết' });
  } else if (v.verdict !== 'khớp') {
    f.note = `phán quyết: ${v.verdict}. ${v.reason}`;
    findings.push({ ...f, kind: 'lấy số: phán quyết không phải khớp' });
  } else f.note = `phán quyết: ${v.verdict}. ${v.reason}`;
}
for (const id of Object.keys(verdicts))
  if (!seen.has(id))
    add(
      'phán quyết',
      'lấy số: phán quyết không còn tín hiệu',
      id,
      undefined,
      undefined,
      'xoá khỏi howto-verdicts.json hoặc sửa id',
    );

// ------------------------------------------------------------------ output
if (args.has('--json')) {
  process.stdout.write(JSON.stringify(findings, null, 1) + '\n');
} else {
  const bySection = new Map();
  for (const f of findings) {
    if (!bySection.has(f.section)) bySection.set(f.section, []);
    bySection.get(f.section).push(f);
  }
  for (const [section, list] of bySection) {
    console.log(`\n## ${section}  (${list.length})`);
    const kinds = new Map();
    for (const f of list) kinds.set(f.kind, (kinds.get(f.kind) ?? 0) + 1);
    console.log('   ' + [...kinds].map(([k, n]) => `${k}: ${n}`).join(' | '));
    for (const f of list)
      console.log(
        `- [${f.kind}] ${f.key}${f.circular !== undefined ? `\n    thông tư: ${f.circular}` : ''}${f.erp2 !== undefined ? `\n    erp2:     ${f.erp2}` : ''}${f.note ? `\n    ghi chú:  ${f.note}` : ''}`,
      );
  }
}
// What `--strict` does not count: the counts, the lines for a human eye, the signals that have a verdict, and the exemptions above, each
// with its reason in the finding.
const real = findings.filter(
  (f) =>
    f.kind !== 'đếm' &&
    f.kind !== 'để rà bằng mắt' &&
    !f.kind.startsWith('miễn trừ') &&
    (!f.kind.startsWith('lấy số') || UNSETTLED.has(f.kind)),
);
if (args.has('--strict') && real.length) process.exit(1);
