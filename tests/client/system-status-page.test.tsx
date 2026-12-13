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
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  useSystemStatusSummary,
  type SystemErrorRoute,
  type SystemOverview,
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
  firstAt: new Date(END - 6 * 24 * STEP).toISOString(),
  series: {
    disk: points((i) => 40 + i / 20),
    ram: points(() => 60),
    cpu: points((i) => 10 + (i % 7)),
    dbSize: points((i) => 400 + i / 10),
    dbConnections: points(() => 10),
    errors: points((i) => (i === 50 ? 12 : 0)),
    jobsFailed: points(() => 0),
    emailFailed: points(() => 0),
    storageOk: points(() => 1),
    aiOk: points(() => 1),
    backup: [[END - 24 * STEP, 1.6]],
  },
  episodes: {
    disk: [],
    ram: [],
    cpu: [],
    dbSize: [],
    dbConnections: [],
    errors: [{ from: END - 118 * STEP, to: END - 117 * STEP, level: 'down' }],
    jobsFailed: [],
    emailFailed: [],
    storageOk: [],
    aiOk: [],
    backup: [],
  },
};

const overview: SystemOverview = {
  figures: {
    emailSent: 36,
    emailFailed: 0,
    dbSizeMb: 412,
    dbConnectionsUsed: 12,
    dbConnectionsMax: 100,
    jobsDone: 4812,
    jobsFailed: 0,
  },
  alerts: {
    recipients: [{ id: 'u1', name: 'Super Admin' }],
    lastAlertAt: null,
    afterRuns: 2,
  },
  server: {
    version: '2026.12.11',
    uptimeSeconds: 17 * 3600 + 14 * 60,
    processes: 2,
    checkEveryMinutes: 10,
  },
};
const errorRoutes: SystemErrorRoute[] = [
  {
    method: 'GET',
    route: '/api/reports/:id',
    count: 142,
    lastAt: END - 60_000,
    status: 500,
    sample: 'relation does not exist',
  },
];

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
        if (call.path === 'systemStatus/overview') return { data: overview };
        if (call.path === 'systemStatus/errors') return { data: errorRoutes };
        if (call.path.startsWith('systemStatus'))
          return status instanceof Response ? status : { data: status };
        return new Response(null, { status: 404 });
      }),
    },
  );
  return { ...view, calls };
}

const rowOf = (key: string) =>
  document.querySelector<HTMLElement>(`[data-row="${key}"]`)!;

beforeEach(() => {
  try {
    window.localStorage.clear();
  } catch {
    // No storage in this environment.
  }
});

