/// <reference lib="dom" />
import { expect, test, type Page, type Route } from '@playwright/test';

// Tổ chức on the list-and-detail pattern (docs/design/organization-ui.md, mục 5, 6 and 9) in a real browser: find a
// person from the tree search, add people by pasting a list, make someone who is not a member head, move a member to
// another unit, with Hoàn tác after each change; and a reader who sees everything without a way to change it or an
// address. Every change is undone, and the test compares the organisation before and after.
//
// By default the shell and the sign-in are real while `/api/org/*` and the account's grants come from a small
// in-memory organisation in this file, so it changes no data and needs no account with Organization rights; it runs at
// 1440, 1024, 768 and 390 (touch below 1024). With ORG_DATA=live it runs on the application's own data at 1440 and 390,
// using the An Phát test organisation (LIVE below): E2E_EMAIL needs `settings:org.units` read and update, and
// E2E_READER_EMAIL (same password), when set, read only. Hoàn tác puts the data back, but the server's trail keeps a row
// for every change and its undo. SHOTS_DIR, when set, receives screenshots. Run with
// APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [ORG_DATA=live E2E_READER_EMAIL=…] pnpm exec playwright test tests/playwright/organization-page.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const readerEmail = process.env.E2E_READER_EMAIL;
const live = process.env.ORG_DATA === 'live';
const shots = process.env.SHOTS_DIR;
test.skip(
  !applicationUrl || !email || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

async function signIn(page: Page, account: string) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    {
      data: { username: account, password },
      headers: { origin: new URL(applicationUrl!).origin },
    },
  );
  expect(response.status()).toBe(200);
}

/** What each flow works on, by name as the page shows it. */
interface Plan {
  /** The unit people are added to, made head of and moved out of. */
  readonly unit: { readonly id: string; readonly title: string };
  /** The tree search, the person it finds and a unit of theirs. */
  readonly find: {
    readonly query: string;
    readonly name: string;
    readonly unit: string;
  };
  /** The pasted lines, the people added, and a line nobody matches. */
  readonly paste: {
    readonly lines: string;
    readonly added: readonly string[];
    readonly unknown: string;
  };
  /** Someone outside the unit made head, and the head they replace. */
  readonly head: {
    readonly query: string;
    readonly name: string;
    readonly replaced: string;
  };
  /** A member moved to another unit. */
  readonly transfer: {
    readonly name: string;
    readonly to: { readonly id: string; readonly title: string };
  };
  /** The units whose people the flows touch, compared before and after. */
  readonly watched: readonly string[];
}

/** The An Phát test organisation (database/main/seeds). */
const LIVE: Plan = {
  unit: { id: 'KD.DA', title: 'Tổ dự án' },
  find: { query: 'kieu thi', name: 'Kiều Thị Phương', unit: 'Tổ dự án' },
  paste: {
    lines:
      'quach.van.hieu\nluu.quang.huy@anphat.example\nbui.thanh.son\nkhong.co.ai',
    added: ['Quách Văn Hiếu', 'Lưu Quang Huy'],
    unknown: 'khong.co.ai',
  },
  head: { query: 'quach', name: 'Quách Văn Hiếu', replaced: 'Hà Minh Châu' },
  transfer: {
    name: 'Bùi Thanh Sơn',
    to: { id: 'KD.BL', title: 'Tổ bán lẻ' },
  },
  watched: ['KD.DA', 'KD.BL', 'KV.HN', 'CNTT'],
};
const MOCK: Plan = {
  unit: { id: 'kd', title: 'Phòng Kinh doanh' },
  find: { query: 'cuong', name: 'Phạm Văn Cường', unit: 'Phòng Kỹ thuật' },
  paste: {
    lines: 'cuong\ngiang\ndung\nem\nai.do',
    added: ['Phạm Văn Cường', 'Đỗ Thu Giang'],
    unknown: 'ai.do',
  },
  head: { query: 'giang', name: 'Đỗ Thu Giang', replaced: 'Lê Thị Bình' },
  transfer: {
    name: 'Ngô Thị Dung',
    to: { id: 'kt', title: 'Phòng Kỹ thuật' },
  },
  watched: ['kd', 'kt'],
};
const plan = live ? LIVE : MOCK;

type Person = { id: string; name: string; disabled?: boolean };
const PEOPLE: Person[] = [
  { id: 'an', name: 'Trần Văn An' },
  { id: 'binh', name: 'Lê Thị Bình' },
  { id: 'cuong', name: 'Phạm Văn Cường' },
  { id: 'dung', name: 'Ngô Thị Dung' },
  { id: 'em', name: 'Vũ Văn Em', disabled: true },
  { id: 'giang', name: 'Đỗ Thu Giang' },
];
const byId = (id: string) => PEOPLE.find((person) => person.id === id)!;
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/giu, 'd')
    .toLowerCase();

