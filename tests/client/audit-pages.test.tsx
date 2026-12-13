import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { addFilter, chipTexts, openChip } from './filter-chips.js';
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
    const { table, lookups } = await renderEvents(
      '/settings/audit/events',
      () =>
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
    await within(table).findByText(/^Delete role$/iu);
    // One sentence per row, and the time at the right; person, unit, module, action, object, device, source and type
    // are in "Column settings" but hidden until shown (docs/design/soat-phien-truoc-lam.md).
    expect(headers(table)).toEqual(['What happened', 'Time']);
    expect(within(table).getAllByText('Lan')[0]).toBeInTheDocument();
    // A person is a round avatar in the tone of their id; the action a square tile in its type's tone.
    expect(table.querySelector('[data-slot=avatar][data-tone]')).toBeNull();
    expect(
      table.querySelector('[data-slot=icon-tile][data-tone=violet]'),
    ).not.toBeNull();
    // Density rule (owner 2026-12-13): a row is one line. The module and its subsystem moved from a muted line under the
    // sentence to the row's tooltip (and the hidden Module column), so the row is no longer two lines tall.
    expect(
      within(table).queryByText('Accounts and sign-in › System settings'),
    ).toBeNull();
    expect(
      table.querySelector('[title*="Accounts and sign-in › System settings"]'),
    ).not.toBeNull();
    // An object without a recorded name never shows its internal id.
    expect(within(table).queryByText('398857502457858')).toBeNull();
    // A code without a name shows as itself, marked, so the missing translation is seen.
    expect(within(table).getByText('brandNew.thing')).toBeInTheDocument();
    expect(within(table).getByText('no name yet')).toBeInTheDocument();
    // The Result and IP columns are hidden until asked for: a success says nothing, so only a refusal and an error show,
    // as a label of their own colour beside the action (docs/design/soat-phien-truoc-lam.md).
    expect(within(table).queryByText('Succeeded')).toBeNull();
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

    // The unit tree answers last and redraws the cells with their tones; a click during that redraw lands on a cell
    // already replaced, so let it arrive first.
    await waitFor(() =>
      expect(lookups.map((call) => call.path)).toContain('org/units'),
    );
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    await user.click(within(table).getAllByText(/^Sign in$/iu)[0]);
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

  it('shows changes first: routine sign-ins are left out until "All" is chosen, and any search shows every row', async () => {
    const user = userEvent.setup();
    const { calls } = await renderEvents('/settings/audit/events', () =>
      page([event('e1')]),
    );
    await waitFor(() => expect(calls.at(-1)?.hideRoutine).toBe('true'));
    await user.click(screen.getByText('All', { exact: true }));
    await waitFor(() => expect(calls.at(-1)?.hideRoutine).toBeUndefined());
    expect(search().get('view')).toBe('all');
    await user.click(screen.getByText('Changes', { exact: true }));
    await waitFor(() => expect(calls.at(-1)?.hideRoutine).toBe('true'));
  });

  it('scopes the list by subsystem or module, and hides the Module column once a module is chosen', async () => {
    const user = userEvent.setup();
    const { calls, table } = await renderEvents('/settings/audit/events', () =>
      page([event('e1')]),
    );
    await within(table).findAllByText(/^Sign in$/iu);
    // "Subsystem / module" is a field of the Filter menu now, and still the URL's `subsystem` or `module`.
    const editor = await addFilter('Subsystem / module', user);
    await user.click(
      within(editor).getByRole('option', { name: 'System settings' }),
    );
    await waitFor(() => expect(calls.at(-1)?.subsystem).toBe('settings'));
    expect(search().get('subsystem')).toBe('settings');
    expect(search().get('filter')).toBeNull();

    // One at a time: a module replaces the subsystem.
    await user.click(within(editor).getByRole('option', { name: 'Roles' }));
    await waitFor(() => expect(calls.at(-1)?.module).toBe('permissions'));
    expect(calls.at(-1)?.subsystem).toBeUndefined();
    expect(search().get('module')).toBe('permissions');
    await user.keyboard('{Escape}');
    // The condition is a chip; the button carries no count.
    expect(chipTexts()).toEqual(['Subsystem / module System settings › Roles']);
    expect(screen.getByRole('button', { name: 'Filter' })).toBeVisible();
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

  it('keeps the order of the values while ticking them, and puts the ticked ones first when the chip opens again', async () => {
    const user = userEvent.setup();
    const { table } = await renderEvents('/settings/audit/events', () =>
      page([event('e1')]),
    );
    await within(table).findAllByText(/^Sign in$/iu);
    const names = (editor: HTMLElement) =>
      within(editor)
        .getAllByRole('option')
        .map((option) => option.textContent?.trim());
    const editor = await addFilter('Result', user);
    const before = names(editor);
    const last = before.at(-1)!;
    // A tick never moves the row under the pointer (operate.mjs, steps 4 and 5).
    await user.click(within(editor).getByRole('option', { name: last }));
    expect(names(editor)).toEqual(before);
    await user.click(within(editor).getByRole('button', { name: 'Done' }));
    const again = await openChip(/Result/u, user);
    expect(names(again)[0]).toBe(last);
  });

  it('filters by result as a condition, removes it from its chip and sorts from the headers', async () => {
    const user = userEvent.setup();
    const { calls, table } = await renderEvents('/settings/audit/events', () =>
      page([event('e1')]),
    );
    await within(table).findAllByText(/^Sign in$/iu);
    // No ready-made filters any more (owner, 2026-11-22): "Failed" is the result condition, like any other.
    const editor = await addFilter('Result', user);
    expect(within(editor).queryAllByRole('checkbox')).toHaveLength(0);
    await user.click(within(editor).getByRole('option', { name: 'Failed' }));
    await waitFor(() => expect(calls.at(-1)?.results).toBe('error'));
    await user.click(within(editor).getByRole('option', { name: 'Denied' }));
    await waitFor(() => expect(calls.at(-1)?.results).toBe('error,denied'));
    expect(calls.at(-1)?.preset).toBeUndefined();
    expect(search().get('preset')).toBeNull();
    await user.click(within(editor).getByRole('button', { name: 'Done' }));
    expect(chipTexts()).toEqual(['Result Failed, Denied']);
    await user.click(
      screen.getByRole('button', {
        name: 'Remove filter: Result: Failed, Denied',
      }),
    );
    await waitFor(() => expect(calls.at(-1)?.results).toBeUndefined());
    // With no condition the chip row is gone.
    expect(screen.queryByRole('list', { name: 'Filters in use' })).toBeNull();

    // Newest first is the default; the time header turns it to oldest first, and back.
    await user.click(within(table).getByRole('button', { name: /^Time/u }));
    await waitFor(() =>
      expect(calls.at(-1)).toMatchObject({ sort: 'time', order: 'asc' }),
    );
    await user.click(within(table).getByRole('button', { name: /^Time/u }));
    await waitFor(() => expect(calls.at(-1)?.sort).toBeUndefined());
  });

  it('shows no figure tiles and asks for no counts; an old preset link becomes its conditions', async () => {
    const { statCalls, calls } = await renderEvents(
      '/settings/audit/events?module=accounts&preset=failedSignIn',
      () => page([event('e1')]),
    );
    await waitFor(() =>
      expect(calls.at(-1)).toMatchObject({
        results: 'denied',
        actions: 'auth.signIn',
        module: 'accounts',
      }),
    );
    expect(calls.at(-1)?.preset).toBeUndefined();
    // The link is rewritten in place: the conditions on `filter`, no `preset`.
    await waitFor(() => expect(search().get('preset')).toBeNull());
    expect(JSON.parse(search().get('filter')!)).toEqual([
      { field: 'actions', op: 'in', value: ['auth.signIn'] },
      { field: 'result', op: 'in', value: ['denied'] },
    ]);
    // A working page has no figures (docs/design/table.md, "Số liệu trên trang danh sách").
    expect(document.querySelector('[data-slot="stat-strip"]')).toBeNull();
    expect(statCalls).toHaveLength(0);
    expect(chipTexts()).toEqual([
      'Subsystem / module System settings › Accounts and sign-in',
      'Action Sign in',
      'Result Denied',
    ]);
  });

  it('offers "Me" in "Performed by", sent as @me', async () => {
    const user = userEvent.setup();
    const { calls, table } = await renderEvents('/settings/audit/events', () =>
      page([event('e1')]),
    );
    await within(table).findAllByText(/^Sign in$/iu);
    const editor = await addFilter('Performed by', user);
    // "Me" leads the people.
    await user.click(await within(editor).findByRole('option', { name: 'Me' }));
    await waitFor(() => expect(calls.at(-1)?.actorIds).toBe('@me'));
  });

  it("picks a person through the audit's own lookup, searching on the server", async () => {
    const user = userEvent.setup();
    const { calls, lookups, table } = await renderEvents(
      '/settings/audit/events',
      () => page([event('e1')]),
    );
    await within(table).findAllByText(/^Sign in$/iu);
    const editor = await addFilter('Performed by', user);
    await user.type(
      // The search box of the people list, first in the editor.
      within(editor).getByRole('combobox'),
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
    await renderEvents(
      `/settings/audit/events?filter=${encodeURIComponent(
        JSON.stringify([{ field: 'result', op: 'in', value: ['denied'] }]),
      )}`,
      () => page([]),
    );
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
    expect(search().get('filter')).toBeNull();
    // One way to clear on the page while filtered: the chips' "Clear filters" and the empty state's own, never a
    // third on the toolbar (owner's screenshot, 2026-11-22); no table heads over the empty state.
    expect(screen.queryByRole('table')).toBeNull();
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
            ? // A page with a cursor counts nothing (perf-database.md 6): the list keeps the first page's total.
              page([event('e2', { action: 'auth.passwordChange' })], {
                nextCursor: 'n2',
                prevCursor: 'p2',
                total: undefined,
                totalCapped: undefined,
              })
            : page([event('e1')], { nextCursor: 'n1', total: 120 }),
    );
    await within(table).findAllByText(/^Sign in$/iu);
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
    // No number of rows in the foot (table.md, 2026-11-22).
    expect(screen.queryByText('120 rows')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Go to previous page' }),
    ).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Go to next page' }));
    await within(table).findByText(/^Change password$/iu);
    expect(calls.at(-1)).toMatchObject({ cursor: 'n1', direction: 'next' });
    // The total is kept, so the second page asks for no count.
    expect(calls.at(-1)?.count).toBeUndefined();
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();

    // Back to the first page reads it again, without a cursor.
    await user.click(
      screen.getByRole('button', { name: 'Go to previous page' }),
    );
    await within(table).findAllByText(/^Sign in$/iu);
    expect(calls.at(-1)?.cursor).toBeUndefined();
    expect(search().get('page')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Go to last page' }));
    await within(table).findByText(/^Sign out$/iu);
    // The last page has no cursor, which the server would count; the list already knows the total.
    expect(calls.at(-1)).toMatchObject({ direction: 'last', count: 'false' });
    expect(calls.at(-1)?.cursor).toBeUndefined();
    expect(screen.getByText('Page 3 of 3')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Go to next page' }),
    ).toBeDisabled();
  });

  it('asks for the count once when a link opens on a later page', async () => {
    const { calls, table } = await renderEvents(
      '/settings/audit/events?page=2&cursor=n1&direction=next',
      (query) =>
        page([event('e2', { action: 'auth.passwordChange' })], {
          nextCursor: 'n2',
          prevCursor: 'p2',
          ...(query.count === 'true'
            ? { total: 120 }
            : { total: undefined, totalCapped: undefined }),
        }),
    );
    await within(table).findByText(/^Change password$/iu);
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
    const reads = calls.filter((call) => call.cursor === 'n1');
    // One read, which counted: the total arriving does not send the request again without it.
    expect(reads).toHaveLength(1);
    expect(reads[0]).toMatchObject({ count: 'true' });
  });

  it('counts again when a later page shows the kept total is out of date', async () => {
    const user = userEvent.setup();
    // 60 events when the first page counts, 130 by the second; a page of 50 rows has more after it.
    const rows = (prefix: string, count: number) =>
      Array.from({ length: count }, (_, index) => event(`${prefix}${index}`));
    const { calls, table } = await renderEvents(
      '/settings/audit/events',
      (query) =>
        query.cursor === 'n1'
          ? page(rows('b', 50), {
              nextCursor: 'n2',
              prevCursor: 'p2',
              ...(query.count === 'true'
                ? { total: 130 }
                : { total: undefined, totalCapped: undefined }),
            })
          : page(rows('a', 50), { nextCursor: 'n1', total: 60 }),
    );
    await within(table).findAllByText(/^Sign in$/iu);
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Go to next page' }));
    expect(await screen.findByText('Page 2 of 3')).toBeInTheDocument();
    expect(
      calls.filter((call) => call.cursor === 'n1').map((call) => call.count),
    ).toEqual([undefined, 'true']);
  });

  it('reads "Page N" alone and turns off the last page when the count is capped, without a count or a hint', async () => {
    const { table } = await renderEvents('/settings/audit/events', () =>
      page([event('e1')], { nextCursor: 'n1', total: 1000, totalCapped: true }),
    );
    await within(table).findAllByText(/^Sign in$/iu);
    expect(screen.queryByText(/More than/u)).toBeNull();
    expect(screen.getByText('Page 1')).toBeInTheDocument();
    const last = screen.getByRole('button', { name: 'Go to last page' });
    expect(last).toBeDisabled();
    expect(last).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByText(/shorter time range/u)).toBeNull();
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

  it('adds a filter the same way on a phone, from the field list, with nothing else on the toolbar', async () => {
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
    await screen.findAllByText(/^Sign in$/iu);
    await user.click(screen.getByRole('button', { name: 'Filter' }));
    const fields = await screen.findByRole('dialog', { name: 'Add a filter' });
    // "Subsystem / module" leads the fields, then time and the person.
    const options = within(fields)
      .getAllByRole('option')
      .map((node) => node.textContent);
    expect(options.slice(0, 3)).toEqual([
      'Subsystem / module',
      'Time range',
      'Performed by',
    ]);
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
