import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import { resolveAppClientContributions } from '@nocobase/app-client/plugins';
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
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { addFilter, chipTexts } from './filter-chips.js';
import NotificationChannelsPage from '../../client/pages/settings/notifications/channels.js';
import NotificationHistoryPage from '../../client/pages/settings/notifications/history.js';
import NotificationLogDrawer from '../../client/pages/settings/notifications/log-drawer.js';
import {
  checkContent,
  sampleText,
  segmentsOf,
  sourceOf,
  type Channel,
  type HistoryEntry,
  type NotificationLog,
  type Scenario,
  type ScenarioContent,
} from '../../client/pages/settings/notifications/model.js';
import NotificationTypeDrawer from '../../client/pages/settings/notifications/type-drawer.js';
import NotificationTypesPage from '../../client/pages/settings/notifications/types.js';
import { createApplicationRoutes } from '../../client/routes.ts';
import { renderRouteTree } from '../../client/routing/route-tree.tsx';
import enUS from '../../client/locales/en-US.js';
import packageMetadata from '../../package.json' with { type: 'json' };

/**
 * System settings › Thông báo (docs/design/notification-settings.md), against answered `/api/notificationSettings/*`
 * and `/api/notifications/logs` responses shaped like the live routes (server/routes/notification-settings.ts, the
 * plugin's NotificationLogDetails).
 */
const LOAD = { timeout: 10_000 };
const copy = enUS.notificationSettings;
const namespace = '@nocobase/notification-settings-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );
const KEY = /^\d{13}\.[0-9a-f-]{36}$/u;

const on = (required = false) => ({
  supported: true,
  required,
  enabled: true,
  overridden: false,
  effective: true,
});
const unsupported = {
  supported: false,
  required: false,
  enabled: false,
  overridden: false,
  effective: false,
};
const pushOff = {
  supported: true,
  required: false,
  enabled: true,
  overridden: false,
  effective: false,
};
const scenario = (
  id: string,
  group: Scenario['group'],
  name: string,
  channels: Scenario['channels'],
  content: Partial<Scenario['content']> = {},
): Scenario => ({
  id,
  group,
  category: group === 'approval' ? 'Approvals' : group,
  name,
  trigger: `When ${name}`,
  recipients: `Recipients of ${name}`,
  channels,
  content: {
    editable: true,
    customized: false,
    updatedAt: null,
    updatedBy: null,
    ...content,
  },
});
const ASSIGNED = 'erp2.approval.assigned';
const QUEUED = 'erp2.assignment.queued';
const INVITATION = 'users.invitation';
const scenarios = (): Scenario[] => [
  scenario(ASSIGNED, 'approval', 'New approval task', {
    inbox: on(),
    push: pushOff,
    email: on(),
  }),
  scenario(QUEUED, 'assignment', 'Work waiting in the queue', {
    inbox: on(),
    push: pushOff,
    email: unsupported,
  }),
  scenario(
    INVITATION,
    'account',
    'User invitation',
    { inbox: unsupported, push: unsupported, email: on(true) },
    { editable: false },
  ),
];
const channels = (pushEnabled = false): Channel[] => [
  {
    channel: 'inbox',
    configured: true,
    enabled: true,
    provider: 'in-app',
    scenarios: { supported: 2, effective: 2 },
    recipients: { reached: 142, total: 142 },
    updatedAt: null,
    updatedBy: null,
  },
  {
    channel: 'push',
    configured: true,
    enabled: pushEnabled,
    provider: 'web-push',
    scenarios: { supported: 2, effective: pushEnabled ? 2 : 0 },
    devices: { mine: 1, total: 3 },
    recipients: { reached: 64, total: 142 },
    updatedAt: null,
    updatedBy: null,
  },
  {
    channel: 'email',
    configured: true,
    enabled: true,
    provider: 'email',
    scenarios: { supported: 2, effective: 2 },
    myAddress: true,
    recipients: { reached: 139, total: 142 },
    updatedAt: null,
    updatedBy: null,
  },
];
const content = (
  overrides: Partial<ScenarioContent> = {},
): ScenarioContent => ({
  scenarioId: ASSIGNED,
  editable: true,
  locale: 'en-US',
  title: 'Approve: {{type}} {{number}}',
  body: '{{submitter}} sent {{type}} {{number}} to you.',
  default: {
    title: 'Approve: {{type}} {{number}}',
    body: '{{submitter}} sent {{type}} {{number}} to you.',
  },
  customized: false,
  updatedAt: null,
  updatedBy: null,
  variables: [
    { name: 'type', description: 'Document type', sample: 'Request' },
    { name: 'number', description: 'Document number', sample: 'PDN-42' },
    { name: 'submitter', description: 'Who sent it', sample: 'Ann' },
  ],
  appended: [
    {
      text: 'Due Friday',
      channels: ['inbox', 'push', 'email'],
    },
    {
      text: copy.appended.emailLink,
      channels: ['email'],
    },
  ],
  limits: { title: 120, body: 1000, titleWarn: 50 },
  preview: { title: 'Approve: Request PDN-42', body: 'Ann sent Request.' },
  ...overrides,
});

const at = (minutes: number) =>
  new Date(Date.UTC(2026, 10, 22, 8, minutes)).toISOString();
