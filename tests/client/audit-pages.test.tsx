import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import AuditEventDetail from '../../client/pages/settings/audit/event-detail.js';
import AuditEventsPage from '../../client/pages/settings/audit/events.js';
import AuditRetentionPage from '../../client/pages/settings/audit/retention.js';
import {
  auditConditionQuery,
  eventsQuery,
  readAuditListState,
} from '../../client/pages/settings/audit/model.js';
import enUS from '../../client/locales/en-US.js';

const namespace = '@nocobase/audit-page-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

const event = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  occurredAt: '2026-11-21T03:04:05.000Z',
  category: 'security',
  actorType: 'user',
  actorId: 'u1',
  actorName: 'Lan',
  actorAccount: 'lan@example.com',
  actorUnitId: 'd1',
  actorUnitName: 'Sales 1',
  actorUnits: [
    { id: 'd1', name: 'Sales 1', primary: true },
    { id: 'd2', name: 'Board', primary: false },
  ],
  apiKeyId: null,
  apiKeyName: null,
  subsystem: 'settings',
  module: 'accounts',
  onBehalfOfId: null,
  onBehalfOfName: null,
  action: 'auth.signIn',
  objectType: 'user',
  objectId: 'u1',
  objectLabel: 'lan',
  changes: null,
  result: 'success',
  reason: null,
  source: 'ui',
  ip: '203.0.113.9',
  userAgent: 'Mozilla/5.0',
  deviceType: 'desktop',
  os: 'Windows 10/11',
  browser: 'Chrome 131.0',
  sessionId: 's1',
  requestId: 'r1',
  importId: null,
  ...overrides,
});

const modules = [
  {
    subsystem: 'settings',
    module: 'accounts',
    title: 'audit.modules.accounts',
  },
  {
    subsystem: 'settings',
    module: 'permissions',
    title: 'audit.modules.permissions',
  },
];

interface Page {
  readonly data: readonly unknown[];
  readonly meta?: Record<string, unknown>;
}
const page = (
  data: readonly unknown[],
  meta: Record<string, unknown> = {},
): Page => ({
  data,
  meta: {
    nextCursor: null,
    prevCursor: null,
    total: data.length,
    totalCapped: false,
    ...meta,
  },
});

function LocationProbe(): ReactElement {
  const location = useLocation();
  return <output data-testid='search'>{location.search}</output>;
}

/** The events page at a URL; `events` answers `GET /api/audit/events` from its query. */
async function renderEvents(
  route: string,
  events: (query: Record<string, string>) => Page | Response,
) {
  const calls: Record<string, string>[] = [];
  // The stat strip counts with one-row reads of the same endpoint; they are kept apart from the list's reads.
  const statCalls: Record<string, string>[] = [];
  // Lookups of people and units (the tree is also read for unit tones when the viewer may read it).
  const lookups: { path: string; query: Record<string, string> }[] = [];
  await renderWithApp(
    <>
      <Routes>
        <Route path='/settings/audit/events' element={<AuditEventsPage />}>
          <Route path=':eventId' element={<AuditEventDetail />} />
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
        if (call.path === 'authorization/permissions')
          return { data: { unrestricted: true, permissions: [] } };
        if (call.path.startsWith('me/tableSettings/')) return { data: null };
        if (call.path === 'audit/modules') return { data: modules };
        if (
          call.path.startsWith('audit/options/') ||
          call.path === 'erp/users' ||
          call.path === 'org/units'
        )
          lookups.push({
            path: call.path,
            query: (call.query ?? {}) as Record<string, string>,
          });
        if (call.path === 'audit/options/people')
          return { data: [{ id: 'u9', name: 'Minh' }] };
        if (call.path === 'audit/options/units')
          return {
            data: [{ id: 'd1', name: 'Phòng Kế toán', parentId: null }],
          };
        if (call.path.startsWith('audit/events/'))
          return { data: event(call.path.split('/').at(-1)!) };
        if (call.path === 'audit/events') {
          const query = (call.query ?? {}) as Record<string, string>;
          (query.pageSize === '1' ? statCalls : calls).push(query);
          return events(query);
        }
        return { data: null };
      }),
    },
  );
  const table = await screen.findByRole('table');
  return { calls, statCalls, lookups, table };
}

const headers = (table: HTMLElement) =>
  within(table)
    .getAllByRole('columnheader')
    .map((cell) => cell.textContent);
