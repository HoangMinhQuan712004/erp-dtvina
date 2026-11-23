/// <reference lib="dom" />
import { expect, test, type Page, type Route } from '@playwright/test';

// Tổ chức on the list-and-detail pattern (docs/design/organization-ui.md, mục 5 and 9), in a real browser at 1440, 1024,
// 768 with touch and 390 with touch: find a person from the tree search, add people by pasting a list, make someone
// who is not a member head, and Hoàn tác after each change. The application, the shell and the sign-in are real; the
// `/api/org/*` answers and the account's grants come from a small in-memory organisation in this file, so the test
// changes no data and needs no account with Organization rights (the contract is the one in
// .agents/rules/organization.md, "The reworked page"; the server's own tests check it). SHOTS_DIR, when set, receives
// a screenshot per width. Run with
// APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/organization-page.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
test.skip(
  !applicationUrl || !email || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/email`,
    {
      data: { email, password },
      headers: { origin: new URL(applicationUrl!).origin },
    },
  );
  expect(response.status()).toBe(200);
}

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
 * Công ty (head An) › Phòng Kinh doanh (head Bình; Bình and Dung are members) and Phòng Kỹ thuật (Cường, Giang).
 * Writes change it the way the server would, so Hoàn tác has something to undo and the page something to reload.
 */
function organisation() {
  const units = [
    {
      id: 'cty',
      title: 'Công ty An Phát',
      parentId: null as string | null,
      head: 'an',
      deputies: [] as string[],
    },
    {
      id: 'kd',
      title: 'Phòng Kinh doanh',
      parentId: 'cty',
      head: 'binh',
      deputies: [] as string[],
    },
    {
      id: 'kt',
      title: 'Phòng Kỹ thuật',
      parentId: 'cty',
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
  const hit = (person: Person) => ({
    id: person.id,
    name: person.name,
    username: person.id,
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
      body: body === null ? '' : JSON.stringify(body),
    });

  const handle = async (route: Route) => {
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
              actions: ['read', 'update'],
            },
            { resource: { type: 'user', id: '*' }, actions: ['read'] },
          ],
        },
      });
    if (path.startsWith('me/tableSettings/'))
      return answer(route, 200, { data: null });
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
      const units_ = unitsOf(userId);
      const positions = positionsOf(userId);
      return answer(route, 200, {
        data: {
          position: positions[0]?.position ?? (units_.length ? 'member' : null),
          primaryUnitId: units_[0]?.id ?? null,
          units: hit(byId(userId)).units,
          headOf: positions
            .filter((item) => item.position === 'head')
            .map(({ unit }) => ({ id: unit.id, title: unit.title })),
          deputyOf: positions
            .filter((item) => item.position === 'deputy')
            .map(({ unit }) => ({ id: unit.id, title: unit.title })),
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
      if (parts[3] === 'members' && parts.length === 4 && method === 'GET') {
        const ids = [
          ...new Set([
            ...(unit.head ? [unit.head] : []),
            ...unit.deputies,
            ...set,
          ]),
        ];
        const rows = ids.map((id) => row(unit.id, id));
        return answer(route, 200, {
          data: rows,
          meta: {
            limit: 50,
            offset: 0,
            hasMore: false,
            counts: {
              all: rows.length,
              head: rows.filter((item) => item.positions.includes('head'))
                .length,
              deputy: rows.filter((item) => item.positions.includes('deputy'))
                .length,
              dispatcher: 0,
              lead: rows.filter((item) => item.positions.length).length,
              secondary: rows.filter((item) => item.isMember && !item.isPrimary)
                .length,
              nonMember: rows.filter((item) => !item.isMember).length,
              disabled: 0,
            },
          },
        });
      }
    }
    return answer(route, 200, { data: [] });
  };
  return { handle, units, members };
}

const fitsTheViewport = (page: Page) =>
  page
    .locator('html')
    .evaluate(
      (element) =>
        (element as unknown as { scrollWidth: number; clientWidth: number })
          .scrollWidth <=
        (element as unknown as { clientWidth: number }).clientWidth,
    );

for (const width of [1440, 1024, 768, 390]) {
  const touch = width < 1024;
  const phone = width < 768;
  test.describe(`at ${width}px`, () => {
    test.use({
      viewport: { width, height: phone ? 844 : 900 },
      hasTouch: touch,
      isMobile: phone,
    });

    test('finds a person, adds a pasted list, makes a non-member head, and undoes each', async ({
      page,
    }) => {
      const press = (locator: ReturnType<Page['locator']>) =>
        touch ? locator.tap() : locator.click();
      await signIn(page);
      const org = organisation();
      await page.route(
        /\/api\/(org\/|authorization\/permissions|me\/tableSettings\/)/u,
        org.handle,
      );

      // Find a person: the tree search lists people under the units; a name opens their sheet with their unit.
      await page.goto(`${applicationUrl}/settings/organization`);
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
        .fill('cuong');
      const cuong = page
        .getByRole('button', { name: /Phạm Văn Cường/u })
        .first();
      await press(cuong);
      const sheet = page.getByRole('dialog', { name: /Phạm Văn Cường/u });
      await expect(sheet.getByText('Phòng Kỹ thuật').first()).toBeVisible();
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

      // Add people by pasting a list into Phòng Kinh doanh › Thành viên.
      await page.goto(`${applicationUrl}/settings/organization?u=kd&t=members`);
      const table = page.locator('main');
      await expect(table.getByText('Ngô Thị Dung').first()).toBeVisible();
      if (shots)
        await page.screenshot({
          path: `${shots}/organization-members-${width}.png`,
        });
      await press(
        page.getByRole('button', { name: /^(Thêm người|Add people)$/u }),
      );
      // The toast is a dialog too, and names the unit; the box is the one titled "Thêm người vào …".
      const dialog = page.getByRole('dialog', {
        name: /^(Thêm người vào|Add people to) Phòng Kinh doanh$/u,
      });
      await press(
        dialog.getByRole('button', { name: /Dán danh sách|Paste a list/u }),
      );
      await dialog
        .getByLabel(
          /Tên đăng nhập hoặc email, mỗi dòng một người|Usernames or email addresses, one per line/u,
        )
        .fill('cuong\ngiang\ndung\nem\nai.do');
      await expect(
        dialog.getByText(/Tìm thấy 2 người|Found 2 people/u),
      ).toBeVisible();
      await expect(
        dialog.getByText(/(Không tìm thấy|Not found): ai\.do/u),
      ).toBeVisible();
      await press(
        dialog.getByRole('button', { name: /^(Thêm 2 người|Add 2 people)$/u }),
      );
      await expect(dialog).toBeHidden();
      await expect(table.getByText('Đỗ Thu Giang').first()).toBeVisible();
      expect([...org.members.get('kd')!].sort()).toEqual([
        'binh',
        'cuong',
        'dung',
        'giang',
      ]);
      await press(page.getByRole('button', { name: /^(Hoàn tác|Undo)$/u }));
      await expect
        .poll(() => [...org.members.get('kd')!].sort())
        .toEqual(['binh', 'dung']);
      await expect(table.getByText('Đỗ Thu Giang')).toHaveCount(0);

      // Make Giang, who is not a member, head; Bình's place is taken, and Hoàn tác gives it back.
      await press(
        page.getByRole('button', { name: /^(Thêm người|Add people)$/u }),
      );
      await expect(dialog).toBeVisible();
      await dialog.getByLabel(/Người cần thêm|People to add/u).fill('giang');
      await press(
        dialog.getByRole('button', { name: /Đỗ Thu Giang/u }).first(),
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
          /Lê Thị Bình (sẽ thôi làm trưởng|will no longer be head)/u,
        ),
      ).toBeVisible();
      expect(await fitsTheViewport(page)).toBe(true);
      if (shots)
        await page.screenshot({
          path: `${shots}/organization-head-${width}.png`,
        });
      await press(
        dialog.getByRole('button', { name: /^(Đặt làm trưởng|Make head)$/u }),
      );
      await expect(dialog).toBeHidden();
      await expect
        .poll(() => org.units.find((unit) => unit.id === 'kd')!.head)
        .toBe('giang');
      expect(org.members.get('kd')!.has('giang')).toBe(false);
      await press(page.getByRole('button', { name: /^(Hoàn tác|Undo)$/u }));
      await expect
        .poll(() => org.units.find((unit) => unit.id === 'kd')!.head)
        .toBe('binh');
      expect(await fitsTheViewport(page)).toBe(true);
    });
  });
}