/**
 * The in-memory organisation: Công ty (head An) › Phòng Kinh doanh (head Bình; Bình and Dung are members) and Phòng Kỹ
 * thuật (Cường, Giang). Writes change it the way the server would, so Hoàn tác has something to undo and the page
 * something to reload. `canUpdate` false grants read only.
 */
function organisation(canUpdate: boolean) {
  const units = [
    {
      id: 'cty',
      title: 'Công ty An Phát',
      parentId: null as string | null,
      head: 'an' as string | null,
      deputies: [] as string[],
    },
    {
      id: 'kd',
      title: 'Phòng Kinh doanh',
      parentId: 'cty' as string | null,
      head: 'binh' as string | null,
      deputies: [] as string[],
    },
    {
      id: 'kt',
      title: 'Phòng Kỹ thuật',
      parentId: 'cty' as string | null,
      head: null as string | null,
      deputies: [] as string[],
    },
  ];
  const members = new Map<string, Set<string>>([
    ['cty', new Set()],
    ['kd', new Set(['binh', 'dung'])],
    ['kt', new Set(['cuong', 'giang'])],
  ]);
  const ref = (id: string | null) => (id ? { id, name: byId(id).name } : null);
  const unitsOf = (userId: string) =>
    units.filter((unit) => members.get(unit.id)!.has(userId));
  const primaryOf = (userId: string) => unitsOf(userId)[0] ?? null;
  const positionsOf = (userId: string) =>
    units.flatMap((unit) => [
      ...(unit.head === userId ? [{ unit, position: 'head' }] : []),
      ...(unit.deputies.includes(userId) ? [{ unit, position: 'deputy' }] : []),
    ]);
  const pathOf = (unitId: string): string => {
    const unit = units.find((item) => item.id === unitId)!;
    return unit.parentId
      ? `${pathOf(unit.parentId)} / ${unit.title}`
      : unit.title;
  };
  const hit = (person: Person) => ({
    id: person.id,
    name: person.name,
    username: person.id,
    // The server sends no address to a reader; this organisation sends none to anyone.
    email: null,
    disabled: Boolean(person.disabled),
    primaryUnit: primaryOf(person.id)
      ? { id: primaryOf(person.id)!.id, title: primaryOf(person.id)!.title }
      : null,
    units: unitsOf(person.id).map((unit, index) => ({
      id: unit.id,
      title: unit.title,
      isPrimary: index === 0,
      effective: true,
      jobTitle: null,
    })),
    positions: positionsOf(person.id).map(({ unit, position }) => ({
      unitId: unit.id,
      unitTitle: unit.title,
      position,
      effective: true,
    })),
  });
  const row = (unitId: string, userId: string) => {
    const unit = units.find((item) => item.id === unitId)!;
    const isMember = members.get(unitId)!.has(userId);
    const primary = primaryOf(userId);
    return {
      id: userId,
      name: byId(userId).name,
      username: userId,
      email: null,
      disabled: false,
      unitId,
      unitTitle: unit.title,
      isMember,
      isPrimary: isMember && primary?.id === unitId,
      title: null,
      positions: [
        ...(unit.head === userId ? ['head'] : []),
        ...(unit.deputies.includes(userId) ? ['deputy'] : []),
      ],
      primaryUnit: primary ? { id: primary.id, title: primary.title } : null,
    };
  };
  const answer = (route: Route, status: number, body: unknown) =>
    route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });

  return async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*\/api\//u, '');
    const method = request.method();
    const json = (request.postDataJSON() ?? {}) as Record<string, unknown>;
    const parts = path.split('/');

    if (path === 'authorization/permissions')
      return answer(route, 200, {
        data: {
          unrestricted: false,
          permissions: [
            {
              resource: { type: 'settings', id: 'org.units' },
              actions: canUpdate ? ['read', 'update'] : ['read'],
            },
            { resource: { type: 'user', id: '*' }, actions: ['read'] },
          ],
        },
      });
    if (path.startsWith('me/tableSettings/'))
      return answer(route, 200, { data: null });
    if (method !== 'GET' && !canUpdate)
      return answer(route, 403, {
        error: { status: 'PERMISSION_DENIED', reason: 'FORBIDDEN' },
      });
    if (path === 'org/units' && method === 'GET')
      return answer(route, 200, {
        data: units.map((unit, index) => ({
          id: unit.id,
          title: unit.title,
          parentId: unit.parentId,
          head: ref(unit.head),
          deputies: unit.deputies.map(ref),
          sortOrder: index,
          active: true,
          effective: true,
          memberCount: members.get(unit.id)!.size,
        })),
      });
    if (path === 'org/unitOptions') {
      const search = fold(url.searchParams.get('search') ?? '');
      return answer(route, 200, {
        data: units
          .filter((unit) => !search || fold(pathOf(unit.id)).includes(search))
          .map((unit) => ({
            id: unit.id,
            title: unit.title,
            parentId: unit.parentId,
            path: pathOf(unit.id),
            active: true,
            effective: true,
          })),
      });
    }
    if (path === 'org/people') {
      const q = fold(url.searchParams.get('q') ?? '');
      const found =
        url.searchParams.get('noUnit') === 'true'
          ? PEOPLE.filter(
              (person) => !person.disabled && !unitsOf(person.id).length,
            )
          : PEOPLE.filter(
              (person) =>
                q && (fold(person.name).includes(q) || person.id.includes(q)),
            );
      return answer(route, 200, {
        data: found.map(hit),
        meta: { limit: 50, offset: 0, hasMore: false },
      });
    }
    if (parts[0] === 'org' && parts[1] === 'users' && parts.length === 3) {
      const userId = parts[2]!;
      const positions = positionsOf(userId);
      const seats = (position: string) =>
        positions
          .filter((item) => item.position === position)
          .map(({ unit }) => ({ id: unit.id, title: unit.title }));
      return answer(route, 200, {
        data: {
          position:
            positions[0]?.position ??
            (unitsOf(userId).length ? 'member' : null),
          primaryUnitId: primaryOf(userId)?.id ?? null,
          units: hit(byId(userId)).units,
          headOf: seats('head'),
          deputyOf: seats('deputy'),
          dispatcherOf: [],
        },
      });
    }
    if (path === 'org/members/resolve') {
      const unitId = String(json.unitId);
      const seen = new Set<string>();
      const result = {
        matched: [] as unknown[],
        alreadyMember: [] as unknown[],
        disabled: [] as unknown[],
        duplicate: [] as unknown[],
        unknown: [] as string[],
      };
      for (const line of json.lines as string[]) {
        const person = PEOPLE.find(
          (item) => item.id === line.trim().toLowerCase(),
        );
        if (!person) {
          result.unknown.push(line);
          continue;
        }
        const entry = {
          line,
          id: person.id,
          name: person.name,
          username: person.id,
          email: null,
        };
        if (seen.has(person.id)) result.duplicate.push(entry);
        else if (person.disabled) result.disabled.push(entry);
        else if (members.get(unitId)!.has(person.id))
          result.alreadyMember.push(entry);
        else result.matched.push(entry);
        seen.add(person.id);
      }
      return answer(route, 200, { data: result });
    }
    if (path === 'org/primaryUnits') {
      const ids = (url.searchParams.get('userIds') ?? '')
        .split(',')
        .filter(Boolean);
      return answer(route, 200, {
        data: ids.map((userId) => ({
          userId,
          unitId: primaryOf(userId)?.id ?? null,
          title: null,
        })),
      });
    }
    if (parts[0] === 'org' && parts[1] === 'units' && parts[2]) {
      const unit = units.find((item) => item.id === parts[2]);
      if (!unit) return answer(route, 404, { error: { status: 'NOT_FOUND' } });
      const set = members.get(unit.id)!;
      if (parts.length === 3 && method === 'PATCH') {
        if ('headId' in json)
          unit.head = (json.headId as string | null) ?? null;
        if (Array.isArray(json.deputyIds))
          unit.deputies = json.deputyIds as string[];
        return answer(route, 200, { data: {} });
      }
      if (parts[3] === 'members' && parts.length === 4 && method === 'POST') {
        for (const id of json.userIds as string[]) set.add(id);
        return answer(route, 200, { data: { replacedPrimary: [] } });
      }
      if (parts[3] === 'members' && parts[4] === 'remove') {
        for (const id of json.userIds as string[]) set.delete(id);
        return answer(route, 200, { data: {} });
      }
      // Hoàn tác of a move (`transfer/undo` on the source, the same body): back from the target.
      if (
        parts[3] === 'members' &&
        parts[4] === 'transfer' &&
        parts[5] === 'undo'
      ) {
        const target = members.get(String(json.targetId))!;
        const restored = (json.userIds as string[]).filter((id) =>
          target.has(id),
        );
        for (const id of restored) {
          target.delete(id);
          set.add(id);
        }
        return answer(route, 200, { data: { restored } });
      }
      if (parts[3] === 'members' && parts[4] === 'transfer') {
        const target = members.get(String(json.targetId))!;
        const moved = (json.userIds as string[]).filter((id) => set.has(id));
        for (const id of moved) {
          set.delete(id);
          target.add(id);
        }
        return answer(route, 200, { data: { moved, replacedPrimary: [] } });
      }
      if (parts[3] === 'members' && parts.length === 4 && method === 'GET') {
        const ids = [
          ...new Set([
            ...(unit.head ? [unit.head] : []),
            ...unit.deputies,
            ...set,
          ]),
        ];
        const rows = ids.map((id) => row(unit.id, id));
        const count = (test: (item: (typeof rows)[number]) => boolean) =>
          rows.filter(test).length;
        return answer(route, 200, {
          data: rows,
          meta: {
            limit: 50,
            offset: 0,
            hasMore: false,
            counts: {
              all: rows.length,
              head: count((item) => item.positions.includes('head')),
              deputy: count((item) => item.positions.includes('deputy')),
              dispatcher: 0,
              lead: count((item) => item.positions.length > 0),
              secondary: count((item) => item.isMember && !item.isPrimary),
              nonMember: count((item) => !item.isMember),
              disabled: 0,
            },
          },
        });
      }
    }
    return answer(route, 200, { data: [] });
  };
}

