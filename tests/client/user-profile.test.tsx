// The person's profile (docs/design/roles-page-ui.md, mục 4, "Biến thể" and "Người dùng theo khuôn"): a drawer over
// the Users list that closes back to the list as it was filtered, the person's place in the filtered list and Trước
// and Sau across a page boundary, keeping the tab; the same drawer over Vai trò without them; Nhật ký; unsaved account
// fields asking before closing. Started from tests/client/page-harness.test.tsx.
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { Outlet, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import ProfileOverRoles from '../../client/pages/settings/user-admin/profile-over-roles.js';
import UserProfile from '../../client/pages/settings/user-admin/profile.js';

const namespace = '@nocobase/user-profile-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );
const LOAD = { timeout: 10_000 };

const person = (id: string) => ({
  id,
  name: `Person ${id}`,
  username: id,
  email: `${id}@example.test`,
  disabledAt: null,
  roleScopes: {},
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
});

function LocationProbe(): ReactElement {
  const location = useLocation();
  return (
    <output data-testid='location'>{`${location.pathname}${location.search}`}</output>
  );
}
const location = () => screen.getByTestId('location').textContent;

function ListStub(): ReactElement {
  return (
    <>
      <p>The list</p>
      <Outlet />
    </>
  );
}

let calls: ApiCall[] = [];

/**
 * The list "q=p" sorted by name, 20 a page: page 1 holds `first` (p01…p20), page 2 holds p21. Every profile is the
 * person of its id.
 */
async function render(route: string, { unrestricted = true } = {}) {
  calls = [];
  const page = (n: number) =>
    n === 1
      ? Array.from({ length: 20 }, (_, i) =>
          person(`p${String(i + 1).padStart(2, '0')}`),
        )
      : [person('p21')];
  await renderWithApp(
    <>
      <Routes>
        <Route path='/settings/users' element={<ListStub />}>
          <Route path=':userId' element={<UserProfile />} />
        </Route>
        <Route path='/settings/permissions' element={<ListStub />}>
          <Route path='users/:userId' element={<ProfileOverRoles />} />
        </Route>
      </Routes>
      <LocationProbe />
    </>,
    {
      route,
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        calls.push(call);
        if (call.path === 'authorization/permissions')
          return { data: { unrestricted, permissions: [] } };
        const path = call.path;
        const query = call.query ?? {};
        if (path === 'erp/users' && query.q === 'p')
          return {
            data: page(Number(query.page ?? 1)),
            meta: { total: 21 },
          };
        const effective = /^erp\/permissions\/users\/(p\d+)\/effective$/u.exec(
          path,
        );
        if (effective)
          return {
            data: {
              userId: effective[1],
              name: `Person ${effective[1]}`,
              position: null,
              primaryUnit: null,
              unrestricted: false,
              roles: [],
              documents: [],
              admin: [],
            },
          };
        if (path === 'erp/permissions/catalog')
          return { data: { types: [], highRiskActions: [] } };
        if (path === 'erp/permissions/log')
          return {
            data:
              query?.userId === 'p99'
                ? [
                    {
                      id: 'e1',
                      occurredAt: '2026-11-24T08:00:00.000Z',
                      actorId: 'admin',
                      actorName: 'Super Admin',
                      action: 'permission.assign',
                      objectType: 'role',
                      objectId: 'sales',
                      objectLabel: 'Person p99',
                      changes: {
                        details: {
                          role: 'sales',
                          roleTitle: 'Sales',
                          subject: { type: 'user', id: 'p99' },
                        },
                      },
                    },
                  ]
                : [],
            meta: { nextCursor: null },
          };
        // The administration items come from the application's own route since 34a8fd4c (switched-off parts left out).
        if (path === 'erp/permissions/adminItems')
          return { data: { sections: [] } };
        const profile = /^users\/(p\d+)$/u.exec(path);
        if (profile) return { data: person(profile[1]) };
        if (path === 'audit/events/e1')
          return {
            data: {
              id: 'e1',
              occurredAt: '2026-11-24T08:00:00.000Z',
              category: 'admin',
              actorType: 'user',
              actorId: 'admin',
              actorName: 'Super Admin',
              onBehalfOfId: null,
              onBehalfOfName: null,
              action: 'permission.assign',
              objectType: 'user',
              objectId: 'p99',
              objectLabel: 'Person p99',
              changes: null,
              result: 'success',
              reason: null,
              source: 'ui',
              ip: null,
              userAgent: null,
              deviceType: null,
              os: null,
              browser: null,
              sessionId: null,
              requestId: null,
              importId: null,
            },
          };
        return { data: [] };
      }),
    },
  );
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    // A wide screen: two panes, the ‹ back button shown.
    matches: !query.includes('max-width'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it('shows the place in the filtered list and walks it with Previous and Next, keeping the tab', async () => {
  const user = userEvent.setup();
  await render('/settings/users/p02?q=p&sort=name&order=asc&userTab=sessions');
  const profile = await screen.findByRole(
    'region',
    { name: 'Person p02' },
    LOAD,
  );
  // A drawer over the list: the list stays mounted beneath it.
  const drawer = profile.closest<HTMLElement>('[data-presentation="drawer"]');
  expect(drawer).not.toBeNull();
  expect(screen.getByText('The list')).toBeInTheDocument();
  expect(
    await within(profile).findByLabelText('Person 2 of 21 in the list'),
  ).toHaveTextContent('2 / 21');
  // The drawer's × ends the name's row, after Previous and Next, with no bar of its own above (owner, 2026-11-24).
  const head = profile.querySelector('header')!;
  expect(
    within(drawer!).getAllByRole('button', { name: 'Close' }),
  ).toHaveLength(1);
  const close = within(head).getByRole('button', { name: 'Close' });
  expect(
    within(head)
      .getByRole('button', { name: 'Next person' })
      .compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  await user.click(
    within(profile).getByRole('button', { name: 'Previous person' }),
  );
  await waitFor(() =>
    expect(location()).toBe(
      '/settings/users/p01?q=p&sort=name&order=asc&userTab=sessions',
    ),
  );
  const first = await screen.findByRole('region', { name: 'Person p01' }, LOAD);
  await waitFor(() =>
    expect(
      within(first).getByRole('button', { name: 'Previous person' }),
    ).toBeDisabled(),
  );
  expect(within(first).getByRole('tab', { name: /Sessions/u })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

it('crosses to the next page of the list after its last person, and the list follows', async () => {
  const user = userEvent.setup();
  await render('/settings/users/p20?q=p&sort=name&order=asc');
  const profile = await screen.findByRole(
    'region',
    { name: 'Person p20' },
    LOAD,
  );
  expect(
    await within(profile).findByLabelText('Person 20 of 21 in the list'),
  ).toBeInTheDocument();
  await user.click(
    within(profile).getByRole('button', { name: 'Next person' }),
  );
  await waitFor(() =>
    expect(location()).toBe(
      '/settings/users/p21?q=p&sort=name&order=asc&page=2',
    ),
  );
  const last = await screen.findByRole('region', { name: 'Person p21' }, LOAD);
  expect(
    await within(last).findByLabelText('Person 21 of 21 in the list'),
  ).toBeInTheDocument();
  expect(
    within(last).getByRole('button', { name: 'Next person' }),
  ).toBeDisabled();
  // Closing keeps the list's filters and its new page, without the profile's own keys.
  await user.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }),
  );
  await waitFor(() =>
    expect(location()).toBe('/settings/users?q=p&sort=name&order=asc&page=2'),
  );
});

it('has no Previous and Next for a person who is not on the list page, as when opened from elsewhere', async () => {
  await render('/settings/users/p99?userTab=account');
  const profile = await screen.findByRole(
    'region',
    { name: 'Person p99' },
    LOAD,
  );
  expect(
    within(profile).queryByRole('button', { name: 'Next person' }),
  ).not.toBeInTheDocument();
  // A drawer has no back button: × closes it.
  expect(
    within(profile).queryByRole('button', { name: 'Back to the list' }),
  ).not.toBeInTheDocument();
});

it('opens over Vai trò at Quyền, with no Previous and Next, and closes back to the role as it was', async () => {
  const user = userEvent.setup();
  await render('/settings/permissions/users/p02?role=staff&sub=assignees');
  const profile = await screen.findByRole(
    'region',
    { name: 'Person p02' },
    LOAD,
  );
  expect(profile.closest('[data-presentation="drawer"]')).not.toBeNull();
  expect(within(profile).getByRole('tab', { name: /Access/u })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  expect(
    within(profile).queryByRole('button', { name: 'Next person' }),
  ).not.toBeInTheDocument();
  // No list to walk: the Users list's page is never read (the one person row is, by email).
  expect(
    calls.some((call) => call.path === 'erp/users' && call.query?.page),
  ).toBe(false);
  await user.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }),
  );
  await waitFor(() =>
    expect(location()).toBe('/settings/permissions?role=staff&sub=assignees'),
  );
});