const delivery = (
  id: string,
  channelName: string,
  channelType: string,
  status: NotificationLog['deliveries'][number]['delivery']['status'],
  error?: string,
): NotificationLog['deliveries'][number] => ({
  delivery: {
    id,
    channelName,
    channelType,
    providerType: channelType,
    attemptCount: status === 'accepted' ? 1 : 3,
    status,
    lastError: error ? { message: error } : undefined,
    createdAt: at(0),
    updatedAt: at(1),
  },
  attempts: [
    {
      id: `${id}-a1`,
      sequence: 1,
      providerType: channelType,
      status: status === 'accepted' ? 'accepted' : 'failed',
      startedAt: at(0),
      finishedAt: at(0),
      error: error ? { message: error } : undefined,
    },
  ],
  retryAudits: [],
});
const logs = (): NotificationLog[] => [
  {
    log: {
      id: 'log-real',
      sourceType: ASSIGNED,
      status: 'partial',
      createdAt: at(5),
      updatedAt: at(6),
    },
    deliveries: [
      delivery('d-inbox', 'inbox', 'in-app', 'accepted'),
      delivery('d-mail', 'email', 'email', 'failed', 'Mailbox unavailable'),
    ],
  },
  {
    log: {
      id: 'log-test',
      sourceType: 'notificationTest',
      sourceReferenceId: 'channel:push',
      status: 'unknown',
      createdAt: at(4),
      updatedAt: at(4),
    },
    deliveries: [delivery('d-push', 'push', 'web-push', 'unknown')],
  },
  {
    log: {
      id: 'log-old',
      sourceType: 'recordComment',
      status: 'completed',
      createdAt: at(3),
      updatedAt: at(3),
    },
    deliveries: [delivery('d-old', 'inbox', 'in-app', 'accepted')],
  },
];

/** The same deliveries as `GET /api/notificationSettings/history` lists them: one row each, newest first. */
const history = (): HistoryEntry[] =>
  logs().flatMap(({ log, deliveries }) =>
    deliveries.map(({ delivery: item }) => ({
      id: item.id,
      notificationId: log.id,
      sourceType: log.sourceType,
      sourceReferenceId: log.sourceReferenceId ?? null,
      channel:
        item.channelType === 'in-app'
          ? 'inbox'
          : item.channelType === 'web-push'
            ? 'push'
            : 'email',
      channelName: item.channelName,
      channelType: item.channelType,
      providerType: item.providerType,
      status: item.status,
      attemptCount: item.attemptCount,
      nextRunAt: null,
      lastError: item.lastError ?? null,
      createdAt: log.createdAt,
      updatedAt: item.updatedAt,
    })),
  );

function LocationProbe(): ReactElement {
  const location = useLocation();
  return (
    <output data-testid='location'>{`${location.pathname}${location.search}`}</output>
  );
}

type Answer = (call: ApiCall) => unknown;
const permitted = (actions: readonly string[], logsAccess = true) => ({
  data: {
    unrestricted: false,
    permissions: [
      {
        resource: { type: 'settings', id: 'notification.settings' },
        actions,
      },
      ...(logsAccess
        ? [
            {
              resource: { type: 'page', id: 'notification.logs' },
              actions: ['access'],
            },
          ]
        : []),
    ],
  },
});

const baseAnswers =
  (overrides: Answer = () => undefined): Answer =>
  (call) => {
    const own = overrides(call);
    if (own !== undefined) return own;
    if (call.path === 'notificationSettings/scenarios')
      return { data: scenarios() };
    if (call.path === 'notificationSettings/channels')
      return { data: channels() };
    if (call.path === `notificationSettings/scenarios/${ASSIGNED}/content`)
      return { data: content() };
    if (call.path === 'notificationSettings/history')
      return {
        data: history().filter(
          (row) =>
            (!call.query?.status || row.status === call.query.status) &&
            (!call.query?.tests || row.sourceType === 'notificationTest') &&
            (!call.query?.channel || row.channel === call.query.channel),
        ),
        meta: {},
      };
    const log = logs().find(
      (entry) => call.path === `notifications/logs/${entry.log.id}`,
    );
    if (log) return { data: log };
    return undefined;
  };

async function render(
  route: string,
  answer: Answer = baseAnswers(),
  actions: readonly string[] = ['read', 'update', 'test'],
) {
  const calls: ApiCall[] = [];
  sentKeys = [];
  const user = userEvent.setup();
  const view = await renderWithApp(
    <>
      <Routes>
        <Route
          path='/settings/notifications/types'
          element={<NotificationTypesPage />}
        >
          <Route path=':scenarioId' element={<NotificationTypeDrawer />} />
        </Route>
        <Route
          path='/settings/notifications/channels'
          element={<NotificationChannelsPage />}
        />
        <Route
          path='/settings/notifications/history'
          element={<NotificationHistoryPage />}
        >
          <Route path=':logId' element={<NotificationLogDrawer />} />
        </Route>
      </Routes>
      <LocationProbe />
    </>,
    {
      route,
      namespace,
      namespaces,
      services,
      fetch: recordKeys(
        answerApi((call) => {
          calls.push(call);
          if (call.path === 'authorization/permissions')
            return permitted(actions);
          const answered = answer(call);
          if (answered !== undefined) return answered;
          return new Response(null, { status: 404 });
        }),
      ),
    },
  );
  return { calls, user, view };
}

const switchFor = (channel: string, name: string) =>
  screen.findByRole('switch', { name: `${channel} for "${name}"` }, LOAD);
const writes = (calls: readonly ApiCall[], method: string) =>
  calls.filter((call) => call.method === method);
/** The `Idempotency-Key` of each write, in order, as the browser sent it (ApiCall carries no headers). */
let sentKeys: { method: string; key: string | null }[] = [];
const keysOf = (method: string) =>
  sentKeys.filter((item) => item.method === method).map((item) => item.key);
const recordKeys =
  (fetch: (request: Request) => Promise<Response>) => (request: Request) => {
    if (request.method !== 'GET')
      sentKeys.push({
        method: request.method,
        key: request.headers.get('Idempotency-Key'),
      });
    return fetch(request);
  };

