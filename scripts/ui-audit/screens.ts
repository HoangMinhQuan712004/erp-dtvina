// The list of screens the audit opens. The pages come from `screens.generated.json` (made by discover.mjs from the live navigation, which
// shows the same paths as client/routes.ts, client/pages/settings/routes.ts and the routes files beside them); the records come from the
// API at run time, read only: for each type the newest draft (opened being edited) and the newest approved record (opened being read),
// preferring one whose name is long (`[e2e]`, `[smoke]`).
import fs from 'node:fs';
import path from 'node:path';

type Api = {
  json: (
    url: string,
    init?: { method?: string; body?: unknown },
  ) => Promise<{ status: number; data?: unknown; error?: unknown }>;
};
// Records and schemas are read as loose JSON: the audit only looks at a few fields of them.
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export type Screen = {
  id: string;
  title: string;
  group: 'doc' | 'catalog' | 'report' | 'settings' | 'other';
  kind: 'list' | 'record' | 'other';
  path: string;
  /** The mode this screen is opened in; a list has none. */
  mode?: 'view' | 'edit';
  recordType?: string;
  recordId?: string;
  /** Every width (1780, 1440, 1024, 768, 390), else only 1440 and 390 (31 catalogs share one frame). */
  full: boolean;
  /** Also run in the dark theme at 1440 and 390. */
  dark: boolean;
  /** Opened with no session (the sign-in page, which sends a signed-in person away). */
  signedOut?: boolean;
  created?: string;
};

/** The rules the machine cannot measure, said in the report. */
export const NOT_MEASURED = [
  'Luật 2–3 (một dòng mục đích, một dòng dữ kiện): đo được có hay không từng khối, không đo được nội dung có đúng ý nghĩa.',
  'Luật 4 (nút việc tiếp theo ở đầu trang): chỉ xem ảnh, tên nút phụ thuộc trạng thái nghiệp vụ.',
  'Luật 7 (ô dẫn xuất nói nghĩa, không nói số 0), 8 (chip lọc trạng thái khi từ 6 dòng), 9 (nhóm rỗng không vẽ), 11–15, 19: cần hiểu nội dung, chỉ người xem ảnh mới chấm; máy chỉ bắt được dạng "công tắc tắt ở màn xem" (luật 18) và "số in hai lần" (luật 17).',
  'Luật 12–13 (thanh tiến độ, hạn đỏ có số ngày) và luật 14–15 (ổ khoá, ô trống nét đứt): không có dấu hiệu DOM ổn định để đo.',
  'Khoảng trắng chết, khối thừa, thứ bậc chữ, "soạn có giống xem không": chỉ so ảnh với mẫu của chủ dự án (trang so sánh của từng đợt).',
  'Chữ bị che bởi tooltip hoặc popover (ảnh owner-scroll-trap: tiêu đề "Thành tiền" bị tooltip nút xoá đè): không đo được vì tooltip chỉ hiện khi rê chuột.',
  'Số in hai lần ở ngoài cột trái/phải của màn bản ghi, và số trong câu văn (luật 17): chỉ đo được chuỗi ≥ 4 chữ số hoặc ngày, báo dạng "nghi".',
];

const FILE = path.resolve(import.meta.dirname, 'screens.generated.json');
const FULL_CATALOGS = 4;