const search = () =>
  new URLSearchParams(screen.getByTestId('search').textContent ?? '');

afterEach(() => vi.unstubAllGlobals());

describe('audit trail', () => {
  it('shows who did what, where and with what result, and opens the action details', async () => {
    const user = userEvent.setup();
    const { table } = await renderEvents('/settings/audit/events', () =>
      page([
        event('e1'),
        event('e2', {
          category: 'admin',
          subsystem: 'settings',
          module: 'permissions',
          action: 'permission.roleDelete',
          objectType: 'role',
          objectId: '398857502457858',
          objectLabel: null,
          result: 'denied',
        }),
        event('e3', { action: 'brandNew.thing', result: 'error' }),
      ]),
    );
    await within(table).findByText('Delete role');
    // Device, source and action type are in "Column settings" but hidden until shown (audit.md, "Bảng").
    expect(headers(table)).toEqual([
      'Time',
      'Performed by',
      'Unit',
      'Module',
      'Action',
      'Object',
      'Result',
      'IP',
      '',
    ]);
    // Two lines: the name, then the account; the units at the time are chips of their own column, the primary first
    // and "+1" for the other.
    expect(within(table).getAllByText('Lan')[0]).toBeInTheDocument();
    expect(
      within(table).getAllByText('lan@example.com')[0],
    ).toBeInTheDocument();
    const units = within(table).getAllByRole('group', { name: 'Unit' })[0];
    expect(units.querySelector('[data-slot=tone-chip]')).toHaveTextContent(
      'Sales 1',
    );
    expect(
      within(units).getByRole('button', { name: /1 more/u }),
    ).toBeInTheDocument();
    // A person is a round avatar in the tone of their id; the action a square tile in its type's tone.
    expect(table.querySelector('[data-slot=avatar][data-tone]')).not.toBeNull();
    expect(
      table.querySelector('[data-slot=icon-tile][data-tone=violet]'),
    ).not.toBeNull();
    // The module, then its subsystem under it.
    const place = within(table).getAllByText('Accounts and sign-in')[0];
    expect(place.nextSibling).toHaveTextContent('System settings');
    // An object without a recorded name never shows its internal id.
    expect(within(table).getByText('No name recorded')).toBeInTheDocument();
    expect(within(table).queryByText('398857502457858')).toBeNull();
    // A code without a name shows as itself, marked, so the missing translation is seen.
    expect(within(table).getByText('brandNew.thing')).toBeInTheDocument();
    expect(within(table).getByText('no name yet')).toBeInTheDocument();
    // Success is plain text; a refusal and an error take labels of their own colours.
    for (const node of within(table).getAllByText('Succeeded'))
      expect(node.closest('[data-slot=badge]')).toBeNull();
    expect(
      within(table).getByText('Denied').closest('[data-slot=badge]'),
    ).not.toBeNull();
    expect(
      within(table).getByText('Failed').closest('[data-slot=badge]'),
    ).not.toBeNull();
    // No sort menu beside a header: the header itself sorts.
    expect(
      within(table).queryByRole('button', { name: /sort menu/iu }),
    ).toBeNull();

    await user.click(within(table).getAllByText('Sign in')[0]);
    const drawer = await screen.findByRole('dialog', {
      name: 'Action details',
    });
    expect(await within(drawer).findByText('Board')).toBeInTheDocument();
    expect(within(drawer).getByText('(primary)')).toBeInTheDocument();
    // Technical information is folded, with the IP and User-Agent caveat inside it.
    expect(within(drawer).queryByText('Mozilla/5.0')).toBeNull();
    await user.click(
      within(drawer).getByRole('button', { name: 'Technical information' }),
    );
    expect(await within(drawer).findByText('Mozilla/5.0')).toBeVisible();
    expect(within(drawer).getByText('s1')).toBeInTheDocument();
    expect(
      within(drawer).getByText(/treat these as a trail/u),
    ).toBeInTheDocument();
    expect(
      within(drawer).getByText('Other actions in this session').closest('a'),
    ).toHaveAttribute('href', '/settings/audit/events?sessionId=s1');
    expect(
      within(drawer).getByText('Other actions on this object').closest('a'),
    ).toHaveAttribute(
      'href',
      '/settings/audit/events?objectType=user&objectId=u1',
    );
  });

  it('scopes the list by subsystem or module, and hides the Module column once a module is chosen', async () => {
    const user = userEvent.setup();
    const { calls, table } = await renderEvents('/settings/audit/events', () =>
      page([event('e1')]),
    );
    await within(table).findAllByText('Sign in');
    await user.click(
      screen.getByRole('combobox', { name: 'Subsystem / module' }),
    );
    await user.click(
      await screen.findByRole('option', { name: 'System settings' }),
    );
    await waitFor(() => expect(calls.at(-1)?.subsystem).toBe('settings'));
    expect(headers(table)).toContain('Module');

    await user.click(
      screen.getByRole('combobox', {
        name: 'Subsystem / module: System settings',
      }),
    );
    await user.click(
      await screen.findByRole('option', { name: 'Permissions' }),
    );
    await waitFor(() => expect(calls.at(-1)?.module).toBe('permissions'));
    expect(calls.at(-1)?.subsystem).toBeUndefined();
    await waitFor(() => expect(headers(table)).not.toContain('Module'));
    expect(
      screen.getByRole('combobox', {
        name: 'Subsystem / module: System settings › Permissions',
      }),
    ).toBeInTheDocument();
    expect(search().get('module')).toBe('permissions');
  });

  it('sends every filter, the search and the sort from the URL', async () => {
    const filter = JSON.stringify([
      {
        field: 'occurredAt',
        op: 'between',
        value: ['2026-11-01', '2026-11-02'],
      },
      { field: 'actorIds', op: 'in', value: ['u1', 'u2'] },
      { field: 'unitIds', op: 'in', value: ['d1'], descendants: false },
      { field: 'actions', op: 'in', value: ['permission.roleDelete'] },
      { field: 'categories', op: 'in', value: ['admin', 'security'] },
      { field: 'result', op: 'in', value: ['denied', 'error'] },
      { field: 'source', op: 'in', value: ['ui'] },
      { field: 'ip', op: 'eq', value: '10.0.0.1' },
      // Not an operator the audit trail takes: dropped, never sent.
      { field: 'ip', op: 'contains', value: '10.' },
    ]);
    const { calls } = await renderEvents(
      `/settings/audit/events?${new URLSearchParams({
        filter,
        q: 'lan',
        module: 'permissions',
        preset: 'denied',
        sort: 'actor',
        order: 'asc',
      })}`,
      () => page([event('e1')]),
    );
    const query = calls.at(-1)!;
    expect(new Date(query.from).getDate()).toBe(1);
    expect(new Date(query.from).getHours()).toBe(0);
    expect(new Date(query.to).getDate()).toBe(2);
    expect(new Date(query.to).getHours()).toBe(23);
    expect({ ...query, from: undefined, to: undefined }).toEqual({
      pageSize: '50',
      module: 'permissions',
      preset: 'denied',
      q: 'lan',
      actorIds: 'u1,u2',
      unitIds: 'd1',
      unitDescendants: 'false',
      actions: 'permission.roleDelete',
      categories: 'admin,security',
      results: 'denied,error',
      sources: 'ui',
      ip: '10.0.0.1',
      sort: 'actor',
      order: 'asc',
      from: undefined,
      to: undefined,
    });
  });

  it('toggles one stat tile at a time and sorts from the headers', async () => {
    const user = userEvent.setup();
    const { calls, table } = await renderEvents('/settings/audit/events', () =>
      page([event('e1')]),
    );
    await within(table).findAllByText('Sign in');
    const tile = (name: RegExp) => screen.getByRole('button', { name });
    await user.click(tile(/^Failed sign-ins/u));
    await waitFor(() => expect(calls.at(-1)?.preset).toBe('failedSignIn'));
    expect(tile(/^Failed sign-ins/u)).toHaveAttribute('aria-pressed', 'true');
    await user.click(tile(/^Access denied/u));
    await waitFor(() => expect(calls.at(-1)?.preset).toBe('denied'));
    expect(tile(/^Failed sign-ins/u)).toHaveAttribute('aria-pressed', 'false');
    // "Errors" is the result filter; it replaces the refusal shortcut, since the server reads one or the other.
    await user.click(tile(/^Errors/u));
    await waitFor(() => expect(calls.at(-1)?.results).toBe('error'));
    expect(calls.at(-1)?.preset).toBeUndefined();
    expect(tile(/^Access denied/u)).toHaveAttribute('aria-pressed', 'false');
    await user.click(tile(/^Errors/u));
    await waitFor(() => expect(calls.at(-1)?.results).toBeUndefined());

    await user.click(
      within(table).getByRole('button', { name: /Performed by/u }),
    );
    await waitFor(() =>
      expect(calls.at(-1)).toMatchObject({ sort: 'actor', order: 'asc' }),
    );
    // Newest first is the default; the time header turns it to oldest first, and back.
    await user.click(within(table).getByRole('button', { name: /^Time/u }));
    await waitFor(() =>
      expect(calls.at(-1)).toMatchObject({ sort: 'time', order: 'asc' }),
    );
    await user.click(within(table).getByRole('button', { name: /^Time/u }));
    await waitFor(() => expect(calls.at(-1)?.sort).toBeUndefined());
  });

  it('counts today, failed sign-ins, refusals and errors from the list endpoint, within the scope and range', async () => {
    const user = userEvent.setup();
    const { statCalls, calls } = await renderEvents(
      '/settings/audit/events?module=accounts',
      (query) =>
        query.pageSize !== '1'
          ? page([event('e1')])
          : query.preset === 'failedSignIn'
            ? page([], { total: 1000, totalCapped: true })
            : query.preset === 'denied'
              ? page([], { total: 7 })
              : query.results === 'error'
                ? page([], { total: 0 })
                : page([], { total: 42 }),
    );
    const strip = screen.getByRole('group', { name: 'Audit summary' });
    await waitFor(() =>
      expect(
        within(strip).getByRole('button', { name: /^Today/u }),
      ).toHaveTextContent('42'),
    );
    // A capped count says so rather than passing 1,000 off as exact.
    expect(
      within(strip).getByRole('button', { name: /^Failed sign-ins/u }),
    ).toHaveTextContent('1,000+');
    expect(
      within(strip).getByRole('button', { name: /^Access denied/u }),
    ).toHaveTextContent('7');
    expect(
      within(strip).getByRole('button', { name: /^Errors/u }),
    ).toHaveTextContent('Everything still kept');
    // Each count is one row of the same endpoint, in the chosen module; "Today" from local midnight.
    expect(statCalls.every((query) => query.module === 'accounts')).toBe(true);
    const today = statCalls.find((query) => !query.preset && !query.results)!;
    expect(new Date(today.from).getHours()).toBe(0);
    expect(new Date(today.from).getDate()).toBe(new Date().getDate());

    // "Today" filters the list to today, and pressing it again clears that.
    await user.click(within(strip).getByRole('button', { name: /^Today/u }));
    await waitFor(() =>
      expect(JSON.parse(search().get('filter') ?? '[]')).toEqual([
        { field: 'occurredAt', op: 'period', value: 'today' },
      ]),
    );
    expect(new Date(calls.at(-1)!.from).getHours()).toBe(0);
    // Within a range, the other figures count in it.
    await waitFor(() =>
      expect(
        within(strip).getByRole('button', { name: /^Errors/u }),
      ).toHaveTextContent('In the chosen time range'),
    );
    await user.click(within(strip).getByRole('button', { name: /^Today/u }));
    await waitFor(() => expect(search().get('filter')).toBeNull());
  });

  it('offers "Me" in "Performed by", sent as @me', async () => {
    const user = userEvent.setup();
    const { calls, table } = await renderEvents('/settings/audit/events', () =>
      page([event('e1')]),
    );
    await within(table).findAllByText('Sign in');
    await user.click(screen.getByRole('combobox', { name: 'Performed by' }));
    await user.click(await screen.findByRole('option', { name: 'Me' }));
    await waitFor(() => expect(calls.at(-1)?.actorIds).toBe('@me'));
  });

  it("picks a person through the audit's own lookup, searching on the server", async () => {
    const user = userEvent.setup();
    const { calls, lookups, table } = await renderEvents(
      '/settings/audit/events',
      () => page([event('e1')]),
    );
    await within(table).findAllByText('Sign in');
    await user.click(screen.getByRole('combobox', { name: 'Performed by' }));
    await user.type(
      await screen.findByRole('combobox', { name: 'Search Performed by' }),
      'minh',
    );
    await waitFor(() =>
      expect(lookups).toContainEqual({
        path: 'audit/options/people',
        query: { search: 'minh' },
      }),
    );
    await user.click(await screen.findByRole('option', { name: 'Minh' }));
    await waitFor(() => expect(calls.at(-1)?.actorIds).toBe('u9'));
    // The Users list is never asked: a viewer with only the audit permission may not read it.
    expect(lookups.map((call) => call.path)).not.toContain('erp/users');
  });

  it('explains an empty trail, and an empty filter with a way to clear it', async () => {
    const user = userEvent.setup();
    await renderEvents('/settings/audit/events?preset=denied', () => page([]));
    expect(
      await screen.findByText('Nothing matches these filters'),
    ).toBeInTheDocument();
    const empty = screen
      .getByText('Nothing matches these filters')
      .closest<HTMLElement>('[data-variant=filtered]')!;
    await user.click(
      within(empty).getByRole('button', { name: 'Clear filters' }),
    );
    expect(await screen.findByText('Nothing recorded yet')).toBeInTheDocument();
    expect(search().get('preset')).toBeNull();
  });

  it('pages with the server cursors: next, previous and last', async () => {
    const user = userEvent.setup();
    const { calls, table } = await renderEvents(
      '/settings/audit/events',
      (query) =>
        query.direction === 'last'
          ? page([event('e9', { action: 'auth.signOut' })], {
              prevCursor: 'p9',
              total: 120,
            })
          : query.cursor === 'n1'
            ? page([event('e2', { action: 'auth.passwordChange' })], {
                nextCursor: 'n2',
                prevCursor: 'p2',
                total: 120,
              })
            : page([event('e1')], { nextCursor: 'n1', total: 120 }),
    );
    await within(table).findAllByText('Sign in');
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
    expect(screen.getByText('120 rows')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Go to previous page' }),
    ).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Go to next page' }));
    await within(table).findByText('Change password');
    expect(calls.at(-1)).toMatchObject({ cursor: 'n1', direction: 'next' });
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();

    // Back to the first page reads it again, without a cursor.
    await user.click(
      screen.getByRole('button', { name: 'Go to previous page' }),
    );
    await within(table).findAllByText('Sign in');
    expect(calls.at(-1)?.cursor).toBeUndefined();
    expect(search().get('page')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Go to last page' }));
    await within(table).findByText('Sign out');
    expect(calls.at(-1)).toMatchObject({ direction: 'last' });
    expect(calls.at(-1)?.cursor).toBeUndefined();
    expect(screen.getByText('Page 3 of 3')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Go to next page' }),
    ).toBeDisabled();
  });

  it('says "More than 1,000 rows" and turns off the last page when the count is capped', async () => {
    const { table } = await renderEvents('/settings/audit/events', () =>
      page([event('e1')], { nextCursor: 'n1', total: 1000, totalCapped: true }),
    );
    await within(table).findAllByText('Sign in');
    expect(screen.getByText('More than 1,000 rows')).toBeInTheDocument();
    expect(screen.getByText('Page 1')).toBeInTheDocument();
    const last = screen.getByRole('button', { name: 'Go to last page' });
    expect(last).toBeDisabled();
    expect(last).toHaveAccessibleDescription(
      'Choose a shorter time range to reach the last page.',
    );
    expect(
      screen.getByRole('button', { name: 'Go to next page' }),
    ).toBeEnabled();
  });

  it('goes back to the first page when the server refuses a cursor of another filter', async () => {
    const { calls } = await renderEvents(
      '/settings/audit/events?page=3&cursor=stale&direction=next',
      (query) =>
        query.cursor === 'stale'
          ? Response.json(
              {
                error: {
                  status: 'INVALID_ARGUMENT',
                  reason: 'AUDIT_CURSOR_MISMATCH',
                  message: 'Cursor of another query',
                },
              },
              { status: 400 },
            )
          : page([event('e1')]),
    );
    await waitFor(() => expect(calls.at(-1)?.cursor).toBeUndefined());
    expect(calls[0]?.cursor).toBe('stale');
    await waitFor(() => expect(search().get('page')).toBeNull());
  });

  it('puts "Subsystem / module" first in the phone filter sheet', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const user = userEvent.setup();
    await renderWithApp(
      <Routes>
        <Route path='/settings/audit/events' element={<AuditEventsPage />} />
      </Routes>,
      {
        route: '/settings/audit/events',
        namespace,
        namespaces,
        services,
        fetch: answerApi((call) => {
          if (call.path === 'authorization/permissions')
            return { data: { unrestricted: true, permissions: [] } };
          if (call.path === 'audit/modules') return { data: modules };
          if (call.path.startsWith('me/tableSettings/')) return { data: null };
          return page([event('e1')]);
        }),
      },
    );
    await screen.findAllByText('Sign in');
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    const sheet = await screen.findByRole('dialog', { name: 'Filters' });
    const labels = [
      ...sheet.querySelectorAll('[data-slot=data-table-filter] > span'),
    ].map((node) => node.textContent);
    // The shortcuts are the stat tiles above the list now, so the sheet holds the filters alone.
    expect(labels).toEqual(['Subsystem / module']);
    expect(
      within(sheet).getByRole('combobox', { name: 'Subsystem / module' }),
    ).toBeInTheDocument();
  });
});