/** A desktop window by default; `phone()` makes it 390px wide, below the 768px card breakpoint. */
let width = 1280;
beforeEach(() => {
  width = 1280;
  vi.stubGlobal('innerWidth', width);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: /max-width/u.test(query) ? width < 768 : false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));
});
afterEach(() => vi.unstubAllGlobals());
const phone = () => {
  width = 390;
  vi.stubGlobal('innerWidth', width);
};

describe('notification settings model', () => {
  it('checks content by the same rules as the server', () => {
    const rules = content();
    const issues = (title: string, body: string) => {
      const found = checkContent({ title, body }, rules);
      return {
        title: found.title.map((item) => item.code),
        body: found.body.map((item) => item.code),
      };
    };
    expect(issues('Approve {{number}}', 'From {{submitter}}')).toEqual({
      title: [],
      body: [],
    });
    expect(issues('  ', 'Hi {{nobody}} {{type')).toEqual({
      title: ['empty'],
      // `{{type` is broken, so no variable names the document.
      body: ['unknownVariable', 'brokenBraces', 'missingSubject'],
    });
    expect(
      issues('Line\nbreak {{number}}', 'See www.example.com <b>x</b>'),
    ).toEqual({
      title: ['multiline'],
      body: ['html', 'link'],
    });
    // Unicode characters, not UTF-16 units: 120 emoji fit the title.
    expect(issues(`${'😀'.repeat(120)}`, '{{number}}').title).toEqual([
      'titleCut',
    ]);
    expect(issues('x'.repeat(121), '{{number}}').title).toEqual(['tooLong']);
    expect(issues('Hello', 'Plain').body).toEqual(['missingSubject']);
  });

  it('marks variables and broken braces, and fills samples', () => {
    expect(
      segmentsOf('A {{type}} {{x}} }} b', new Set(['type'])).map((segment) => [
        segment.kind,
        segment.text,
      ]),
    ).toEqual([
      ['text', 'A '],
      ['variable', '{{type}}'],
      ['text', ' '],
      ['variable', '{{x}}'],
      ['text', ' '],
      ['broken', '}}'],
      ['text', ' b'],
    ]);
    expect(
      sampleText('{{submitter}} sent {{number}}', content().variables),
    ).toBe('Ann sent PDN-42');
  });

  it('names a log by its kind, a test by what was tried, an older row by its group', () => {
    const map = new Map(scenarios().map((item) => [item.id, item]));
    const [real, test, old] = logs();
    expect(sourceOf(real!.log, map)).toMatchObject({ kind: 'scenario' });
    expect(sourceOf(test!.log, map)).toEqual({ kind: 'test', channel: 'push' });
    expect(
      sourceOf({ ...test!.log, sourceReferenceId: ASSIGNED }, map),
    ).toMatchObject({ kind: 'test', scenario: { id: ASSIGNED } });
    expect(sourceOf(old!.log, map)).toEqual({ kind: 'group', group: 'record' });
  });
});

