// Loại công ty, đợt 3: ảnh màn Thiết lập kho (ô kỳ) và Cuối kỳ kho khi kỳ là quý hoặc năm.
// Dữ liệu dev không bị đổi: câu trả lời của server được thay trong trình duyệt (route.fetch rồi sửa) cho đúng trạng thái cần chụp.
// Chạy: set -a; . /root/.config/erp2-e2e.env; set +a; node scripts/ui-audit/lct3-shots.mjs <outDir> [widths]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { createApi } from './api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const out = process.argv[2];
const widths = (process.argv[3] ?? '1440,390').split(',').map(Number);
const heights = { 1440: 1300, 1024: 1300, 768: 1600, 390: 2600 };
mkdirSync(out, { recursive: true });
const api = createApi(BASE);
await api.signIn();
const browser = await chromium.launch();

const period = (kind, label, start, end, status, extra = {}) => ({
  period: label,
  periodKind: kind,
  startDate: start,
  endDate: end,
  status,
  itemsTotal: 21,
  itemsDone: 0,
  rowsTotal: 642,
  provisionalValue: 0,
  finalValue: 0,
  valueChange: null,
  closedById: null,
  closedAt: null,
  errorLog: null,
  ...extra,
});
const closed = (kind, label, start, end, items, rows, change, closedAt) =>
  period(kind, label, start, end, 'Closed', {
    itemsTotal: items,
    itemsDone: items,
    rowsTotal: rows,
    provisionalValue: 40_000_000,
    finalValue: 40_000_000 + change,
    valueChange: change,
    closedAt,
    closedByName: 'Trần Thu Hà',
  });
const MONTHS = [
  { period: '2026-07', rows: 214 },
  { period: '2026-08', rows: 208 },
  { period: '2026-09', rows: 220 },
];
const q = (overrides = {}) => [
  period('quarter', '2026-Q4', '2026-10-01', '2026-12-31', 'Open', {
    rowsTotal: 431,
    subRows: [
      { period: '2026-10', rows: 160 },
      { period: '2026-11', rows: 150 },
      { period: '2026-12', rows: 121 },
    ],
  }),
  period('quarter', '2026-Q3', '2026-07-01', '2026-09-30', 'Open', overrides),
  closed('quarter', '2026-Q2', '2026-04-01', '2026-06-30', 20, 598, -1_412_000, '2026-07-06T03:00:00.000Z'),
  closed('quarter', '2026-Q1', '2026-01-01', '2026-03-31', 19, 540, 845_000, '2026-04-08T03:00:00.000Z'),
];
const YEARS = [
  period('year', '2026', '2026-01-01', '2026-12-31', 'Open', {
    itemsTotal: 21,
    rowsTotal: 2211,
    subRows: [
      { period: '2026-Q1', rows: 540 },
      { period: '2026-Q2', rows: 598 },
      { period: '2026-Q3', rows: 642 },
      { period: '2026-Q4', rows: 431 },
    ],
  }),
  closed('year', '2025', '2025-01-01', '2025-12-31', 17, 1980, 3_204_000, '2026-01-12T03:00:00.000Z'),
];
const PREVIEW = (label, start, end, extra = {}) => ({
  period: label,
  periodKind: 'quarter',
  subKind: 'month',
  subPeriods: [
    { period: '2026-07', rows: 214, provisionalValue: 40_100_000, finalValue: 41_304_000, delta: 1_204_000 },
    { period: '2026-08', rows: 208, provisionalValue: 38_200_000, finalValue: 39_186_000, delta: 986_000 },
    { period: '2026-09', rows: 220, provisionalValue: 40_100_000, finalValue: 41_036_000, delta: 936_000 },
  ],
  startDate: start,
  endDate: end,
  status: 'Open',
  blockers: [],
  itemCount: 21,
  rowCount: 642,
  provisionalValue: 118_400_000,
  finalValue: 121_526_000,
  delta: 3_126_000,
  byMethod: { 'Weighted Average (Period)': { items: 18, rows: 600 }, 'Book Rate': { items: 3, rows: 42 } },
  topChanges: [
    ['Cà phê nhân Robusta Đắk Lắk', 'CF-ROB', '155', 96_500, 98_300, 21_400_000],
    ['Cà phê rang xay Mộc 500g', 'CF-MOC', '155', 213_800, 215_400, 9_820_000],
    ['Sữa đặc có đường 380g', 'SUA-380', '156', 21_100, 21_420, 3_450_000],
    ['Đường cát trắng 50kg', 'DUONG-50', '156', 612_000, 618_300, 2_310_000],
    ['Hạt cacao Bến Tre', 'CACAO-BT', '155', 88_000, 89_200, 1_940_000],
    ['Bột kem béo thực vật', 'KEM-TV', '156', 54_000, 54_500, 720_000],
  ].map(([itemName, itemCode, acc, p, f, d]) => ({
    itemCode,
    itemName,
    itemNumber: itemCode,
    stockAccountNumber: acc,
    method: 'Weighted Average (Period)',
    issueQty: 320,
    provisionalRate: p,
    finalRate: f,
    provisionalValue: p * 320,
    finalValue: f * 320,
    delta: d,
  })),
  factors: [
    ['Bao bì giấy kraft 1kg', 'BB-1KG', '152', 4_800_000, 4_968_000, 1.035],
    ['Nhãn dán cà phê', 'NHAN-CF', '152', 2_100_000, 2_142_000, 1.02],
    ['Thùng carton 30x40', 'THUNG-3040', '152', 3_300_000, 3_366_000, 1.02],
  ].map(([itemName, itemCode, acc, book, actual, factor]) => ({
    itemCode,
    itemName,
    itemNumber: itemCode,
    stockAccountNumber: acc,
    method: 'Book Rate',
    bookValue: book,
    actualValue: actual,
    factor,
  })),
  entries: [
    ['632', 'Giá vốn hàng bán', '155', 'Hàng hoá', 2_100_000, 480],
    ['621', 'Chi phí nguyên liệu trực tiếp', '152', 'Nguyên liệu', 726_000, 120],
    ['641', 'Chi phí bán hàng', '156', 'Hàng hoá', 300_000, 42],
  ].map(([cn, cname, sn, sname, amount, rows]) => ({
    counterAccount: cn,
    stockAccount: sn,
    counterNumber: cn,
    counterName: cname,
    stockNumber: sn,
    stockName: sname,
    amount,
    rows,
  })),
  itemErrors: [],
  lawNotes: [],
  ...extra,
});
const FACTS = {
  today: '2026-12-18',
  items: 18,
  provisionalRows: 1284,
  provisionalSince: '2026-10-01',
  kinds: {
    month: {
      current: { period: '2026-12', startDate: '2026-12-01', endDate: '2026-12-31' },
      ended: ['2026-10', '2026-11'],
      endedTotal: 2,
    },
    quarter: {
      current: { period: '2026-Q4', startDate: '2026-10-01', endDate: '2026-12-31' },
      ended: [],
      endedTotal: 0,
    },
    year: {
      current: { period: '2026', startDate: '2026-01-01', endDate: '2026-12-31' },
      ended: [],
      endedTotal: 0,
    },
  },
};