function slug(s: string) {
  return s
    .replace(/^\//, '')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}

// `AUDIT_ALL_REPORTS=1`: every report screen runs at all five widths and in the dark theme (wave 5b), not only the shared-frame widths.
const ALL_REPORTS = process.env.AUDIT_ALL_REPORTS === '1';
const DARK_LISTS = new Set([
  '/sales/sales-invoices',
  '/purchasing/purchase-invoices',
  '/accounting/payment-entries',
  '/accounting/journal-entries',
  '/sales/customers',
  '/settings/users',
  '/settings/permissions',
  '/settings/organization',
  '/accounting/reports/trial-balance',
]);
const DARK_RECORD_TYPES = new Set([
  'salesInvoice',
  'purchaseInvoice',
  'paymentEntry',
  'journalEntry',
  'customer',
]);
// Report pages with their own frames are measured at every width; the other reports share the report table.
const FULL_REPORTS = new Set([
  '/accounting/reports/general-ledger',
  '/accounting/reports/trial-balance',
  '/accounting/reports/aging-receivable',
  '/accounting/reports/balance-sheet',
]);

const ROUTE_OVERRIDES: Record<string, string> = {
  // The application's own forward of these three lands on /search; their lists are in the menu.
  paymentEntry: '/accounting/payment-entries',
  processSubscription: '/accounting/process-subscriptions',
  unreconcilePayment: '/accounting/unreconcile-payments',
  // Wave 5a: the document screens whose forward also lands on /search.
  paymentRequest: '/accounting/payment-requests',
  bankGuarantee: '/accounting/bank-guarantees',
  budget: '/accounting/budgets',
  ledgerMerge: '/accounting/ledger-merges',
  dunning: '/accounting/dunnings',
  repostAccountingLedger: '/accounting/repost-accounting-ledgers',
  repostPaymentLedger: '/accounting/repost-payment-ledgers',
  exchangeRateRevaluation: '/accounting/exchange-rate-revaluations',
  processPaymentReconciliation: '/accounting/auto-reconciliations',
};

/**
 * A record the audit needs and the environment lacks (no catalog row, no draft): made through the application's own API as a draft,
 * named "[e2e] audit …" so `scripts/deploy/clean-test-data.mjs` removes it. Never confirmed, never approved. Returns null when the
 * type's required fields cannot be filled (a reference to a catalog that is empty, a field type the filler does not know).
 */
async function createDraft(
  api: Api,
  type: string,
  listPath: string,
): Promise<{ id: string; note: string } | null> {
  const schema = (await api.json(`/documents/${type}`)).data as
    Json | undefined;
  if (!schema) return null;
  const values: Record<string, unknown> = {};
  const today = new Date().toISOString().slice(0, 10);
  for (const field of (schema.fields ?? []) as Json[]) {
    if (field.common || !field.required) continue;
    const name = field.name as string;
    switch (field.type) {
      case 'string':
      case 'text':
        values[name] = `[e2e] audit ${type} ${name}`.slice(
          0,
          field.maxLength ?? 80,
        );
        break;
      case 'date':
        values[name] = today;
        break;
      case 'datetime':
        values[name] = new Date().toISOString();
        break;
      case 'decimal':
      case 'integer':
      case 'number':
      case 'currency':
        values[name] = '1';
        break;
      case 'boolean':
        values[name] = false;
        break;
      case 'choice':
        values[name] = field.options?.[0]?.value;
        break;
      case 'catalog': {
        const ref = (
          (
            await api.json(
              `/documents/${field.catalog}/records?limit=1&offset=0`,
            )
          ).data as Json | undefined
        )?.items?.[0];
        if (!ref) return null;
        values[name] = ref.id;
        break;
      }
      default:
        return null;
    }
  }
  const reply = await api.json(`/documents/${type}/records`, {
    method: 'POST',
    body: { values },
  });
  const made = reply.data as Json | undefined;
  const id = made?.id ?? made?.record?.id;
  if (reply.status >= 300 || !id) return null;
  return { id, note: `${type}: nháp "[e2e] audit" id ${id} (${listPath})` };
}

export async function buildScreens(
  api: Api,
  options: { cacheFile: string; fresh: boolean; base: string },
): Promise<Screen[]> {
  const generated = JSON.parse(fs.readFileSync(FILE, 'utf8')) as {
    lists: { path: string; title: string }[];
    typeRoutes: Record<
      string,
      { path: string | null; records: number; kind?: string; fields?: number }
    >;
  };
  if (!options.fresh && fs.existsSync(options.cacheFile)) {
    return JSON.parse(fs.readFileSync(options.cacheFile, 'utf8')) as Screen[];
  }
  const screens: Screen[] = [];
  const created: string[] = [];
  const catalogRank = Object.entries(generated.typeRoutes)
    .filter(([, v]) => v.kind === 'catalog' && v.path)
    .sort((a, b) => (b[1].fields ?? 0) - (a[1].fields ?? 0))
    .map(([k]) => k);
  const fullCatalogs = new Set(catalogRank.slice(0, FULL_CATALOGS));
  const typeOfPath = new Map(
    Object.entries(generated.typeRoutes)
      .filter(([, v]) => v.path)
      .map(([k, v]) => [v.path as string, k]),
  );

  for (const list of generated.lists) {
    const type = typeOfPath.get(list.path);
    const kind = type ? generated.typeRoutes[type].kind : undefined;
    const isReport = list.path.includes('/reports/');
    const isSettings = list.path.startsWith('/settings');
    const group: Screen['group'] =
      kind === 'catalog'
        ? 'catalog'
        : type
          ? 'doc'
          : isReport
            ? 'report'
            : isSettings
              ? 'settings'
              : 'other';
    screens.push({
      id: `list:${slug(list.path)}`,
      title: list.title || list.path,
      group,
      kind: 'list',
      path: list.path,
      full:
        group === 'doc' ||
        (group === 'catalog' && type !== undefined && fullCatalogs.has(type)) ||
        FULL_REPORTS.has(list.path) ||
        (ALL_REPORTS && group === 'report') ||
        group === 'settings' ||
        group === 'other',
      dark: DARK_LISTS.has(list.path) || (ALL_REPORTS && group === 'report'),
    });
  }
  for (const extra of [
    { path: '/inbox', title: 'Hộp thư' },
    { path: '/inbox?tab=todo', title: 'Hộp thư, cần làm' },
    { path: '/todos', title: 'Việc của tôi' },
    // Settings screens that the navigation walk does not reach (round 2 and 3 of the settings redo).
    { path: '/settings/automation/schedules', title: 'Tác vụ định kỳ' },
    { path: '/settings/file-storage', title: 'Lưu trữ tệp' },
    { path: '/settings/authentication', title: 'Xác thực' },
    { path: '/settings/api-keys', title: 'API key' },
    { path: '/settings/plugins', title: 'Plugin' },
    { path: '/settings/notifications/history', title: 'Lịch sử thông báo' },
    { path: '/settings/process/delegations', title: 'Uỷ quyền duyệt' },
    { path: '/settings/process/runs', title: 'Lượt chạy duyệt' },
    // Density rule (mat-do): the flow editor frame has its own text and controls; flow-shots.mjs opens it the same way.
    {
      path: '/settings/process/definitions/purchaseInvoice',
      title: 'Khung sửa luồng duyệt',
    },
    { path: '/me/profile', title: 'Cá nhân, Hồ sơ' },
    { path: '/me/agent', title: 'Cá nhân, Agent' },
    { path: '/settings/print/tags', title: 'Thẻ dữ liệu in' },
    { path: '/settings/print/log', title: 'Nhật ký in' },
    // Added by hand (2026-12-12): `discover.mjs` run against the dev server did not reach these (its walk follows the menu
    // links the page has drawn after 2.2s, and the dev server draws late), and the audit must measure them.
    { path: '/settings/system-status', title: 'Tình trạng hệ thống' },
    // Personal settings (ca-nhan-v4 bù): the menu's warning icons, the API key list and the new-key screen.
    { path: '/me/security', title: 'Cá nhân, Kiểm tra bảo mật' },
    { path: '/me/api-keys', title: 'Cá nhân, API key' },
    { path: '/me/api-keys/create', title: 'Cá nhân, Khoá mới' },
    { path: '/settings/agents', title: 'AI, Tổng quan' },
    { path: '/settings/runtimes', title: 'AI, Nơi chạy' },
    { path: '/settings/skills', title: 'AI, Skill' },
    { path: '/settings/usage', title: 'AI, Mức sử dụng' },
    // The settings forms and the switch page (2026-12-16): the rows of `SettingRow` in each of their uses.
    { path: '/settings/features', title: 'Phân hệ và tính năng' },
    { path: '/settings/general/stock', title: 'Thiết lập kho' },
    { path: '/stock/retail-margins', title: 'Tỷ lệ lợi nhuận biên' },
    { path: '/settings/accounting/company', title: 'Công ty' },
    { path: '/settings/accounting/settings', title: 'Cách hạch toán' },
    // Round 3 (vong-3): Trang chủ is the first page of every signed-in person; the sign-in page is measured with no session.
    { path: '/', title: 'Trang chủ' },
    { path: '/login', title: 'Đăng nhập', signedOut: true },
  ]) {
    if (
      !screens.some(
        (s) => s.path === extra.path.split('?')[0] && !extra.path.includes('?'),
      )
    ) {
      screens.push({
        id: `list:${slug(extra.path) || 'home'}`,
        title: extra.title,
        group: 'other',
        kind: 'list',
        path: extra.path,
        full: true,
        dark: false,
        ...('signedOut' in extra && extra.signedOut ? { signedOut: true } : {}),
      });
    }
  }

  // Settings records opened in a drawer (wave 6b): the first user of the list, read only. Its tabs share the frame.
  const firstUser = await api
    .json('/erp/users?page=1&pageSize=1')
    .catch(() => undefined);
  const userId = (firstUser?.data?.items ?? firstUser?.data)?.[0]?.id;
  if (userId)
    screens.push({
      id: 'record:settings-user',
      title: 'Người dùng (ngăn hồ sơ)',
      group: 'settings',
      kind: 'list',
      path: `/settings/users/${userId}`,
      full: true,
      dark: false,
    });

  // More settings records (wave 6b), each the first of its list, read only: a role, a unit, a notification type.
  const roles = await api.json('/erp/permissions/roles').catch(() => undefined);
  const roleKey = roles?.data?.find?.((r: Json) => !r.unrestricted)?.key;
  const units = await api.json('/org/units').catch(() => undefined);
  const unitId = units?.data?.[0]?.id;
  const scenarios = await api
    .json('/notificationSettings/scenarios')
    .catch(() => undefined);
  const scenarioId = scenarios?.data?.[0]?.id;
  for (const [id, title, recordPath] of [
    [
      'record:settings-role',
      'Vai trò (quyền)',
      roleKey && `/settings/permissions?role=${encodeURIComponent(roleKey)}`,
    ],
    [
      'record:settings-role-log',
      'Vai trò (nhật ký)',
      roleKey &&
        `/settings/permissions?role=${encodeURIComponent(roleKey)}&sub=log`,
    ],
    [
      'record:settings-unit',
      'Đơn vị (tổng quan)',
      unitId && `/settings/organization?u=${encodeURIComponent(unitId)}`,
    ],
    [
      'record:settings-unit-members',
      'Đơn vị (thành viên)',
      unitId &&
        `/settings/organization?u=${encodeURIComponent(unitId)}&tab=members`,
    ],
    [
      'record:settings-notification-type',
      'Loại thông báo (ngăn)',
      scenarioId &&
        `/settings/notifications/types/${encodeURIComponent(scenarioId)}`,
    ],
  ] as const)
    if (recordPath)
      screens.push({
        id,
        title,
        group: 'settings',
        kind: 'list',
        path: recordPath,
        full: true,
        dark: false,
      });

  const missing: string[] = [];
  // A type with no record has no forward to follow: its list is the menu path named like the type (bankAccountType → bank-account-types).
  const listPaths = new Set(generated.lists.map((l) => l.path));
  const guessPath = (type: string) => {
    const kebab = type.replace(/([A-Z])/g, '-$1').toLowerCase();
    const plural = [`${kebab}s`, `${kebab}es`, kebab.replace(/y$/, 'ies')];
    for (const p of plural)
      for (const l of listPaths) if (l.endsWith(`/${p}`)) return l;
    return null;
  };
  for (const [type, rawInfo] of Object.entries(generated.typeRoutes)) {
    const info = {
      ...rawInfo,
      path: ROUTE_OVERRIDES[type] ?? rawInfo.path ?? guessPath(type),
    };
    // A type with no list in the menu has no screen to open.
    if (!info.path || info.path === '/search') continue;
    const reply = await api.json(
      `/documents/${type}/records?limit=80&offset=0`,
    );
    const items: Json[] = ((reply.data as Json | undefined)?.items ??
      []) as Json[];
    const isCatalogType = info.kind === 'catalog';
    const lacksDraft = !items.some((r) =>
      ['draft', 'returned'].includes(r.status),
    );
    if (items.length === 0 || (!isCatalogType && lacksDraft)) {
      const made = await createDraft(api, type, info.path);
      if (made) {
        created.push(made.note);
        const again = await api.json(
          `/documents/${type}/records?limit=80&offset=0`,
        );
        items.splice(
          0,
          items.length,
          ...(((again.data as Json | undefined)?.items ?? []) as Json[]),
        );
      } else if (items.length === 0) {
        missing.push(type);
        continue;
      }
    }
    const score = (r: Json) =>
      // A stopped record offers "Dùng lại" and no "Sửa": its edit screen could not be measured.
      (r.active === false ? -2000 : 0) +
      (/\[(e2e|smoke)\]/i.test(JSON.stringify(r).slice(0, 4000)) ? 1000 : 0) +
      Math.max(
        0,
        ...Object.entries(r)
          .filter(
            ([k, v]) =>
              typeof v === 'string' && /name|title|number|description/i.test(k),
          )
          .map(([, v]) => (v as string).length),
      );
    const best = (list: Json[]) =>
      [...list].sort(
        (a, b) =>
          score(b) - score(a) ||
          String(b.updatedAt).localeCompare(String(a.updatedAt)),
      )[0];
    const isCatalog = info.kind === 'catalog';
    const draft = best(
      items.filter((r) => ['draft', 'returned'].includes(r.status)),
    );
    const approved = best(
      items.filter(
        (r) =>
          !['draft', 'returned'].includes(r.status) && r.status !== 'cancelled',
      ),
    );
    const group: Screen['group'] = isCatalog ? 'catalog' : 'doc';
    const full = !isCatalog || fullCatalogs.has(type);
    const dark = DARK_RECORD_TYPES.has(type);
    const add = (
      mode: 'view' | 'edit',
      record: Json | undefined,
      label: string,
    ) => {
      if (!record) return;
      screens.push({
        id: `rec:${type}:${label}`,
        title: `${type} ${record.number ?? record.name ?? record.id.slice(0, 8)} (${label})`,
        group,
        kind: 'record',
        path: `${info.path}/${record.id}`,
        mode,
        recordType: type,
        recordId: record.id,
        full,
        dark,
        created: created.find((c) => c.startsWith(`${type}:`)),
      });
    };
    if (isCatalog) {
      const record = best(items);
      add('view', record, 'view');
      add('edit', record, 'edit');
    } else {
      add('view', approved ?? best(items), approved ? 'approved' : 'any');
      add('edit', draft, 'draft');
    }
  }
  for (const type of missing)
    screens.push({
      id: `none:${type}`,
      title: `${type}: không có bản ghi và không tạo được`,
      group: 'other',
      kind: 'other',
      path: '',
      full: false,
      dark: false,
    });
  fs.mkdirSync(path.dirname(options.cacheFile), { recursive: true });
  fs.writeFileSync(options.cacheFile, JSON.stringify(screens, null, 1));
  return screens;
}