describe('System settings › Notifications › Notice types', () => {
  it('shows the matrix by group with switches, unused channels, required locks and an off column', async () => {
    await render('/settings/notifications/types');
    expect(await switchFor('Inbox', 'New approval task')).toBeChecked();
    const table = screen.getByRole('table', { name: copy.types.matrix });
    expect(within(table).getByText('Approvals')).toBeInTheDocument();
    // Email is the invitation's only channel and required: its switch is on and locked.
    const required = await switchFor('Email', 'User invitation');
    expect(required).toBeChecked();
    expect(required).toHaveAttribute('aria-disabled', 'true');
    // A channel the kind never uses has no switch at all.
    expect(
      within(table).getAllByRole('button', {
        name: 'Inbox is not used by this notice',
      }).length,
    ).toBeGreaterThan(0);
    // Push is off for everyone: its switches are locked and the notes link to the Channels tab.
    expect(await switchFor('Push', 'New approval task')).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    const link = screen.getAllByRole('link', {
      name: copy.channelState.open,
    })[0]!;
    expect(link).toHaveAttribute('href', '/settings/notifications/channels');
  });

  it('saves a switch at once with an idempotency key and undoes it from the toast', async () => {
    const { calls, user, view } = await render(
      '/settings/notifications/types',
      baseAnswers((call) => {
        if (
          call.method === 'PUT' &&
          call.path ===
            `notificationSettings/scenarios/${ASSIGNED}/channels/email`
        ) {
          const enabled = (call.json as { enabled: boolean }).enabled;
          const [first] = scenarios();
          return {
            data: {
              ...first!,
              channels: {
                ...first!.channels,
                email: {
                  ...on(),
                  enabled,
                  effective: enabled,
                  overridden: !enabled,
                },
              },
            },
          };
        }
        return undefined;
      }),
    );
    await user.click(await switchFor('Email', 'New approval task'));
    await waitFor(() => expect(writes(calls, 'PUT')).toHaveLength(1));
    const [put] = writes(calls, 'PUT');
    expect(put!.json).toEqual({ enabled: false });
    expect(keysOf('PUT')[0]).toMatch(KEY);
    await waitFor(() =>
      expect(view.toasts()).toContainEqual(
        expect.objectContaining({
          title: 'Email off for "New approval task"',
        }),
      ),
    );
    expect(await switchFor('Email', 'New approval task')).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: copy.switch.undo }));
    await waitFor(() => expect(writes(calls, 'PUT')).toHaveLength(2));
    const undo = writes(calls, 'PUT')[1]!;
    expect(undo.json).toEqual({ enabled: true });
    expect(keysOf('PUT')[1]).toMatch(KEY);
    expect(keysOf('PUT')[1]).not.toBe(keysOf('PUT')[0]);
    expect(await switchFor('Email', 'New approval task')).toBeChecked();
  });

  it('asks before turning off the last channel that still sends, and says the work stays in To do', async () => {
    const { calls, user } = await render('/settings/notifications/types');
    await user.click(await switchFor('Inbox', 'Work waiting in the queue'));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(copy.switch.lastWorkStays);
    expect(writes(calls, 'PUT')).toHaveLength(0);
    await user.click(
      within(dialog).getByRole('button', { name: copy.switch.lastConfirm }),
    );
    await waitFor(() => expect(writes(calls, 'PUT')).toHaveLength(1));
    expect(writes(calls, 'PUT')[0]!.path).toBe(
      `notificationSettings/scenarios/${QUEUED}/channels/inbox`,
    );
  });

  it('does not ask for the words of a kind that belongs to its plugin, and says so', async () => {
    const { calls } = await render(
      '/settings/notifications/types/' + INVITATION,
      baseAnswers(),
      ['read', 'update'],
    );
    const drawer = await screen.findByRole('dialog', {}, LOAD);
    await within(drawer).findByText(copy.content.notEditable, {}, LOAD);
    expect(calls.some((call) => call.path.endsWith('/content'))).toBe(false);
  });

  it('shows On and Off instead of switches without the update grant, and no test button', async () => {
    await render('/settings/notifications/types/' + ASSIGNED, baseAnswers(), [
      'read',
    ]);
    const drawer = await screen.findByRole('dialog', {}, LOAD);
    await within(drawer).findAllByText('Approve:', { exact: false }, LOAD);
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
    expect(
      within(drawer).queryByRole('button', { name: copy.content.edit }),
    ).toBeNull();
    expect(
      within(drawer).queryByRole('button', { name: copy.test.open }),
    ).toBeNull();
  });

  it('has only search, Filter and the matrix; a channel off and a group are conditions on the URL', async () => {
    const { user } = await render('/settings/notifications/types');
    await switchFor('Inbox', 'New approval task');
    // No figure tiles, no total line, no count in a group heading (mockup thong-bao-bo-the-so.html).
    expect(document.querySelector('[data-slot="stat-strip"]')).toBeNull();
    expect(screen.queryByText(/\d+ types?$/u)).toBeNull();
    expect(screen.queryByText(/\d+\/\d+ on/u)).toBeNull();
    expect(
      screen.queryByRole('combobox', { name: copy.types.group }),
    ).toBeNull();
    expect(screen.getByText('User invitation')).toBeInTheDocument();

    // The ready-made filters are gone (owner, 2026-11-22): "With a channel off" is a yes/no field.
    const off = await addFilter(copy.types.withOff, user);
    await user.click(within(off).getByRole('button', { name: 'Yes' }));
    await waitFor(() =>
      expect(screen.queryByText('User invitation')).toBeNull(),
    );
    expect(
      decodeURIComponent(screen.getByTestId('location').textContent),
    ).toContain('"field":"channelOff","op":"eq","value":true');
    await user.click(within(off).getByRole('button', { name: 'Done' }));

    const groups = await addFilter(copy.types.group, user);
    await user.click(within(groups).getByRole('option', { name: 'Approvals' }));
    await waitFor(() =>
      expect(screen.queryByText('Work waiting in the queue')).toBeNull(),
    );
    await user.keyboard('{Escape}');
    expect(chipTexts()).toEqual([
      `${copy.types.withOff} Yes`,
      `${copy.types.group} Approvals`,
    ]);
    expect(screen.getByRole('button', { name: 'Filter' })).toBeVisible();

    await user.click(
      screen.getByRole('button', {
        name: `Remove filter: ${copy.types.group}: Approvals`,
      }),
    );
    expect(
      await screen.findByText('Work waiting in the queue'),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', {
        name: `Remove filter: ${copy.types.withOff}: Yes`,
      }),
    );
    expect(await screen.findByText('User invitation')).toBeInTheDocument();
    expect(chipTexts()).toEqual([]);
  });

  it('turns an old preset link into its conditions', async () => {
    await render('/settings/notifications/types?preset=channelOff,approval');
    await waitFor(() =>
      expect(chipTexts()).toEqual([
        `${copy.types.withOff} Yes`,
        `${copy.types.group} Approvals`,
      ]),
    );
    expect(screen.getByTestId('location')).not.toHaveTextContent('preset=');
    expect(screen.queryByText('User invitation')).toBeNull();
  });
});

describe('System settings › Notifications › Notice types on a phone', () => {
  it('shows each kind as a card with three labelled channel rows', async () => {
    phone();
    await render('/settings/notifications/types');
    expect(await switchFor('Inbox', 'New approval task')).toBeChecked();
    expect(screen.queryByRole('table')).toBeNull();
    // The cards are the DataTable's own (renderCard), not a second hand-made list.
    expect(
      document.querySelector('[data-slot="data-table-card"]'),
    ).not.toBeNull();
    const card = screen
      .getByText('New approval task')
      .closest('article, li, div.rounded-xl');
    expect(card).not.toBeNull();
    expect(within(card as HTMLElement).getByText('Push')).toBeInTheDocument();
    expect(within(card as HTMLElement).getByText('Email')).toBeInTheDocument();
  });
});

describe('System settings › Notifications › Notice types filters on a phone', () => {
  it('keeps the search on the row and adds a filter as on a desktop, applied at once', async () => {
    phone();
    const { user } = await render('/settings/notifications/types');
    expect(await switchFor('Inbox', 'New approval task')).toBeChecked();
    expect(
      screen.getByRole('searchbox', { name: copy.types.search }),
    ).toBeInTheDocument();
    const editor = await addFilter(copy.types.edited, user);
    await user.click(within(editor).getByRole('button', { name: 'Yes' }));
    await waitFor(() =>
      expect(
        decodeURIComponent(screen.getByTestId('location').textContent),
      ).toContain('"field":"edited"'),
    );
    await user.click(within(editor).getByRole('button', { name: 'Done' }));
    expect(chipTexts()).toEqual([`${copy.types.edited} Yes`]);
  });
});

