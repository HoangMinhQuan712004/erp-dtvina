import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { resolveAppRuntime } from '@nocobase/app-client/runtime';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  useSystemStatusSummary,
  type SystemSeries,
  type SystemStatus,
} from '../../client/hooks/use-system-status.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';
import zhCN from '../../client/locales/zh-CN.js';
import SystemStatusPage from '../../client/pages/settings/system-status/index.js';
import appRuntime from '../../client/runtime.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import { routeKey } from '../../client/routing/route-navigation.js';
import { CHECK_KEYS } from '../../server/system-status/checks.js';

/**
 * System settings → Tình trạng hệ thống (docs/design/cai-dat-gon.md, mục 5), against answered `/api/systemStatus`
 * responses shaped like the route's schema (server/routes/system-status.ts).
 */
const { routes } = await resolveAppRuntime(appRuntime);

const namespace = packageMetadata.name;
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );
const copy = enUS.systemStatus;

const at = new Date(Date.now() - 3 * 60 * 60_000).toISOString();
const good: SystemStatus = {
  level: 'ok',
  problems: 0,
  checkedAt: new Date().toISOString(),
  checks: [
    { key: 'backup', level: 'ok', code: 'ok', params: { at } },
    { key: 'email', level: 'ok', code: 'ok' },
    { key: 'jobs', level: 'ok', code: 'ok' },
    { key: 'storage', level: 'ok', code: 'ok' },
    { key: 'ai', level: 'ok', code: 'ok', params: { count: 1 } },
    {
      key: 'disk',
      level: 'ok',
      code: 'ok',
      params: { percent: 52, used: 48, gigabytes: 80 },
    },
    { key: 'ram', level: 'ok', code: 'ok', params: { percent: 60 } },
    { key: 'cpu', level: 'ok', code: 'ok', params: { percent: 20, mean: 18 } },
    { key: 'database', level: 'ok', code: 'ok', params: { megabytes: 412 } },
    { key: 'errors', level: 'ok', code: 'ok' },
    { key: 'uptime', level: 'ok', code: 'notConnected' },
  ],
};
const troubled: SystemStatus = {
  level: 'down',
  problems: 2,
  checkedAt: new Date().toISOString(),
  checks: [
    { key: 'jobs', level: 'down', code: 'noWorker' },
    { key: 'email', level: 'warn', code: 'notConfigured' },
    { key: 'backup', level: 'ok', code: 'ok', params: { at } },
    { key: 'storage', level: 'ok', code: 'ok' },
    { key: 'ai', level: 'ok', code: 'ok', params: { count: 2 } },
    {
      key: 'disk',
      level: 'ok',
      code: 'ok',
      params: { percent: 40, used: 60, gigabytes: 60 },
    },
    { key: 'ram', level: 'ok', code: 'ok', params: { percent: 60 } },
    { key: 'cpu', level: 'ok', code: 'ok', params: { percent: 20, mean: 18 } },
    { key: 'database', level: 'ok', code: 'ok', params: { megabytes: 412 } },
    { key: 'errors', level: 'ok', code: 'ok' },
    { key: 'uptime', level: 'ok', code: 'notConnected' },
  ],
};

const STEP = 3_600_000;
const END = Date.now();
const points = (value: (i: number) => number) =>
  Array.from({ length: 168 }, (_, i): [number, number] => [
    END - (168 - i) * STEP,
    value(i),
  ]);
const series: SystemSeries = {
  range: '7d',
  from: new Date(END - 7 * 24 * STEP).toISOString(),
  to: new Date(END).toISOString(),
  stepMs: STEP,
  firstAt: new Date(END - 7 * 24 * STEP).toISOString(),
  series: {
    uptime: points((i) => (i === 100 ? 0 : 1)),
    uptimeMs: points(() => 180),
    disk: points((i) => 40 + i / 20),
    ram: points(() => 60),
    cpu: points((i) => 10 + (i % 7)),
    dbSize: points((i) => 400 + i / 10),
    dbConnections: points(() => 10),
    errors: points((i) => (i === 50 ? 12 : 0)),
    jobsFailed: points(() => 0),
    emailFailed: points(() => 0),
    backup: [[END - 24 * STEP, 1.6]],
  },
  episodes: {
    uptime: [{ from: END - 68 * STEP, to: END - 67 * STEP, level: 'down' }],
    uptimeMs: [],
    disk: [],
    ram: [],
    cpu: [],
    dbSize: [],
    dbConnections: [],
    errors: [{ from: END - 118 * STEP, to: END - 117 * STEP, level: 'down' }],
    jobsFailed: [],
    emailFailed: [],
    backup: [],
  },
};

