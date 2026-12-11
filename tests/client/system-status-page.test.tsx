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
import type { ReactElement } from 'react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';

import {
  useSystemStatusSummary,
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
    { key: 'disk', level: 'ok', code: 'ok', params: { percent: 52, gigabytes: 80 } },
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
    { key: 'disk', level: 'ok', code: 'ok', params: { percent: 40, gigabytes: 60 } },
  ],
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
        if (call.path.startsWith('systemStatus'))
          return status instanceof Response ? status : { data: status };
        return new Response(null, { status: 404 });
      }),
    },
  );
  return { ...view, calls };
}

const find = (name: string): AppClientRegisteredRoute => {
  const walk = (
    nodes: readonly AppClientRegisteredRoute[],
  ): AppClientRegisteredRoute | undefined => {
    for (const node of nodes) {
      if (node.name === name) return node;
      const nested = walk(node.children ?? []);
      if (nested) return nested;
    }
    return undefined;
  };
  return walk(routes)!;
};

describe('the page', () => {
  it('says how many things need a look and lists the broken ones first', async () => {
    await render(troubled);
    expect(
      await screen.findByRole('heading', { name: '2 things need a look' }),
    ).toBeInTheDocument();
    const rows = within(
      screen.getByRole('list', { name: copy.list }),
    ).getAllByRole('listitem');
    expect(rows).toHaveLength(6);
    expect(rows[0]).toHaveAttribute('data-check', 'jobs');
    expect(rows[0]).toHaveTextContent(copy.levels.down);
    expect(rows[0]).toHaveTextContent(copy.details.jobs.noWorker);
    expect(rows[1]).toHaveAttribute('data-check', 'email');
    expect(rows[1]).toHaveTextContent(copy.levels.warn);
    expect(rows[2]).toHaveTextContent(copy.levels.ok);
    // Never the middle dot the owner rejected, and no bucket, address or key.
    expect(document.body.textContent).not.toContain('·');
  });

  it('says everything runs well when it does', async () => {
    await render(good);
    expect(
      await screen.findByRole('heading', { name: copy.allGood }),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveAttribute('data-level', 'ok');
  });

  it('gives each row the screen that deals with it, and none where there is none', async () => {
    await render(troubled);
    await screen.findByRole('heading', { name: '2 things need a look' });
    const rows = screen.getAllByRole('listitem');
    const row = (key: string) =>
      rows.find((item) => item.getAttribute('data-check') === key)!;
    expect(
      within(row('jobs')).getByRole('link', { name: copy.actions.jobs }),
    ).toHaveAttribute('href', '/settings/background-jobs');
    expect(
      within(row('email')).getByRole('link', {
        name: copy.actions.emailSettings,
      }),
    ).toHaveAttribute('href', '/settings/notifications/channels');
    expect(
      within(row('storage')).getByRole('link', {
        name: copy.actions.storage,
      }),
    ).toHaveAttribute('href', expect.stringContaining('/settings/'));
    expect(
      within(row('ai')).getByRole('link', { name: copy.actions.ai }),
    ).toBeInTheDocument();
    // A backup and the disk are looked after on the server.
    expect(within(row('backup')).queryByRole('link')).toBeNull();
    expect(within(row('disk')).queryByRole('link')).toBeNull();
  });

  it('sends failed email to its log', async () => {
    await render({
      ...good,
      level: 'warn',
      problems: 1,
      checks: good.checks.map((check) =>
        check.key === 'email'
          ? { ...check, level: 'warn', code: 'someFailed', params: { count: 3 } }
          : check,
      ),
    });
    await screen.findByRole('heading', { name: '1 thing needs a look' });
    const row = screen
      .getAllByRole('listitem')
      .find((item) => item.getAttribute('data-check') === 'email')!;
    expect(row).toHaveTextContent('3 emails failed in the last 24 hours.');
    expect(
      within(row).getByRole('link', { name: copy.actions.emailLog }),
    ).toHaveAttribute('href', '/settings/notifications/history');
  });

  it('asks for a new run when "Check again" is pressed', async () => {
    const user = userEvent.setup();
    const { calls } = await render(good);
    await screen.findByRole('heading', { name: copy.allGood });
    const asked = () =>
      calls.filter((call) => call.path.startsWith('systemStatus'));
    expect(asked()).toHaveLength(1);
    expect(asked()[0]!.query).toBeUndefined();
    await user.click(screen.getAllByRole('button', { name: copy.recheck })[0]!);
    await waitFor(() => expect(asked()).toHaveLength(2));
    expect(asked()[1]!.query).toEqual({ refresh: 'true' });
  });

  it('lists the seven technical screens, only those the viewer may open', async () => {
    const { unmount } = await render(good);
    const block = await screen.findByRole('region', {
      name: copy.technical,
    });
    const links = within(block).getAllByRole('link');
    expect(links).toHaveLength(7);
    for (const link of links)
      expect(link.getAttribute('href')).toMatch(/^\/settings\//u);
    unmount();
    await render(good, [find('backgroundJobs'), find('plugins')]);
    const fewer = await screen.findByRole('region', { name: copy.technical });
    expect(within(fewer).getAllByRole('link')).toHaveLength(5);
    expect(
      within(fewer).queryByText(copy.technicalLinks.backgroundJobs),
    ).toBeNull();
  });

  it('shows a refused or failed read as an error with a retry, not an empty page', async () => {
    await render(
      new Response(JSON.stringify({ error: { reason: 'FORBIDDEN' } }), {
        status: 403,
        headers: { 'content-type': 'application/json' },
      }),
    );
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: copy.list })).toBeNull();
  });
});

describe('the summary hook', () => {
  function Probe({ enabled }: { enabled: boolean }): ReactElement {
    const summary = useSystemStatusSummary(enabled);
    return <output aria-label='summary'>{JSON.stringify(summary ?? null)}</output>;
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