it('asks before closing while the account fields hold unsaved changes', async () => {
  const user = userEvent.setup();
  await render('/settings/users/p99');
  const profile = await screen.findByRole(
    'region',
    { name: 'Person p99' },
    LOAD,
  );
  const field = await within(profile).findByRole('textbox', { name: /^Name/u });
  await user.clear(field);
  await user.type(field, 'Someone else');
  await user.click(
    within(screen.getByRole('dialog', { name: 'Person p99' })).getByRole(
      'button',
      { name: 'Close' },
    ),
  );
  expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
  expect(location()).toBe('/settings/users/p99');
});

const policyCalls = () =>
  calls.filter((call) => call.path === 'erp/users/passwordPolicy').length;

it('makes no password policy request for a viewer without reset-password', async () => {
  // Without reset-password: no menu item, and no request the server would refuse with a 403.
  await render('/settings/users/p99?userTab=account', { unrestricted: false });
  await screen.findByRole('region', { name: 'Person p99' }, LOAD);
  await waitFor(() =>
    expect(calls.some((call) => call.path === 'users/p99')).toBe(true),
  );
  expect(policyCalls()).toBe(0);
});

it('asks for the password policy once the dialog opens, not before', async () => {
  const user = userEvent.setup();
  await render('/settings/users/p99?userTab=account');
  const profile = await screen.findByRole(
    'region',
    { name: 'Person p99' },
    LOAD,
  );
  const menu = await within(profile).findByRole('button', {
    name: 'Actions for Person p99',
  });
  expect(policyCalls()).toBe(0);
  await user.click(menu);
  await user.click(
    await screen.findByRole('menuitem', { name: 'Reset password' }),
  );
  await screen.findByRole('dialog', LOAD);
  await waitFor(() => expect(policyCalls()).toBe(1));
});