const permitted = {
  data: {
    unrestricted: false,
    permissions: [
      {
        resource: { type: 'settings', id: 'jobs.backend' },
        actions: ['read'],
      },
    ],
  },
};

async function render(
  status: SystemStatus | Response,
  denied: readonly AppClientRegisteredRoute[] = [],
) {
  const calls: ApiCall[] = [];
  const view = await renderWithApp(
    <RouteTreeProvider
      routes={routes}
      access={{
        denied: new Set(denied.map((route) => routeKey(route))),
        loading: false,
      }}
    >
      <Routes>
        <Route path='/settings/system-status' element={<SystemStatusPage />} />
      </Routes>
    </RouteTreeProvider>,
    {
      route: '/settings/system-status',
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        calls.push(call);
        if (call.path === 'authorization/permissions') return permitted;
        if (call.path === 'systemStatus/series') return { data: series };
        if (call.path.startsWith('systemStatus'))
          return status instanceof Response ? status : { data: status };
        return new Response(null, { status: 404 });
      }),
    },
  );
  return { ...view, calls };
}

beforeEach(() => {
  try {
    window.localStorage.clear();
  } catch {
    // No storage in this environment.
  }
});

const rowOf = (key: string) =>
  document.querySelector<HTMLElement>(`[data-row="${key}"]`)!;
const problemOf = (key: string) =>
  document.querySelector<HTMLElement>(`li[data-check="${key}"]`)!;