/** Answers the organisation from memory unless the test runs on live data. */
async function serve(page: Page, canUpdate: boolean) {
  if (live) return;
  await page.route(
    /\/api\/(org\/|authorization\/permissions|me\/tableSettings\/)/u,
    organisation(canUpdate),
  );
}

/**
 * The units with their heads and deputies, and the people of the watched units with their place in each, read the way
 * the page reads them (so the in-memory organisation answers it too).
 */
const organisationState = (page: Page) =>
  page.evaluate(
    async ({ base, watched }) => {
      const read = async (path: string) => {
        const response = await fetch(`${base}/api/${path}`);
        return (await response.json()) as { data: Record<string, unknown>[] };
      };
      const units = (await read('org/units')).data.map((unit) => ({
        id: unit.id,
        head: (unit.head as { id: string } | null)?.id ?? null,
        deputies: (unit.deputies as { id: string }[]).map((item) => item.id),
        memberCount: unit.memberCount,
      }));
      const people = await Promise.all(
        watched.map(async (id) =>
          (
            await read(
              `org/units/${encodeURIComponent(id)}/members?limit=50&offset=0`,
            )
          ).data
            .map((row) => ({
              unit: id,
              id: row.id,
              isMember: row.isMember,
              isPrimary: row.isPrimary,
              title: row.title,
              positions: row.positions,
              primaryUnit:
                (row.primaryUnit as { id: string } | null)?.id ?? null,
            }))
            .sort((a, b) => String(a.id).localeCompare(String(b.id))),
        ),
      );
      return { units, people };
    },
    { base: applicationUrl!, watched: plan.watched },
  );