async function patched(route, change) {
  const response = await route.fetch();
  const body = await response.json();
  change(body);
  await route.fulfill({ response, json: body });
}

async function shoot(width, name, url, mocks, after) {
  const ctx = await browser.newContext({
    viewport: { width, height: heights[width] ?? 900 },
    hasTouch: width < 1000,
    isMobile: width < 500,
  });
  await ctx.addCookies(
    api.cookies().map(({ name: cookie, value }) => ({
      name: cookie,
      value,
      domain: new URL(BASE).hostname,
      path: '/',
      secure: true,
      httpOnly: true,
    })),
  );
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`PAGE ERROR [${name} ${width}]`, e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(`CONSOLE ERROR [${name} ${width}]`, m.text().slice(0, 200));
  });
  await mocks(page);
  await page.goto(`${BASE}${url}`, { waitUntil: 'load', timeout: 90000 });
  await page.waitForSelector('h1', { timeout: 180000 }).catch(() => undefined);
  await page
    .waitForFunction(() => !document.body.innerText.includes('Đang tải trang'), null, { timeout: 120000 })
    .catch(() => undefined);
  await page.waitForTimeout(2500);
  if (after) await after(page);
  await page.screenshot({ path: `${out}/chot-ky-${name}-${width}.png`, fullPage: true });
  await ctx.close();
}


const company = (kind, inventory = 'perpetual') => (page) =>
  page.route('**/api/accounting/company', (route) =>
    route.request().method() === 'GET'
      ? patched(route, (body) => {
          body.data.valuationPeriodKind = kind;
          body.data.inventoryAccountingMethod = inventory;
        })
      : route.continue(),
  );
const lock = (periodKindLocked, periodItems = true) => (page) =>
  page.route('**/api/stock/valuation/method-lock', (route) =>
    route.fulfill({
      json: { data: { locked: true, periodKindLocked, periodItems, periodFacts: FACTS } },
    }),
  );