describe('the page', () => {
  it('opens with the conclusion that names what needs a look, with no header block above it', async () => {
    await render(troubled);
    const conclusion = await screen.findByRole('status');
    expect(conclusion).toHaveAttribute('data-level', 'down');
    expect(conclusion).toHaveTextContent(
      '2 things need a look: background work, email sending',
    );
    expect(screen.queryByText(copy.description)).toBeNull();
    // Never the middle dot the owner rejected.
    expect(document.body.textContent).not.toContain('·');
  });

  it('lists what needs a look, the broken first, each with its reason and the screen that deals with it', async () => {
    await render(troubled);
    await screen.findByRole('status');
    const items = Array.from(
      document.querySelectorAll<HTMLElement>('li[data-check]'),
    );
    expect(items.map((item) => item.dataset.check)).toEqual(['jobs', 'email']);
    expect(items[0]).toHaveTextContent(copy.details.jobs.noWorker);
    expect(
      within(problemOf('jobs')).getByRole('link', { name: copy.actions.jobs }),
    ).toHaveAttribute('href', '/settings/background-jobs');
    expect(
      within(problemOf('email')).getByRole('link', {
        name: copy.actions.emailSettings,
      }),
    ).toHaveAttribute('href', '/settings/notifications/channels');
  });

  it('says everything runs well and lists nothing when it does', async () => {
    await render(good);
    expect(await screen.findByRole('status')).toHaveTextContent(copy.allGood);
    expect(screen.getByRole('status')).toHaveAttribute('data-level', 'ok');
    expect(document.querySelectorAll('li[data-check]')).toHaveLength(0);
  });

  it('draws nine rows in three groups, each with its number and its status', async () => {
    await render(good);
    await screen.findByRole('status');
    await waitFor(() =>
      expect(within(rowOf('disk')).getByText('48%')).toBeInTheDocument(),
    );
    const keys = Array.from(
      document.querySelectorAll<HTMLElement>('[data-row]'),
    ).map((row) => row.dataset.row);
    expect(keys).toEqual([
      'uptime',
      'disk',
      'ram',
      'cpu',
      'database',
      'errors',
      'jobs',
      'backup',
      'email',
    ]);
    expect(
      screen
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual([copy.groups.outside, copy.groups.server, copy.groups.app]);
    expect(within(rowOf('ram')).getByText('60%')).toBeInTheDocument();
    expect(within(rowOf('database')).getByText('412 MB')).toBeInTheDocument();
    // Good is a word in green, not a badge; Uptime Kuma not being connected is its own quiet word.
    expect(within(rowOf('ram')).getByText(copy.levels.ok)).toBeInTheDocument();
    expect(
      within(rowOf('uptime')).getByText(copy.notConnected),
    ).toBeInTheDocument();
    expect(within(rowOf('errors')).getByText('12 errors')).toBeInTheDocument();
  });

  it('does not count "not connected" among the things that need a look', async () => {
    await render(good);
    expect(await screen.findByRole('status')).toHaveTextContent(copy.allGood);
    expect(problemOf('uptime')).toBeNull();
  });

  it('draws one vertical line through every row and says each number at that moment', async () => {
    const rect = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({
        left: 200,
        right: 1000,
        width: 800,
        top: 0,
        bottom: 56,
        height: 56,
        x: 200,
        y: 0,
        toJSON: () => ({}),
      });
    try {
      await render(good);
      await screen.findByRole('status');
      await waitFor(() =>
        expect(within(rowOf('disk')).getByText('48%')).toBeInTheDocument(),
      );
      const frame = document.querySelector<HTMLElement>(
        '[data-slot="status-frame"]',
      )!;
      expect(
        document.querySelectorAll('[data-slot="status-tip"]'),
      ).toHaveLength(0);
      fireEvent.pointerMove(frame, { clientX: 600, pointerType: 'mouse' });
      const tips = document.querySelectorAll('[data-slot="status-tip"]');
      // One in each row that is connected (the app check is not in this fixture), all at the same moment.
      expect(tips).toHaveLength(8);
      expect(
        new Set(
          Array.from(tips).map((tip) => tip.textContent!.split(':')[0]!.length),
        ).size,
      ).toBe(1);
      fireEvent.pointerLeave(frame, { pointerType: 'mouse' });
      expect(
        document.querySelectorAll('[data-slot="status-tip"]'),
      ).toHaveLength(0);
    } finally {
      rect.mockRestore();
    }
  });

  it('opens the detail of a row in a drawer, with what to do and the screen that deals with it', async () => {
    const user = userEvent.setup();
    await render(troubled);
    await screen.findByRole('status');
    await user.click(rowOf('jobs'));
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByText(copy.rows.jobs)).toBeInTheDocument();
    expect(within(drawer).getByText(copy.advice.jobs)).toBeInTheDocument();
    expect(within(drawer).getByText(copy.thresholds.jobs)).toBeInTheDocument();
    expect(
      within(drawer).getByRole('link', { name: copy.actions.jobs }),
    ).toHaveAttribute('href', '/settings/background-jobs');
    await user.click(
      within(drawer)
        .getAllByRole('button', { name: copy.detail.close })
        .at(-1)!,
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('lists the stretches that were broken in the range, in the drawer', async () => {
    const user = userEvent.setup();
    await render(good);
    await screen.findByRole('status');
    await waitFor(() =>
      expect(
        within(rowOf('errors')).getByText('12 errors'),
      ).toBeInTheDocument(),
    );
    await user.click(rowOf('errors'));
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getAllByRole('row')).toHaveLength(2);
    expect(within(drawer).getByText(copy.levels.down)).toBeInTheDocument();
  });

  it('shows the range as four square choices, a week first, and remembers the choice for this viewer', async () => {
    const user = userEvent.setup();
    const first = await render(good);
    await screen.findByRole('status');
    const group = screen.getByRole('radiogroup', { name: copy.range.label });
    expect(within(group).getAllByRole('radio')).toHaveLength(4);
    expect(
      within(group).getByRole('radio', { name: copy.range['7d'] }),
    ).toBeChecked();
    const asked = () =>
      first.calls.filter((call) => call.path === 'systemStatus/series');
    expect(asked()[0]!.query).toEqual({ range: '7d' });
    await user.click(
      within(group).getByRole('radio', { name: copy.range['24h'] }),
    );
    await waitFor(() =>
      expect(asked().at(-1)!.query).toEqual({ range: '24h' }),
    );
    first.unmount();
    await render(good);
    await screen.findByRole('status');
    expect(
      screen.getByRole('radio', { name: copy.range['24h'] }),
    ).toBeChecked();
  });

  it('gives each row in the list the screen that deals with it, and none where there is none', async () => {
    await render({
      ...troubled,
      checks: troubled.checks.map((check) =>
        check.key === 'storage' || check.key === 'ai' || check.key === 'disk'
          ? {
              ...check,
              level: 'warn' as const,
              code:
                check.key === 'disk'
                  ? 'low'
                  : check.key === 'ai'
                    ? 'none'
                    : 'unreachable',
            }
          : check,
      ),
    });
    await screen.findByRole('status');
    expect(
      within(problemOf('storage')).getByRole('link', {
        name: copy.actions.storage,
      }),
    ).toHaveAttribute('href', expect.stringContaining('/settings/'));
    expect(
      within(problemOf('ai')).getByRole('link', { name: copy.actions.ai }),
    ).toBeInTheDocument();
    // The disk is looked after on the server.
    expect(within(problemOf('disk')).queryByRole('link')).toBeNull();
  });

  it('sends failed email to its log', async () => {
    await render({
      ...good,
      level: 'warn',
      problems: 1,
      checks: good.checks.map((check) =>
        check.key === 'email'
          ? {
              ...check,
              level: 'warn',
              code: 'someFailed',
              params: { count: 3 },
            }
          : check,
      ),
    });
    await screen.findByRole('status');
    const row = problemOf('email');
    expect(row).toHaveTextContent('3 emails failed in the last 24 hours.');
    expect(
      within(row).getByRole('link', { name: copy.actions.emailLog }),
    ).toHaveAttribute('href', '/settings/notifications/history');
  });

  it('asks for a new run when "Check again" is pressed', async () => {
    const user = userEvent.setup();
    const { calls } = await render(good);
    await screen.findByRole('status');
    const asked = () => calls.filter((call) => call.path === 'systemStatus');
    expect(asked()).toHaveLength(1);
    expect(asked()[0]!.query).toBeUndefined();
    await user.click(screen.getAllByRole('button', { name: copy.recheck })[0]!);
    await waitFor(() => expect(asked()).toHaveLength(2));
    expect(asked()[1]!.query).toEqual({ refresh: 'true' });
  });

  it('shows a refused or failed read as an error with a retry, not an empty page', async () => {
    await render(
      new Response(JSON.stringify({ error: { reason: 'FORBIDDEN' } }), {
        status: 403,
        headers: { 'content-type': 'application/json' },
      }),
    );
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(document.querySelector('[data-slot="status-frame"]')).toBeNull();
  });
});

describe('the summary hook', () => {
  function Probe({ enabled }: { enabled: boolean }): ReactElement {
    const summary = useSystemStatusSummary(enabled);
    return (
      <output aria-label='summary'>{JSON.stringify(summary ?? null)}</output>
    );
  }
  it('gives the worst level and the number of places, and asks nothing when not allowed', async () => {
    const calls: ApiCall[] = [];
    const answer = answerApi((call) => {
      calls.push(call);
      if (call.path === 'authorization/permissions') return permitted;
      return { data: troubled };
    });
    const mount = (enabled: boolean) =>
      renderWithApp(<Probe enabled={enabled} />, {
        namespace,
        namespaces,
        services,
        fetch: answer,
      });
    const { unmount } = await mount(true);
    await waitFor(() =>
      expect(screen.getByLabelText('summary')).toHaveTextContent(
        '{"level":"down","problems":2}',
      ),
    );
    unmount();
    calls.length = 0;
    await mount(false);
    expect(screen.getByLabelText('summary')).toHaveTextContent('null');
    expect(calls.filter((c) => c.path.startsWith('systemStatus'))).toEqual([]);
  });
});

describe('the words', () => {
  const flat = (value: unknown, prefix = ''): string[] =>
    typeof value === 'object' && value !== null
      ? Object.entries(value).flatMap(([key, item]) =>
          flat(item, `${prefix}${key}.`),
        )
      : [prefix.slice(0, -1)];
  it('exist in the three languages for every check and code, with no middle dot', () => {
    const english = flat(enUS.systemStatus).sort();
    expect(flat(viVN.systemStatus).sort()).toEqual(english);
    expect(flat(zhCN.systemStatus).sort()).toEqual(english);
    for (const key of CHECK_KEYS)
      expect(Object.keys(enUS.systemStatus.names)).toContain(key);
    expect(JSON.stringify(viVN.systemStatus)).not.toContain('·');
  });
});