describe('the page', () => {
  it('opens with the conclusion that counts what needs a look and what runs well', async () => {
    await render(troubled);
    const conclusion = await screen.findByRole('status');
    expect(conclusion).toHaveAttribute('data-level', 'down');
    expect(conclusion).toHaveTextContent('2 to do, 8 running well');
    // Never the middle dot the owner rejected.
    expect(document.body.textContent).not.toContain('·');
  });

  it('draws ten rows, the ones that need a look first, each with 24 cells and its status', async () => {
    await render(troubled);
    await screen.findByRole('status');
    await waitFor(() => expect(rowOf('disk')).toBeTruthy());
    const keys = Array.from(
      document.querySelectorAll<HTMLElement>('[data-row]'),
    ).map((row) => row.dataset.row);
    expect(keys.slice(0, 2).sort()).toEqual(['email', 'jobs']);
    expect(keys.slice(2)).toEqual([
      'errors',
      'backup',
      'ai',
      'disk',
      'ram',
      'cpu',
      'database',
      'storage',
    ]);
    expect(rowOf('disk').querySelectorAll('[data-level]')).toHaveLength(24);
    expect(rowOf('jobs')).toHaveAttribute('data-level', 'down');
    expect(within(rowOf('ram')).getByText('In use 60%')).toBeInTheDocument();
    expect(
      within(rowOf('database')).getByText('12/100 connections'),
    ).toBeInTheDocument();
  });

  it('a broken row has a second tier that says what it costs and the button to deal with it', async () => {
    await render(troubled);
    await screen.findByRole('status');
    await waitFor(() => expect(rowOf('jobs')).toBeTruthy());
    expect(rowOf('jobs')).toHaveTextContent(copy.v3.consequence.jobs);
    expect(
      within(rowOf('jobs')).getByRole('link', { name: copy.actions.jobs }),
    ).toHaveAttribute('href', '/settings/background-jobs');
    expect(
      within(rowOf('email')).getByRole('link', {
        name: copy.actions.emailSettings,
      }),
    ).toHaveAttribute('href', '/settings/notifications/channels');
    // A good row has no second tier.
    expect(rowOf('ram')).not.toHaveTextContent(copy.v3.consequence.ram);
  });

  it('says everything runs well when it does, and shows who is told and which build runs', async () => {
    await render(good);
    expect(await screen.findByRole('status')).toHaveTextContent(copy.allGood);
    expect(await screen.findByText('Super Admin')).toBeInTheDocument();
    expect(screen.getByText('2026.12.11')).toBeInTheDocument();
    expect(screen.getByText('17 hours 14 minutes')).toBeInTheDocument();
    expect(screen.getByText(copy.v3.never)).toBeInTheDocument();
    expect(
      document.querySelectorAll('[data-level="warn"], [data-level="down"]'),
    ).toHaveLength(0);
  });

  it('opens the failing routes from "See the errors", and reads them only then', async () => {
    const broken: SystemStatus = {
      ...good,
      level: 'warn',
      problems: 1,
      checks: good.checks.map((check) =>
        check.key === 'errors'
          ? {
              key: 'errors',
              level: 'warn',
              code: 'some',
              params: { count: 142 },
            }
          : check,
      ),
    };
    const { calls } = await render(broken);
    await screen.findByRole('status');
    await userEvent.click(
      await screen.findByRole('button', { name: copy.v3.seeErrors }),
    );
    const dialog = await screen.findByRole('dialog');
    // The feature is named in words; the route pattern stays under it, quietly.
    expect(
      await within(dialog).findByText(/GET \/api\/reports\/:id/u),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(copy.v3.features.other),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText('relation does not exist'),
    ).toBeInTheDocument();
    expect(calls.some((call) => call.path === 'systemStatus/errors')).toBe(
      true,
    );
  });

  it('opens the detail of a row in a drawer with the range inside it', async () => {
    const { calls } = await render(good);
    await screen.findByRole('status');
    await waitFor(() => expect(rowOf('cpu')).toBeTruthy());
    // The page itself asks for the last day only.
    expect(
      calls
        .filter((call) => call.path === 'systemStatus/series')
        .every((call) => call.query?.range === '24h'),
    ).toBe(true);
    await userEvent.click(within(rowOf('cpu')).getByRole('button'));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('radiogroup', { name: copy.range.label }),
    ).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole('radio', { name: copy.range['30d'] }),
    );
    await waitFor(() =>
      expect(
        calls.some(
          (call) =>
            call.path === 'systemStatus/series' && call.query?.range === '30d',
        ),
      ).toBe(true),
    );
  });

  it('asks for a new run when "Check again" is pressed', async () => {
    const { calls } = await render(good);
    await screen.findByRole('status');
    await userEvent.click(screen.getByRole('button', { name: copy.recheck }));
    await waitFor(() =>
      expect(
        calls.some(
          (call) =>
            call.path === 'systemStatus' && call.query?.refresh === 'true',
        ),
      ).toBe(true),
    );
  });
});

describe('the summary line elsewhere', () => {
  it('stays available for the settings page', () => {
    expect(typeof useSystemStatusSummary).toBe('function');
    expect(CHECK_KEYS).toContain('storage');
    expect([enUS, viVN, zhCN].every((l) => l.systemStatus.v3.never)).toBe(true);
  });
});