it('turns the list state into the API query', () => {
  const state = readAuditListState(
    new URLSearchParams({
      subsystem: 'settings',
      sessionId: 's1',
      pageSize: '20',
      page: '2',
      cursor: 'abc',
      direction: 'prev',
    }),
  );
  const query = eventsQuery(
    state,
    auditConditionQuery([
      { field: 'actions', op: 'in', value: ['a', 'b'] },
      { field: 'actions', op: 'in', value: ['b', 'c'] },
      { field: 'occurredAt', op: 'gte', value: '2026-11-01T00:00:00.000Z' },
      { field: 'occurredAt', op: 'gte', value: '2026-11-05T00:00:00.000Z' },
    ]),
    '',
  );
  expect(Object.fromEntries(query)).toEqual({
    pageSize: '20',
    subsystem: 'settings',
    sessionId: 's1',
    // Two conditions on one field must both hold: lists intersect, ranges narrow.
    actions: 'b',
    from: '2026-11-05T00:00:00.000Z',
    cursor: 'abc',
    direction: 'prev',
  });
  // A cursor without its page is stale: the list reads its first page.
  expect(
    readAuditListState(
      new URLSearchParams({ cursor: 'abc', direction: 'next' }),
    ).position,
  ).toEqual({ page: 1 });
});