const list = (rows) => (page) =>
  page.route('**/api/stock/valuation/periods', (route) => route.fulfill({ json: { data: rows } }));
const preview = (label, start, end, extra) => (page) =>
  page.route(`**/api/stock/valuation/periods/${label}/preview`, (route) =>
    route.fulfill({ json: { data: PREVIEW(label, start, end, extra) } }),
  );
const drafts = (total) => (page) =>
  page.route('**/api/documents/stockEntry/records**', (route) =>
    route.fulfill({ json: { data: { items: [], total } } }),
  );
const all =
  (...steps) =>
  async (page) => {
    for (const step of steps) await step(page);
  };
const click = (name) => async (page) => {
  const target = page.getByRole('button', { name }).filter({ visible: true }).first();
  await target.click();
  await page.waitForTimeout(1200);
  const top = await page.evaluate(() => [...document.querySelectorAll('[role=dialog] *')].filter((el) => el.scrollTop > 0).map((el) => el.scrollTop));
  console.log('dialog scrollTop after open', JSON.stringify(top));
};
const LEDGER = {
  data: {
    mode: 'all',
    total: 7,
    capped: false,
    offset: 0,
    limit: 50,
    provisional: { count: 5 },
    company: { perpetual: true, framework: 'tt133' },
    rows: [
      ['2026-12-16', 'StockEntry', 'PXK-2026-00044', 'Cà phê nhân Robusta Đắk Lắk', 'Kho xưởng rang Bình Dương', 0, 120, 410, 97010, -11641200, true],
      ['2026-12-15', 'Invoice', 'HDB-2026-01302', 'Cà phê rang xay Mộc 500g', 'Cửa hàng Thảo Điền', 0, 12, 36, 215400, -2584800, true],
      ['2026-12-12', 'StockEntry', 'PXK-2026-00041', 'Sữa đặc có đường 380g', 'Cửa hàng Lê Lợi', 0, 28, 44, 21420, -599760, true],
      ['2026-12-10', 'StockEntry', 'PNK-2026-00119', 'Cà phê nhân Robusta Đắk Lắk', 'Kho tổng Thủ Đức', 160, 0, 240, 98300, 15728000, false],
      ['2026-09-29', 'StockEntry', 'PXK-2026-00031', 'Cà phê nhân Robusta Đắk Lắk', 'Kho xưởng rang Bình Dương', 0, 140, 380, 96500, -13510000, true],
      ['2026-09-28', 'Invoice', 'HDB-2026-01107', 'Cà phê rang xay Mộc 500g', 'Cửa hàng Lê Lợi', 0, 20, 64, 213800, -4276000, true],
      ['2026-06-27', 'StockEntry', 'PXK-2026-00019', 'Cà phê nhân Robusta Đắk Lắk', 'Kho xưởng rang Bình Dương', 0, 150, 310, 95860, -14379000, false],
    ].map(([date, voucherType, voucherNo, itemName, warehouseName, inQty, outQty, qtyAfter, rate, valueChange, provisional], index) => ({
      id: `r${index}`,
      date,
      voucherType,
      voucherNo,
      voucherNumber: voucherNo,
      itemCode: `I${index}`,
      itemNumber: `I${index}`,
      itemName,
      uomName: 'kg',
      kind: voucherType === 'Invoice' ? 'invoice' : 'entry',
      remark: null,
      warehouse: `W${index}`,
      warehouseName,
      inQty,
      outQty,
      qtyAfter,
      rate,
      valueChange,
      valueAfter: rate * qtyAfter,
      provisional,
      batchNo: null,
    })),
  },
};
const ledger = (page) =>
  page.route('**/api/stock/reports/ledger**', (route) => route.fulfill({ json: LEDGER }));