it('opens Nhật ký for an old "history" link and filters the person\'s trail by Loại in the address', async () => {
  const user = userEvent.setup();
  await render('/settings/users/p99?userTab=history');
  const profile = await screen.findByRole(
    'region',
    { name: 'Person p99' },
    LOAD,
  );
  await waitFor(() =>
    expect(location()).toBe('/settings/users/p99?userTab=log'),
  );
  expect(within(profile).getByRole('tab', { name: 'Log' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  expect(
    within(profile).queryByRole('tab', { name: /History/u }),
  ).not.toBeInTheDocument();
  await waitFor(() =>
    expect(
      calls.some(
        (call) =>
          call.path === 'erp/permissions/log' && call.query?.userId === 'p99',
      ),
    ).toBe(true),
  );
  // The person's own log does not name the person again.
  expect(
    (
      await within(profile).findAllByText(
        (_, element) => element?.textContent === 'Assigned role Sales',
      )
    ).length,
  ).toBeGreaterThan(0);
  expect(
    within(profile).queryByText(/for Person p99/u),
  ).not.toBeInTheDocument();
  // The toolbar of a role's Nhật ký: time, Loại and who made the change.
  expect(
    within(profile).getAllByLabelText('Date range').length,
  ).toBeGreaterThan(0);
  expect(
    within(profile).getAllByRole('combobox', { name: 'By' }).length,
  ).toBeGreaterThan(0);
  await user.click(
    within(profile).getByRole('button', { name: /^Recipients/u }),
  );
  await waitFor(() =>
    expect(location()).toBe(
      '/settings/users/p99?userTab=log&logKind=recipients',
    ),
  );
  await waitFor(() =>
    expect(
      calls.some(
        (call) =>
          call.path === 'erp/permissions/log' &&
          call.query?.userId === 'p99' &&
          call.query.kind === 'recipients',
      ),
    ).toBe(true),
  );
});

it("opens a Nhật ký line's details inside the profile, with Back to the same list", async () => {
  const user = userEvent.setup();
  await render('/settings/users/p99?userTab=log&logKind=recipients');
  const profile = await screen.findByRole(
    'region',
    { name: 'Person p99' },
    LOAD,
  );
  // The line's change words are the link; the profile is a drawer, so the details open in it, not in a second drawer.
  const line = (
    await within(profile).findAllByRole('link', { name: 'Assigned role Sales' })
  )[0];
  await user.click(line);
  await waitFor(() =>
    expect(location()).toBe(
      '/settings/users/p99?userTab=log&logKind=recipients&logEvent=e1',
    ),
  );
  const details = await within(profile).findByRole('region', {
    name: 'Action details',
  });
  expect(await within(details).findByText('Super Admin')).toBeInTheDocument();
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  await user.click(
    within(profile).getByRole('button', { name: 'Back to Log' }),
  );
  await waitFor(() =>
    expect(location()).toBe(
      '/settings/users/p99?userTab=log&logKind=recipients',
    ),
  );
  expect(
    (
      await within(profile).findAllByRole('link', {
        name: 'Assigned role Sales',
      })
    ).length,
  ).toBeGreaterThan(0);
});

it('hides Nhật ký from a viewer who cannot read the permission log', async () => {
  await render('/settings/users/p99?userTab=log', { unrestricted: false });
  const profile = await screen.findByRole(
    'region',
    { name: 'Person p99' },
    LOAD,
  );
  expect(
    within(profile).queryByRole('tab', { name: 'Log' }),
  ).not.toBeInTheDocument();
  expect(calls.some((call) => call.path === 'erp/permissions/log')).toBe(false);
});

it('shows a reader the account as values, with no inputs, and an editor the inputs', async () => {
  await render('/settings/users/p99', { unrestricted: false });
  const profile = await screen.findByRole(
    'region',
    { name: 'Person p99' },
    LOAD,
  );
  // Label over value, as the facts beside it (components.md, owner's review item 12).
  expect(
    (await within(profile).findAllByText('p99@example.test')).length,
  ).toBeGreaterThan(0);
  expect(within(profile).queryByRole('textbox')).not.toBeInTheDocument();
  expect(
    within(profile).queryByRole('button', { name: 'Save' }),
  ).not.toBeInTheDocument();
  // Who made and changed the account is the Nhật ký tab's job: no created or last changed line (owner, 2026-11-25).
  expect(within(profile).getByText('Email verified')).toBeInTheDocument();
  expect(within(profile).queryByText('Created')).not.toBeInTheDocument();
  expect(within(profile).queryByText('Last changed')).not.toBeInTheDocument();
});

it('shows the save bar only while the account differs, cancels it, and saves with Ctrl+S', async () => {
  const user = userEvent.setup();
  await render('/settings/users/p99');
  const profile = await screen.findByRole(
    'region',
    { name: 'Person p99' },
    LOAD,
  );
  const field = await within(profile).findByRole('textbox', { name: /^Name/u });
  // Nothing changed: no bar and no button under the fields (owner's review rules 5 and 10).
  expect(
    within(profile).queryByRole('button', { name: 'Save' }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Unsaved' })).toBeNull();
  await user.type(field, ' X');
  const bar = await screen.findByRole('region', { name: 'Unsaved' });
  expect(within(bar).getByText('Ctrl S')).toBeInTheDocument();
  await user.click(
    within(bar).getByRole('button', { name: /^Discard changes/u }),
  );
  expect(field).toHaveValue('Person p99');
  expect(screen.queryByRole('region', { name: 'Unsaved' })).toBeNull();
  await user.type(field, ' Z');
  await screen.findByRole('region', { name: 'Unsaved' });
  // Esc inside the form drops the changes, as the bar's button does.
  await user.keyboard('{Escape}');
  expect(field).toHaveValue('Person p99');
  await user.type(field, ' Y');
  await screen.findByRole('region', { name: 'Unsaved' });
  await user.keyboard('{Control>}s{/Control}');
  await waitFor(() =>
    expect(
      calls.find(
        (call) => call.path === 'erp/users/p99' && call.method === 'PATCH',
      )?.json,
    ).toMatchObject({ name: 'Person p99 Y' }),
  );
});

it('shows the Lock button at once in the Account tab of the profile a name opens', async () => {
  // Owner flow of the UI audit 2026-12-13: Users > click a name > profile > tab "Account" > button "Lock account".
  await render('/settings/users/p99?userTab=account');
  const profile = await screen.findByRole(
    'region',
    { name: 'Person p99' },
    LOAD,
  );
  expect(
    await within(profile).findByRole('button', {
      name: enUS.usersRedo.account.lock,
    }),
  ).toBeVisible();
});