describe('System settings › Notifications › a notice type', () => {
  it('opens at its own address, edits the words with checks and saves them', async () => {
    const { calls, user } = await render(
      `/settings/notifications/types/${ASSIGNED}`,
      baseAnswers((call) =>
        call.method === 'PUT' && call.path.endsWith('/content')
          ? {
              data: content({
                ...(call.json as { title: string; body: string }),
                customized: true,
                updatedAt: at(9),
                updatedBy: { id: '1', name: 'Admin' },
              }),
            }
          : undefined,
      ),
    );
    const drawer = await screen.findByRole('dialog', {}, LOAD);
    await user.click(
      await within(drawer).findByRole(
        'button',
        { name: copy.content.edit },
        LOAD,
      ),
    );
    const body = within(drawer).getByLabelText(copy.content.bodyField);
    await user.clear(body);
    await user.click(body);
    await user.paste('Hi {{nobody}}');
    expect(
      within(drawer).getByText(/Unknown variable: \{\{nobody\}\}/u),
    ).toBeInTheDocument();
    // The preview follows the typing with samples.
    expect(
      within(drawer).getAllByText('Hi', { exact: false }).length,
    ).toBeGreaterThan(0);
    await user.clear(body);
    await user.click(body);
    await user.paste('Sent by ');
    await user.click(
      within(drawer).getByRole('button', {
        name: 'Insert Who sent it ({{submitter}})',
      }),
    );
    expect(body).toHaveValue('Sent by {{submitter}}');
    await user.click(
      within(drawer).getByRole('button', {
        name: new RegExp(`^${copy.content.save}`, 'u'),
      }),
    );
    await waitFor(() => expect(writes(calls, 'PUT')).toHaveLength(1));
    const put = writes(calls, 'PUT')[0]!;
    expect(put.json).toEqual({
      title: 'Approve: {{type}} {{number}}',
      body: 'Sent by {{submitter}}',
    });
    expect(keysOf('PUT')[0]).toMatch(KEY);
    expect(
      await within(drawer).findByText(/Last changed by Admin/u),
    ).toBeInTheDocument();
  });

  it("shows the server's field violations in the page's words", async () => {
    const { user } = await render(
      `/settings/notifications/types/${ASSIGNED}`,
      baseAnswers((call) =>
        call.method === 'PUT' && call.path.endsWith('/content')
          ? new Response(
              JSON.stringify({
                error: {
                  code: 'INVALID_ARGUMENT',
                  reason: 'INVALID_CONTENT',
                  message: 'Invalid content',
                  fieldViolations: [
                    {
                      field: 'body',
                      reason: 'LINK_NOT_ALLOWED',
                      description: 'No typed links.',
                    },
                  ],
                },
              }),
              { status: 400, headers: { 'content-type': 'application/json' } },
            )
          : undefined,
      ),
    );
    const drawer = await screen.findByRole('dialog', {}, LOAD);
    await user.click(
      await within(drawer).findByRole(
        'button',
        { name: copy.content.edit },
        LOAD,
      ),
    );
    const body = within(drawer).getByLabelText(copy.content.bodyField);
    await user.click(body);
    await user.paste(' ok');
    await user.click(
      within(drawer).getByRole('button', {
        name: new RegExp(`^${copy.content.save}`, 'u'),
      }),
    );
    expect(
      await within(drawer).findByText(copy.content.issue.link),
    ).toBeInTheDocument();
  });

  it('names the unknown variables the server found, in the page language', async () => {
    const { user } = await render(
      `/settings/notifications/types/${ASSIGNED}`,
      baseAnswers((call) =>
        call.method === 'PUT' && call.path.endsWith('/content')
          ? new Response(
              JSON.stringify({
                error: {
                  code: 'INVALID_ARGUMENT',
                  reason: 'INVALID_CONTENT',
                  message: 'Invalid content',
                  fieldViolations: [
                    {
                      field: 'body',
                      reason: 'UNKNOWN_VARIABLE',
                      description: 'Unknown variable: {{who}}, {{when}}.',
                    },
                  ],
                  metadata: { unknownVariables: { body: ['who', 'when'] } },
                },
              }),
              { status: 400, headers: { 'content-type': 'application/json' } },
            )
          : undefined,
      ),
    );
    const drawer = await screen.findByRole('dialog', {}, LOAD);
    await user.click(
      await within(drawer).findByRole(
        'button',
        { name: copy.content.edit },
        LOAD,
      ),
    );
    await user.click(within(drawer).getByLabelText(copy.content.bodyField));
    await user.paste(' ok');
    await user.click(
      within(drawer).getByRole('button', {
        name: new RegExp(`^${copy.content.save}`, 'u'),
      }),
    );
    expect(
      await within(drawer).findByText(
        copy.content.issue.unknownVariable.replace(
          '{{names}}',
          '{{who}}, {{when}}',
        ),
      ),
    ).toBeInTheDocument();
    expect(
      within(drawer).queryByText('Unknown variable: {{who}}, {{when}}.'),
    ).toBeNull();
  });

  it('shows what the system adds only in the channels that carry it', async () => {
    await render(`/settings/notifications/types/${ASSIGNED}`);
    const drawer = await screen.findByRole('dialog', {}, LOAD);
    const frame = async (channel: string) =>
      within(drawer).findByRole(
        'region',
        { name: copy.preview.of.replace('{{channel}}', channel) },
        LOAD,
      );
    const inbox = await frame('Inbox');
    const push = await frame('Push');
    const email = await frame('Email');
    for (const region of [inbox, push, email])
      expect(within(region).getByText('Due Friday')).toBeInTheDocument();
    expect(
      within(email).getByText(copy.appended.emailLink),
    ).toBeInTheDocument();
    expect(within(inbox).queryByText(copy.appended.emailLink)).toBeNull();
    expect(within(push).queryByText(copy.appended.emailLink)).toBeNull();
  });

  it('goes back to the default words after showing them', async () => {
    const { calls, user } = await render(
      `/settings/notifications/types/${ASSIGNED}`,
      baseAnswers((call) => {
        if (call.path === `notificationSettings/scenarios/${ASSIGNED}/content`)
          return call.method === 'DELETE'
            ? { data: content() }
            : {
                data: content({
                  title: 'Custom {{number}}',
                  customized: true,
                }),
              };
        return undefined;
      }),
    );
    const drawer = await screen.findByRole('dialog', {}, LOAD);
    await user.click(
      await within(drawer).findByRole(
        'button',
        { name: copy.content.reset },
        LOAD,
      ),
    );
    const confirm = await screen.findByRole('alertdialog');
    expect(confirm).toHaveTextContent('Approve: {{type}} {{number}}');
    await user.click(
      within(confirm).getByRole('button', { name: copy.content.resetConfirm }),
    );
    await waitFor(() => expect(writes(calls, 'DELETE')).toHaveLength(1));
    expect(keysOf('DELETE')[0]).toMatch(KEY);
  });

  it('sends a test to oneself and shows each channel, then the rate limit', async () => {
    let tests = 0;
    const { calls, user } = await render(
      `/settings/notifications/types/${ASSIGNED}`,
      baseAnswers((call) => {
        if (call.method === 'POST' && call.path.endsWith('/test')) {
          tests += 1;
          if (tests > 1)
            return new Response(
              JSON.stringify({
                error: {
                  code: 'RESOURCE_EXHAUSTED',
                  reason: 'TEST_RATE_LIMITED',
                  message: 'Too many',
                  metadata: { retryAfterSeconds: 42 },
                },
              }),
              { status: 429, headers: { 'content-type': 'application/json' } },
            );
          return {
            data: {
              notificationId: 'log-real',
              results: [
                { channel: 'inbox', status: 'queued' },
                { channel: 'email', status: 'skipped', reason: 'NO_EMAIL' },
              ],
            },
          };
        }
        return undefined;
      }),
    );
    const drawer = await screen.findByRole('dialog', {}, LOAD);
    await user.click(
      await within(drawer).findByRole('button', { name: copy.test.open }, LOAD),
    );
    const dialog = await screen.findByRole('dialog', {
      name: new RegExp(`${copy.test.title}$`, 'u'),
    });
    // Push is off for everyone: it is not chosen at first, inbox and email are.
    expect(
      within(dialog).getByRole('checkbox', { name: /Inbox/u }),
    ).toBeChecked();
    expect(
      within(dialog).getByRole('checkbox', { name: /Push/u }),
    ).not.toBeChecked();
    await user.click(
      within(dialog).getByRole('button', { name: copy.test.send }),
    );
    await waitFor(() => expect(writes(calls, 'POST')).toHaveLength(1));
    expect(writes(calls, 'POST')[0]!.json).toEqual({
      channels: ['inbox', 'email'],
    });
    expect(
      await within(dialog).findByText(copy.test.reason.NO_EMAIL),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(copy.test.openHistory).closest('a'),
    ).toHaveAttribute('href', '/settings/notifications/history/log-real');
    await user.click(
      within(dialog).getByRole('button', { name: copy.test.send }),
    );
    expect(
      await within(dialog).findByText(/Try again in 4\d seconds/u),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: copy.test.send }),
    ).toBeDisabled();
  });
});