const retention = [
  { category: 'data', days: null, updatedById: null, updatedAt: null },
  { category: 'export', days: null, updatedById: null, updatedAt: null },
  { category: 'security', days: 365, updatedById: null, updatedAt: null },
  { category: 'admin', days: null, updatedById: null, updatedAt: null },
];

it('sets a retention in days and sends absolute values', async () => {
  const user = userEvent.setup();
  const writes: unknown[] = [];
  await renderWithApp(
    <Routes>
      <Route
        path='/settings/audit/retention'
        element={<AuditRetentionPage />}
      />
    </Routes>,
    {
      route: '/settings/audit/retention',
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        if (call.path === 'authorization/permissions')
          return { data: { unrestricted: true, permissions: [] } };
        if (call.method === 'PUT') {
          writes.push(call.json);
          return new Response(null, { status: 204 });
        }
        return { data: retention };
      }),
    },
  );
  const save = await screen.findByRole('button', { name: 'Save' });
  expect(save).toBeDisabled();
  expect(screen.getByText(/Ask your accountant/u)).toBeInTheDocument();
  await user.click(screen.getByRole('combobox', { name: 'Retention of Data' }));
  await user.click(
    await screen.findByRole('option', { name: 'For a number of days' }),
  );
  const days = screen.getByRole('spinbutton', { name: 'Days to keep Data' });
  await user.type(days, '0');
  expect(screen.getByText(/from 1 to 36500/u)).toHaveAttribute('role', 'alert');
  expect(save).toBeDisabled();
  await user.clear(days);
  await user.type(days, '3650');
  await waitFor(() => expect(save).toBeEnabled());
  await user.click(save);
  await waitFor(() =>
    expect(writes).toEqual([
      { data: 3650, export: null, security: 365, admin: null },
    ]),
  );
});

it('shows retention read-only without the update permission', async () => {
  await renderWithApp(
    <Routes>
      <Route
        path='/settings/audit/retention'
        element={<AuditRetentionPage />}
      />
    </Routes>,
    {
      route: '/settings/audit/retention',
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) =>
        call.path === 'authorization/permissions'
          ? {
              data: {
                unrestricted: false,
                permissions: [
                  {
                    resource: { type: 'settings', id: 'audit.retention' },
                    actions: [{ action: 'read' }],
                  },
                ],
              },
            }
          : { data: retention },
      ),
    },
  );
  await screen.findByText('365 days');
  expect(screen.getAllByText('Indefinitely')).toHaveLength(3);
  expect(
    screen.queryByRole('button', { name: 'Save' }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
});