const closing = (page) =>
  all(
    (p) =>
      p.route('**/api/documents/stockPeriodClosing/records**', (route) =>
        route.fulfill({
          json: {
            data: {
              total: 2,
              items: [
                ['q2', '2026-04-01', '2026-06-30', 271_905_000],
                ['q1', '2026-01-01', '2026-03-31', 262_300_000],
              ].map(([id, startDate, endDate, totalIssueValue]) => ({
                id,
                status: 'approved',
                runStatus: 'Completed',
                periodKind: 'quarter',
                startDate,
                endDate,
                totalIssueValue,
              })),
            },
          },
        }),
      ),
    (p) =>
      p.route('**/api/stock/period-closings/coverage', async (route) => {
        const { periods } = route.request().postDataJSON();
        await route.fulfill({
          json: {
            data: periods.map(({ startDate, endDate }) => ({
              startDate,
              endDate,
              warehouses: { total: 5, counted: endDate >= '2026-12-01' ? 0 : 5 },
              countVouchers: 5,
              closedByName: startDate < '2026-07-01' ? 'Trần Thu Hà' : null,
              closedAt: startDate === '2026-04-01' ? '2026-07-04' : startDate === '2026-01-01' ? '2026-04-08' : null,
            })),
          },
        });
      }),
    (p) =>
      p.route('**/api/stock/period-closings/preview', (route) =>
        route.fulfill({
          json: {
            data: {
              framework: 'tt133',
              accounts: {
                a: { number: '155', name: 'Thành phẩm' },
                b: { number: '632', name: 'Giá vốn hàng bán' },
                c: { number: '631', name: 'Giá thành sản xuất' },
              },
              totals: { openingValue: 412_000_000, receiptValue: 188_000_000, closingValue: 436_000_000, issueValue: 164_000_000 },
              itemCount: 64,
              pairCount: 64,
              countVouchers: 5,
              warehouses: { total: 5, counted: 5 },
              splits: [
                { stockAccount: 'a', useAccount: 'b', amount: 121_320_000 },
                { stockAccount: 'a', useAccount: 'c', amount: 162_140_000 },
              ],
              missing: [],
              missingCount: 0,
            },
          },
        }),
      ),
  )(page);

const STATES = [
  ['tl-chon', '/settings/general/stock', all(company('quarter'), lock(false))],
  ['tl-khoa', '/settings/general/stock', all(company('quarter'), lock(true))],
  ['tl-an', '/settings/general/stock', all(company('month'), lock(false, false))],
  ['quy', '/stock/periods', all(company('quarter'), list(q()), drafts(2), preview('2026-Q3', '2026-07-01', '2026-09-30'))],
  [
    'quy-chot',
    '/stock/periods',
    all(company('quarter'), list(q()), drafts(2), preview('2026-Q3', '2026-07-01', '2026-09-30')),
    click(/^Chốt quý 3$/),
  ],
  [
    'quy-chay',
    '/stock/periods',
    all(
      company('quarter'),
      list(q({ status: 'Running', itemsDone: 9 })),
      preview('2026-Q3', '2026-07-01', '2026-09-30', { status: 'Running' }),
    ),
  ],
  [
    'quy-chan',
    '/stock/periods',
    all(
      company('quarter'),
      list(q()),
      drafts(2),
      preview('2026-Q3', '2026-07-01', '2026-09-30', {
        blockers: [
          {
            reason: 'ACCOUNTING_STOCK_REPOST_PENDING',
            message: 'Stock is being valued again for days up to the end of the period; try again when it is done.',
            metadata: { orders: 1, voucherNo: 'PNK-2026-00093', postingDate: '2026-08-14' },
          },
        ],
      }),
    ),
  ],
  [
    'quy-loi',
    '/stock/periods',
    all(
      company('quarter'),
      list(q({ status: 'Failed', errorLog: 'Mặt hàng không tính được giá kỳ' })),
      preview('2026-Q3', '2026-07-01', '2026-09-30', {
        itemErrors: [
          {
            itemCode: 'CF-CATIMOR',
            reason: 'ACCOUNTING_STOCK_PERIOD_ITEM_UNPRICED',
            message:
              'Cà phê nhân Catimor Sơn La ở Kho xưởng rang Bình Dương: tồn đầu quý cộng nhập trong quý là 0 kg nhưng có 4 dòng xuất 38 kg.',
          },
        ],
      }),
    ),
  ],
  [
    'quy-mo-lai',
    '/stock/periods',
    all(company('quarter'), list(q()), drafts(2), preview('2026-Q3', '2026-07-01', '2026-09-30')),
    click(/^Mở lại/),
  ],
  ['rong', '/stock/periods', all(company('quarter'), list([]))],
  ['nam', '/stock/periods', all(company('year'), list(YEARS))],
  ['kkdk-quy', '/stock/periods', all(company('quarter', 'periodic'), list(q()), closing)],
  ['gia-tam', '/stock/ledger', all(company('quarter'), list(q()), ledger)],
];

const only = process.env.ONLY?.split(',');
for (const width of widths) {
  for (const [name, url, mocks, after] of STATES) {
    if (only && !only.includes(name)) continue;
    await shoot(width, name, url, mocks, after);
  }
}
await browser.close();