const REMINDER = 'notificationSettings/channels/push/reminder';
const reminderStatus = (
  overrides: Partial<{
    configured: boolean;
    withoutDevice: number;
    nextAt: string | null;
  }> = {},
) => ({
  data: {
    configured: true,
    withoutDevice: 78,
    lastSentAt: null,
    lastCount: null,
    nextAt: null,
    ...overrides,
  },
});

describe('System settings › Notifications › Channels', () => {
  it('shows each channel with how many people it reaches in the whole company, and asks before turning one off', async () => {
    const { calls, user } = await render(
      '/settings/notifications/channels',
      baseAnswers((call) =>
        call.method === 'PUT' &&
        call.path === 'notificationSettings/channels/email'
          ? { data: { ...channels()[2]!, enabled: false } }
          : call.path === REMINDER
            ? reminderStatus()
            : undefined,
      ),
    );
    const email = await screen.findByRole('article', { name: /Email/u }, LOAD);
    // A channel that works carries no badge (ca-nhan/cai-dat-5-man-v2 drawing): only a problem or Off is written.
    expect(
      within(email).queryByText(copy.channelState.running),
    ).not.toBeInTheDocument();
    // The figures are the company's, not the viewer's: "64 of 142 people", never "mine of total devices".
    const push = screen.getByRole('article', { name: /Push/u });
    expect(within(push).getByText('64')).toBeInTheDocument();
    expect(push.textContent).toContain('of 142 people');
    expect(email.textContent).toContain('139');
    expect(email.textContent).toContain('3 without one');
    expect(screen.getByText(copy.channels.configNote)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/smtp\.|password|@example/iu);
    // The old "my devices" and "my email" rows are gone from this administration screen.
    expect(document.body.textContent).not.toMatch(
      /My push devices|My email address/iu,
    );
    await user.click(within(email).getByRole('switch'));
    const confirm = await screen.findByRole('alertdialog');
    expect(writes(calls, 'PUT')).toHaveLength(0);
    await user.click(
      within(confirm).getByRole('button', { name: copy.channels.offConfirm }),
    );
    await waitFor(() => expect(writes(calls, 'PUT')).toHaveLength(1));
    expect(writes(calls, 'PUT')[0]!.json).toEqual({ enabled: false });
    expect(
      await within(email).findByText(copy.channelState.off),
    ).toBeInTheDocument();
  });

  it('counts the people without push and sends the reminder once, with a key, then waits a day', async () => {
    let sent = false;
    const { calls, user } = await render(
      '/settings/notifications/channels',
      baseAnswers((call) => {
        if (call.path !== REMINDER) return undefined;
        if (call.method === 'POST') {
          sent = true;
          return { data: { count: 78, sentAt: '2026-12-13T08:00:00.000Z' } };
        }
        return reminderStatus(
          sent
            ? { nextAt: new Date(Date.now() + 86_400_000).toISOString() }
            : {},
        );
      }),
    );
    const block = await screen.findByRole(
      'region',
      { name: 'Do this first' },
      LOAD,
    );
    expect(
      within(block).getByText(
        '78 people have not turned on push on any device',
      ),
    ).toBeInTheDocument();
    const button = within(block).getByRole('button', {
      name: copy.pushReminder.send,
    });
    await user.click(button);
    await waitFor(() => expect(writes(calls, 'POST')).toHaveLength(1));
    const post = writes(calls, 'POST')[0]!;
    expect(post.path).toBe(REMINDER);
    expect(keysOf('POST')[0]).toBeTruthy();
    // Sent: the button turns into "Reminded today" and cannot be pressed again before the day is over.
    expect(
      await within(block).findByRole('button', {
        name: copy.pushReminder.done,
      }),
    ).toBeDisabled();
    expect(writes(calls, 'POST')).toHaveLength(1);
  });

  it('shows the limit as a message when the server says a reminder already went today', async () => {
    const { calls, user } = await render(
      '/settings/notifications/channels',
      baseAnswers((call) => {
        if (call.path !== REMINDER) return undefined;
        if (call.method === 'POST')
          return new Response(
            JSON.stringify({
              error: {
                code: 'RESOURCE_EXHAUSTED',
                reason: 'REMINDER_RATE_LIMITED',
                message: 'Too many',
                metadata: { retryAfterSeconds: 3 * 3600 },
              },
            }),
            { status: 429, headers: { 'content-type': 'application/json' } },
          );
        return reminderStatus();
      }),
    );
    const block = await screen.findByRole(
      'region',
      { name: 'Do this first' },
      LOAD,
    );
    await user.click(
      within(block).getByRole('button', { name: copy.pushReminder.send }),
    );
    await waitFor(() => expect(writes(calls, 'POST')).toHaveLength(1));
    expect(
      await screen.findByText(/A reminder already went out today/u),
    ).toBeInTheDocument();
  });

  it('has no reminder block without the update grant, when push is not set up, or when nobody lacks a device', async () => {
    for (const [actions, answer] of [
      [['read'], reminderStatus()],
      [['read', 'update', 'test'], reminderStatus({ configured: false })],
      [['read', 'update', 'test'], reminderStatus({ withoutDevice: 0 })],
    ] as const) {
      const { view } = await render(
        '/settings/notifications/channels',
        baseAnswers((call) => (call.path === REMINDER ? answer : undefined)),
        actions,
      );
      await screen.findByRole('article', { name: /Email/u }, LOAD);
      expect(
        screen.queryByRole('button', { name: copy.pushReminder.send }),
      ).not.toBeInTheDocument();
      view.unmount();
    }
  });
});