const fitsTheViewport = (page: Page) =>
  page
    .locator('html')
    .evaluate(
      (element) =>
        (element as unknown as { scrollWidth: number; clientWidth: number })
          .scrollWidth <=
        (element as unknown as { clientWidth: number }).clientWidth,
    );

const exactly = (text: string) =>
  new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}$`, 'u');

/**
 * The other tabs on live data (session T-C2's Tổng quan, Đơn vị con, Nhận việc and chart): a branch with sub-units and
 * a disabled member, a unit two levels deep, and a chart search, all in the An Phát test organisation. Their in-memory
 * counterpart is tests/playwright/org-chart.test.ts.
 */
const BRANCH = { id: 'KD', title: 'Phòng Kinh doanh' };
const DEEP = { id: 'CNDN', title: 'Chi nhánh Đà Nẵng' };
const CHART_SEARCH = 'kho';

/** What Tổng quan should say about a unit, worked out from the unit list and each unit's member pages. */
const branchFacts = (page: Page, unitId: string) =>
  page.evaluate(
    async ({ base, unitId }) => {
      const read = async <T>(path: string) =>
        ((await (await fetch(`${base}/api/${path}`)).json()) as { data: T })
          .data;
      type Unit = { id: string; title: string; parentId: string | null };
      type Row = {
        id: string;
        name: string;
        isMember: boolean;
        disabled: boolean;
      };
      const units = await read<Unit[]>('org/units');
      const below = (id: string): Unit[] =>
        units
          .filter((unit) => unit.parentId === id)
          .flatMap((unit) => [unit, ...below(unit.id)]);
      const descendants = below(unitId);
      const pages = await Promise.all(
        [unitId, ...descendants.map((unit) => unit.id)].map((id) =>
          read<Row[]>(
            `org/units/${encodeURIComponent(id)}/members?limit=50&offset=0`,
          ),
        ),
      );
      const members = pages.map((rows) => rows.filter((row) => row.isMember));
      const people = new Map(members.flat().map((row) => [row.id, row]));
      const noUnit = await read<{ name: string }[]>(
        'org/people?noUnit=true&limit=50',
      );
      return {
        people: people.size,
        direct: members[0]!.length,
        children: units
          .filter((unit) => unit.parentId === unitId)
          .map((unit) => unit.title),
        descendants: descendants.map((unit) => unit.title),
        disabled: [...people.values()]
          .filter((row) => row.disabled)
          .map((row) => row.name),
        noUnit: noUnit.map((person) => person.name),
        titles: units.map((unit) => unit.title),
        codes: units.map((unit) => unit.id),
      };
    },
    { base: applicationUrl!, unitId },
  );

const foldText = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/giu, 'd')
    .toLowerCase();

for (const width of live ? [1440, 390] : [1440, 1024, 768, 390]) {
  const touch = width < 1024;
  const phone = width < 768;
  test.describe(`at ${width}px`, () => {
    test.use({
      viewport: { width, height: phone ? 844 : 900 },
      hasTouch: touch,
      isMobile: phone,
    });

    test('finds a person, adds a pasted list, makes a non-member head, moves a member, and undoes each', async ({
      page,
    }) => {
      const press = (locator: ReturnType<Page['locator']>) =>
        touch ? locator.tap() : locator.click();
      const undo = async () => {
        await press(
          page.getByRole('button', { name: /^(Hoàn tác|Undo)$/u }).last(),
        );
      };
      await signIn(page, email!);
      await serve(page, true);

      // Find a person: the tree search lists people under the units; a name opens their sheet with their units.
      await page.goto(`${applicationUrl}/settings/organization`);
      const before = await organisationState(page);
      const tree = page.getByRole('tree', { name: /Cây đơn vị|Unit tree/u });
      if (touch && !phone) {
        // From 768px to 1023px the first unit opens and the tree sits behind the detail header's switcher.
        await press(
          page.getByRole('button', { name: /Đổi đơn vị|Switch unit/u }).first(),
        );
      }
      await expect(tree).toBeVisible();
      await page
        .getByRole('searchbox', {
          name: /Tìm đơn vị hoặc người|Search units or people/u,
        })
        .fill(plan.find.query);
      await press(
        page
          .getByRole('button', { name: new RegExp(plan.find.name, 'u') })
          .first(),
      );
      const sheet = page.getByRole('dialog', {
        name: new RegExp(plan.find.name, 'u'),
      });
      await expect(sheet.getByText(plan.find.unit).first()).toBeVisible();
      expect(await fitsTheViewport(page)).toBe(true);
      // Once it has slid in, the sheet sits inside the screen.
      await expect
        .poll(async () => {
          const box = await sheet.boundingBox();
          return box !== null && box.x >= 0 && box.x + box.width <= width + 1;
        })
        .toBe(true);
      if (shots)
        await page.screenshot({
          path: `${shots}/organization-person-${width}.png`,
        });
      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();

      // Add people by pasting a list into the unit's Thành viên.
      await page.goto(
        `${applicationUrl}/settings/organization?u=${encodeURIComponent(plan.unit.id)}&t=members`,
      );
      const main = page.locator('main');
      await expect(main.getByText(plan.transfer.name).first()).toBeVisible();
      if (shots)
        await page.screenshot({
          path: `${shots}/organization-members-${width}.png`,
        });
      const addPeople = page.getByRole('button', {
        name: /^(Thêm người|Add people)$/u,
      });
      await press(addPeople);
      // The toast is a dialog too, and names the unit; the box is the one named "Thêm người" and the unit (identity dialog).
      const dialog = page.getByRole('dialog', {
        name: new RegExp(
          `^(Thêm người|Add people) ${plan.unit.title}$`,
          'u',
        ),
      });
      await press(
        dialog.getByRole('button', { name: /Dán danh sách|Paste a list/u }),
      );
      await dialog
        .getByLabel(
          /Tên đăng nhập hoặc email, mỗi dòng một người|Usernames or email addresses, one per line/u,
        )
        .fill(plan.paste.lines);
      const found = plan.paste.added.length;
      await expect(
        dialog.getByText(
          new RegExp(`Tìm thấy ${found} người|Found ${found} people`, 'u'),
        ),
      ).toBeVisible();
      await expect(
        dialog.getByText(
          new RegExp(`(Không tìm thấy|Not found): ${plan.paste.unknown}`, 'u'),
        ),
      ).toBeVisible();
      await press(
        dialog.getByRole('button', {
          name: new RegExp(`^(Thêm ${found} người|Add ${found} people)$`, 'u'),
        }),
      );
      await expect(dialog).toBeHidden();
      for (const name of plan.paste.added)
        await expect(main.getByText(name).first()).toBeVisible();
      await undo();
      await expect.poll(() => organisationState(page)).toEqual(before);
      await expect(main.getByText(plan.paste.added[0]!)).toHaveCount(0);

      // Make someone outside the unit head without making them a member; Hoàn tác gives the old head back.
      await press(addPeople);
      await expect(dialog).toBeVisible();
      // The toasts (the "Đã hoàn tác" one may still be up) stand clear of the dialog's buttons.
      const footer = await dialog
        .getByRole('button', { name: /^(Huỷ|Cancel)$/u })
        .boundingBox();
      const toastBoxes = await page
        // One closing slides out through the foot on its way off the screen.
        .locator('[data-slot="toast"]:not([data-ending-style])')
        .evaluateAll((elements) =>
          elements.map((element) => {
            const rect = element.getBoundingClientRect();
            return { top: rect.top, bottom: rect.bottom };
          }),
        );
      expect(toastBoxes.length).toBeGreaterThan(0);
      for (const box of toastBoxes)
        expect(
          box.bottom <= footer!.y || box.top >= footer!.y + footer!.height,
        ).toBe(true);
      await dialog
        .getByLabel(/Người cần thêm|People to add/u)
        .fill(plan.head.query);
      await press(
        dialog
          .getByRole('button', { name: new RegExp(plan.head.name, 'u') })
          .first(),
      );
      await press(dialog.getByRole('button', { name: /^(Trưởng|Head)$/u }));
      const also = dialog.getByRole('checkbox', {
        name: /Cũng là thành viên|Also a member/u,
      });
      await expect(also).toBeChecked();
      await press(also);
      await expect(also).not.toBeChecked();
      await expect(
        dialog.getByText(
          new RegExp(
            `${plan.head.replaced} (sẽ thôi làm trưởng|will no longer be head)`,
            'u',
          ),
        ),
      ).toBeVisible();
      expect(await fitsTheViewport(page)).toBe(true);
      if (shots)
        await page.screenshot({
          path: `${shots}/organization-head-${width}.png`,
        });
      await press(
        dialog.getByRole('button', {
          name: /^(Đặt làm trưởng|Make head)$/u,
        }),
      );
      await expect(dialog).toBeHidden();
      await expect
        .poll(
          async () =>
            (await organisationState(page)).units.find(
              (unit) => unit.id === plan.unit.id,
            )?.head,
        )
        .not.toBe(before.units.find((unit) => unit.id === plan.unit.id)?.head);
      // Not a member: the unit's members are who they were.
      const membersOf = (state: typeof before) =>
        (state.people[0] ?? [])
          .filter((row) => row.isMember)
          .map((row) => row.id);
      expect(membersOf(await organisationState(page))).toEqual(
        membersOf(before),
      );
      await undo();
      await expect.poll(() => organisationState(page)).toEqual(before);

      // Move a member to another unit from the row's menu; Hoàn tác brings them back.
      await press(
        main.getByRole('button', {
          name: new RegExp(
            `^(Thao tác với|Actions for) ${plan.transfer.name}$`,
            'u',
          ),
        }),
      );
      await press(
        page.getByRole('menuitem', {
          name: /Chuyển sang đơn vị khác|Move to another unit/u,
        }),
      );
      const move = page.getByRole('dialog', {
        name: new RegExp(
          `^(Đổi đơn vị|Change unit) (Chuyển|Move) ${plan.transfer.name} (sang đơn vị khác|to another unit)$`,
          'u',
        ),
      });
      await press(move.getByRole('combobox', { name: /Đơn vị mới|New unit/u }));
      await press(
        page.getByRole('option', { name: exactly(plan.transfer.to.title) }),
      );
      await expect(
        move.getByText(
          new RegExp(
            `${plan.unit.title} (sang|to) ${plan.transfer.to.title}`,
            'u',
          ),
        ),
      ).toBeVisible();
      if (shots)
        await page.screenshot({
          path: `${shots}/organization-transfer-${width}.png`,
        });
      await press(move.getByRole('button', { name: /^(Chuyển|Move)$/u }));
      await expect(move).toBeHidden();
      await expect(main.getByText(plan.transfer.name)).toHaveCount(0);
      await undo();
      await expect.poll(() => organisationState(page)).toEqual(before);
      await expect(main.getByText(plan.transfer.name).first()).toBeVisible();
      expect(await fitsTheViewport(page)).toBe(true);
    });

    test('shows a reader everything without a way to change it or an address', async ({
      page,
    }) => {
      test.skip(
        live && !readerEmail,
        'Set E2E_READER_EMAIL to an account with Organization read only.',
      );
      test.skip(width !== 1440 && width !== 390, 'Checked at 1440 and 390.');
      const press = (locator: ReturnType<Page['locator']>) =>
        touch ? locator.tap() : locator.click();
      await signIn(page, live ? readerEmail! : email!);
      await serve(page, false);
      await page.goto(
        `${applicationUrl}/settings/organization?u=${encodeURIComponent(plan.unit.id)}&t=members`,
      );
      const main = page.locator('main');
      await expect(main.getByText(plan.transfer.name).first()).toBeVisible();
      // The main buttons stay in place, off, with the reason beside them; no row selection or row menus.
      await expect(
        page.getByRole('button', { name: /^(Thêm người|Add people)$/u }),
      ).toBeDisabled();
      await expect(main.getByRole('checkbox')).toHaveCount(0);
      await expect(
        main.getByRole('button', {
          name: new RegExp(
            `^(Thao tác với|Actions for) ${plan.transfer.name}$`,
            'u',
          ),
        }),
      ).toHaveCount(0);
      // A person's sheet: no add and no profile link.
      await press(
        main
          .getByRole('button', { name: new RegExp(plan.transfer.name, 'u') })
          .first(),
      );
      const sheet = page.getByRole('dialog', {
        name: new RegExp(plan.transfer.name, 'u'),
      });
      await expect(sheet.getByText(plan.unit.title).first()).toBeVisible();
      await expect(
        sheet.getByText(/^(Thêm vào đơn vị|Add to a unit)$/u),
      ).toHaveCount(0);
      await expect(
        sheet.getByRole('link', { name: /Mở hồ sơ|Open profile/u }),
      ).toHaveCount(0);
      // No address anywhere on the page.
      expect(await page.locator('body').innerText()).not.toMatch(/@/u);
      if (shots)
        await page.screenshot({
          path: `${shots}/organization-reader-${width}.png`,
        });
      if (live) {
        // A direct write is refused. It names the head and deputies the unit already has, so it would change
        // nothing even if it went through.
        const unit = (await organisationState(page)).units.find(
          (item) => item.id === plan.unit.id,
        )!;
        const refused = await page.request.patch(
          `${applicationUrl}/api/org/units/${encodeURIComponent(plan.unit.id)}`,
          {
            data: { headId: unit.head, deputyIds: unit.deputies },
            headers: { origin: new URL(applicationUrl!).origin },
          },
        );
        expect(refused.status()).toBe(403);
      }
    });

    for (const role of ['editor', 'reader'] as const)
      test(`${role}: Tổng quan's figures and where they lead, Đơn vị con, Nhận việc and the chart`, async ({
        page,
      }) => {
        test.skip(
          !live,
          'On live data only (ORG_DATA=live); tests/playwright/org-chart.test.ts covers these tabs in memory.',
        );
        test.skip(
          role === 'reader' && !readerEmail,
          'Set E2E_READER_EMAIL to an account with Organization read only.',
        );
        const press = (locator: ReturnType<Page['locator']>) =>
          touch ? locator.tap() : locator.click();
        await signIn(page, role === 'reader' ? readerEmail! : email!);
        const main = page.locator('main');
        const url = (query: string) =>
          `${applicationUrl}/settings/organization?${query}`;

        // Tổng quan: the figures are the ones the member lists add up to.
        await page.goto(url(`u=${BRANCH.id}`));
        const facts = await branchFacts(page, BRANCH.id);
        const pane = main.getByRole('region', { name: BRANCH.title });
        await expect(
          pane.getByText(
            new RegExp(`${facts.people}\\s*người trong nhánh`, 'u'),
          ),
        ).toBeVisible();
        await expect(
          pane.getByText(new RegExp(`${facts.direct}\\s*trực tiếp`, 'u')),
        ).toBeVisible();
        await expect(
          pane.getByText(
            new RegExp(`${facts.descendants.length}\\s*đơn vị bên dưới`, 'u'),
          ),
        ).toBeVisible();
        const issues = pane.getByRole('region', { name: 'Cần xử lý' });
        const disabledLine = issues
          .getByRole('listitem')
          .filter({ hasText: /Tài khoản đã khoá/u });
        expect(facts.disabled.length).toBeGreaterThan(0);
        await expect(disabledLine).toContainText(String(facts.disabled.length));
        if (shots)
          await page.screenshot({
            path: `${shots}/organization-overview-${role}-${width}.png`,
          });
        // A "Cần xử lý" line leads to the people it counts.
        await press(disabledLine.getByRole('button'));
        await expect(page).toHaveURL(/[?&]t=members/u);
        await expect(page).toHaveURL(/[?&]mpos=disabled/u);
        await expect(page).toHaveURL(/[?&]msub=1/u);
        for (const name of facts.disabled)
          await expect(main.getByText(name).first()).toBeVisible();
        await page.goto(url(`u=${BRANCH.id}`));
        await press(
          issues
            .getByRole('listitem')
            .filter({ hasText: /Người chưa có đơn vị/u })
            .getByRole('button'),
        );
        await expect(page).toHaveURL(/[?&]v=nounit/u);
        for (const name of facts.noUnit)
          await expect(main.getByText(name).first()).toBeVisible();
        // A reader sees nobody's address here either.
        if (role === 'reader')
          expect(await page.locator('body').innerText()).not.toMatch(/@/u);

        // Đơn vị con: direct sub-units, then every level.
        await page.goto(url(`u=${DEEP.id}&t=children`));
        const deep = await branchFacts(page, DEEP.id);
        const scope = main.getByRole('group', { name: 'Phạm vi' });
        await expect(
          scope.getByRole('button', {
            name: `Trực tiếp ${deep.children.length}`,
          }),
        ).toHaveAttribute('aria-pressed', 'true');
        for (const title of deep.children)
          await expect(main.getByRole('link', { name: title })).toBeVisible();
        const nested = deep.descendants.filter(
          (title) => !deep.children.includes(title),
        );
        expect(nested.length).toBeGreaterThan(0);
        await expect(main.getByRole('link', { name: nested[0]! })).toHaveCount(
          0,
        );
        await press(
          scope.getByRole('button', {
            name: `Mọi cấp ${deep.descendants.length}`,
          }),
        );
        await expect(
          scope.getByRole('button', {
            name: `Mọi cấp ${deep.descendants.length}`,
          }),
        ).toHaveAttribute('aria-pressed', 'true');
        for (const title of deep.descendants)
          await expect(main.getByRole('link', { name: title })).toBeVisible();
        if (shots)
          await page.screenshot({
            path: `${shots}/organization-children-${role}-${width}.png`,
          });

        // Nhận việc: "Đổi cách nhận" opens and Huỷ leaves the way in use as it was; a reader has it off.
        await page.goto(url(`u=${BRANCH.id}&t=work`));
        const intake = () =>
          page.evaluate(
            async ({ base, id }) =>
              (await fetch(`${base}/api/work/units/${id}/intake`)).text(),
            { base: applicationUrl!, id: BRANCH.id },
          );
        const intakeBefore = await intake();
        const change = main.getByRole('button', { name: 'Đổi cách nhận' });
        if (role === 'reader') await expect(change).toBeDisabled();
        else {
          await press(change);
          const dialog = page.getByRole('dialog', {
            name: /^Đổi cách nhận việc/u,
          });
          await expect(dialog).toBeVisible();
          if (shots)
            await page.screenshot({
              path: `${shots}/organization-intake-${width}.png`,
            });
          await press(dialog.getByRole('button', { name: /^Huỷ$/u }));
          await expect(dialog).toBeHidden();
        }
        expect(await intake()).toBe(intakeBefore);

        // The whole-tree chart: search, highlight, pick; a phone reads it as a list, level by level.
        await page.goto(url(`u=${BRANCH.id}&v=chart`));
        if (phone) {
          await expect(
            main.getByRole('heading', {
              name: `Đơn vị bên dưới (${facts.children.length})`,
            }),
          ).toBeVisible();
          await press(
            main
              .getByRole('button', {
                name: new RegExp(`^${facts.children[0]}`, 'u'),
              })
              .first(),
          );
          // The unit tapped is now the one stood on, last on the path of the levels above.
          await expect(
            main
              .getByRole('navigation', { name: 'Các cấp trên' })
              .getByText(facts.children[0]!),
          ).toBeVisible();
        } else {
          // Picking a box shows its card (the chart opens around the unit, its sub-units in view).
          const child = facts.children[0]!;
          await press(main.getByRole('button', { name: child, exact: true }));
          await expect(
            main.getByRole('complementary', { name: `Thẻ đơn vị ${child}` }),
          ).toBeVisible();
          const matches = facts.titles.filter(
            (title, index) =>
              foldText(title).includes(CHART_SEARCH) ||
              foldText(facts.codes[index]!).includes(CHART_SEARCH),
          ).length;
          // A search walks to its first match, which it picks.
          await main
            .getByRole('searchbox', { name: 'Tìm đơn vị trên sơ đồ' })
            .fill(CHART_SEARCH);
          await expect(
            main.getByRole('status').filter({ hasText: /khớp/u }),
          ).toHaveText(new RegExp(`^1/${matches} đơn vị khớp`, 'u'));
          await expect(main.locator('[data-current]')).toHaveCount(1);
          await main
            .getByRole('searchbox', { name: 'Tìm đơn vị trên sơ đồ' })
            .fill('');
          // The live data has no unit without a head; the highlight still marks nothing and goes on the address.
          await press(
            main.getByRole('button', { name: /^Chưa có trưởng \d+$/u }),
          );
          await expect(page).toHaveURL(/[?&]hl=noHead/u);
          await press(
            main.getByRole('button', { name: /^Chưa có trưởng \d+$/u }),
          );
        }
        if (shots)
          await page.screenshot({
            path: `${shots}/organization-chart-${role}-${width}.png`,
          });
        expect(await fitsTheViewport(page)).toBe(true);
      });
  });
}