describe('System settings › Notifications › Delivery history', () => {
  it('lists deliveries with their kind, a test and an older row, and sends a failed one again', async () => {
    const { calls, user } = await render(
      '/settings/notifications/history',
      baseAnswers((call) =>
        call.method === 'POST' &&
        call.path === 'notificationSettings/deliveries/d-mail/retry'
          ? { data: { deliveryId: 'd-mail', status: 'pending' } }
          : undefined,
      ),
    );
    expect(
      (await screen.findAllByRole('link', { name: 'New approval task' }, LOAD))
        .length,
    ).toBe(2);
    expect(
      screen.getByRole('link', { name: /Test: Push/u }),
    ).toBeInTheDocument();
    expect(screen.getByText('Comments')).toBeInTheDocument();
    // The rows come from the application's history route, newest first, 100 a page.
    expect(
      calls.filter((call) => call.path === 'notificationSettings/history')[0]
        ?.query,
    ).toEqual({ pageSize: '100' });
    expect(calls.some((call) => call.path === 'notifications/logs')).toBe(
      false,
    );
    await user.click(
      screen.getAllByRole('link', { name: 'New approval task' })[0]!,
    );
    const drawer = await screen.findByRole('dialog', {}, LOAD);
    expect(
      (await within(drawer).findAllByText('Mailbox unavailable', {}, LOAD))[0],
    ).toBeInTheDocument();
    await user.click(
      within(drawer).getByRole('button', { name: copy.retry.open }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: new RegExp(`${copy.retry.title.replace('?', '\\?')}$`, 'u'),
    });
    await user.type(
      within(dialog).getByLabelText(copy.retry.reason),
      'Mailbox back',
    );
    await user.click(
      within(dialog).getByRole('button', { name: copy.retry.confirm }),
    );
    await waitFor(() => expect(writes(calls, 'POST')).toHaveLength(1));
    const post = writes(calls, 'POST')[0]!;
    expect(post.json).toEqual({ reason: 'Mailbox back' });
    expect(keysOf('POST')[0]).toMatch(KEY);
  });

  it('filters on the server and starts again from the first page', async () => {
    const { calls, user } = await render('/settings/notifications/history');
    expect(
      (await screen.findAllByRole('link', { name: 'New approval task' }, LOAD))
        .length,
    ).toBe(2);
    // Every filter is a condition on the URL (docs/design/table.md, "Lọc nâng cao", 2026-11-22): test sends are the
    // "Kind of send" field.
    const kind = await addFilter(copy.history.sendKind, user);
    await user.click(
      within(kind).getByRole('option', { name: copy.history.testSend }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole('link', { name: 'New approval task' }),
      ).toBeNull(),
    );
    expect(
      decodeURIComponent(screen.getByTestId('location').textContent),
    ).toContain('"field":"send"');
    expect(
      screen.getByRole('link', { name: /Test: Push/u }),
    ).toBeInTheDocument();
    expect(
      calls
        .filter((call) => call.path === 'notificationSettings/history')
        .at(-1)?.query,
    ).toEqual({ pageSize: '100', tests: 'true' });
    await user.click(within(kind).getByRole('button', { name: 'Done' }));

    // A channel, a status and a day range are fields too, each sent as the endpoint's own parameter.
    const channel = await addFilter(copy.history.channel, user);
    await user.click(within(channel).getByRole('option', { name: 'Email' }));
    await waitFor(() =>
      expect(
        calls
          .filter((call) => call.path === 'notificationSettings/history')
          .at(-1)?.query,
      ).toEqual({ pageSize: '100', tests: 'true', channel: 'email' }),
    );
    await user.keyboard('{Escape}');
    expect(chipTexts()).toEqual([
      `${copy.history.sendKind} ${copy.history.testSend}`,
      `${copy.history.channel} Email`,
    ]);
  });

  it('turns the old "tests only" link into its condition', async () => {
    const { calls } = await render(
      '/settings/notifications/history?preset=tests',
    );
    await waitFor(() =>
      expect(
        calls
          .filter((call) => call.path === 'notificationSettings/history')
          .at(-1)?.query,
      ).toEqual({ pageSize: '100', tests: 'true' }),
    );
    expect(screen.getByTestId('location')).not.toHaveTextContent('preset=');
    expect(chipTexts()).toEqual([
      `${copy.history.sendKind} ${copy.history.testSend}`,
    ]);
  });

  it("sends a day range from the Filter menu as the endpoint's from and to", async () => {
    const filter = JSON.stringify([
      {
        field: 'createdAt',
        op: 'between',
        value: ['2026-11-01', '2026-11-03'],
      },
      { field: 'status', op: 'in', value: ['failed'] },
    ]);
    const { calls } = await render(
      `/settings/notifications/history?filter=${encodeURIComponent(filter)}`,
    );
    await waitFor(() => {
      const query = calls
        .filter((call) => call.path === 'notificationSettings/history')
        .at(-1)?.query;
      expect(query?.status).toBe('failed');
      expect(query?.from).toBe(new Date(2026, 10, 1).toISOString());
      expect(query?.to).toBe(new Date(2026, 10, 4).toISOString());
    });
  });

  it('loads older rows with the token of the page before, keeping the filters', async () => {
    const many = (from: number, count: number): HistoryEntry[] =>
      Array.from({ length: count }, (_, index) => ({
        ...history()[0]!,
        id: `d-${from + index}`,
        notificationId: `log-${from + index}`,
      }));
    const { calls, user } = await render(
      '/settings/notifications/history',
      baseAnswers((call) =>
        call.path === 'notificationSettings/history'
          ? call.query?.pageToken === 'next-1'
            ? { data: many(100, 5), meta: {} }
            : { data: many(0, 100), meta: { nextPageToken: 'next-1' } }
          : undefined,
      ),
    );
    // The table pages what it holds: the rows loaded later add pages (the foot gives no number of rows, 2026-11-22).
    const pages = async () =>
      Number(
        /of (\d+)$/u.exec(
          (await screen.findAllByText(/^Page 1 of \d+$/u, {}, LOAD))[0]!
            .textContent,
        )![1],
      );
    const before = await pages();
    await user.click(
      screen.getByRole('button', { name: copy.history.loadMore }),
    );
    await waitFor(async () => expect(await pages()).toBeGreaterThan(before));
    expect(
      calls
        .filter((call) => call.path === 'notificationSettings/history')
        .at(-1)?.query,
    ).toEqual({ pageSize: '100', pageToken: 'next-1' });
    expect(
      screen.queryByRole('button', { name: copy.history.loadMore }),
    ).toBeNull();
  });

  it('explains an unknown outcome and offers no retry for it', async () => {
    await render('/settings/notifications/history/log-test');
    const drawer = await screen.findByRole('dialog', {}, LOAD);
    expect(
      await within(drawer).findByText(copy.log.unknownExplain, {}, LOAD),
    ).toBeInTheDocument();
    expect(
      within(drawer).queryByRole('button', { name: copy.retry.open }),
    ).toBeNull();
  });
});

describe('old template addresses', () => {
  it('forward to the notice type matrix and the kind drawer', async () => {
    const built = resolveAppClientContributions([
      {
        packageName: packageMetadata.name,
        source: 'application',
        routes: createApplicationRoutes({}),
      },
    ]);
    await renderWithApp(
      <>
        <Routes>{renderRouteTree(built.routes)}</Routes>
        <LocationProbe />
      </>,
      {
        route: `/settings/notifications/templates/${ASSIGNED}`,
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: enUS },
        services,
        fetch: answerApi((call) => {
          if (call.path === 'authorization/permissions')
            return { data: { unrestricted: true, permissions: [] } };
          return baseAnswers()(call) ?? new Response(null, { status: 404 });
        }),
      },
    );
    await waitFor(
      () =>
        expect(screen.getByTestId('location')).toHaveTextContent(
          `/settings/notifications/types/${ASSIGNED}`,
        ),
      LOAD,
    );
  });
});
