import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { addFilter, chipTexts } from './filter-chips.js';
import type { ReactElement } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';

import BackgroundJobsPage from '../../client/pages/settings/background-jobs/index.js';
import BackgroundJobsFailedDrawer from '../../client/pages/settings/background-jobs/failed-jobs.js';
import {
  durationText,
  processesOf,
  totalsOf,
  type JobsBackendStatus,
  type JobsOverview,
} from '../../client/pages/settings/background-jobs/model.js';
import enUS from '../../client/locales/en-US.js';

/**
 * System settings → Việc nền (docs/design/redis-plugins.md, "Trang Việc nền"), against answered `/api/backgroundJobs`
 * responses shaped like the route's schemas (server/routes/background-jobs.ts).
 */
const namespace = '@nocobase/background-jobs-page-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );
const copy = enUS.backgroundJobs;

const memoryOverview: JobsOverview = {
  defaultName: null,
  defaultAdapter: 'memory',
  inspectable: true,
  backends: [],
};
const redisOverview: JobsOverview = {
  defaultName: 'redis',
  defaultAdapter: 'redis',
  inspectable: true,
  backends: [
    {
      name: 'redis',
      isDefault: true,
      namespace: 'erp2',
      target: '127.0.0.1:6379/0',
      concurrency: 2,
      attempts: 3,
    },
  ],
};
const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();
const EXCEL_QUEUE = 'jobs/WyJlcnAyLmV4Y2VsIl0';
const status = (): JobsBackendStatus => ({
  ...redisOverview.backends[0]!,
  queues: [
    {
      name: EXCEL_QUEUE,
      kind: 'jobs',
      scope: 'erp2.excel',
      openedAt: minutesAgo(60),
      counts: {
        waiting: 3,
        active: 1,
        delayed: 2,
        prioritized: 1,
        failed: 2,
        completed: 40,
      },
      workers: [
        {
          process: 'web-1:101',
          address: '10.0.0.1:5000',
          ageSeconds: 3600,
          idleSeconds: 4,
        },
      ],
    },
    {
      name: 'erp2.approval',
      kind: 'schedule',
      scope: 'erp2.approval',
      openedAt: minutesAgo(60),
      counts: {
        waiting: 0,
        active: 0,
        delayed: 1,
        prioritized: 0,
        failed: 0,
        completed: 59,
      },
      workers: [
        {
          process: 'web-1:101',
          address: '10.0.0.1:5001',
          ageSeconds: 3500,
          idleSeconds: 2,
        },
        {
          process: 'worker-2:202',
          address: '10.0.0.2:5000',
          ageSeconds: 120,
          idleSeconds: 30,
        },
      ],
      schedules: [
        {
          jobName: 'sweep',
          every: 60_000,
          iterationCount: 59,
          nextRunAt: new Date(Date.now() + 30_000).toISOString(),
          lastRun: {
            jobId: 'repeat:sweep:1',
            outcome: 'failed',
            scheduledAt: minutesAgo(1),
            finishedAt: minutesAgo(1),
            error: 'Database is locked\n    at sweep (approval.ts:1:1)',
          },
        },
      ],
    },
  ],
});
const failedJobs = [
  {
    id: 'job-1',
    jobName: 'excel.task',
    failedReason: 'The file could not be written',
    stack: [
      'Error: The file could not be written',
      '    at write (excel.ts:10:5)',
    ],
    attemptsMade: 3,
    enqueuedAt: minutesAgo(10),
    finishedAt: minutesAgo(9),
  },
];

const permitted = (actions: readonly string[]) => ({
  data: {
    unrestricted: false,
    permissions: [
      { resource: { type: 'settings', id: 'jobs.backend' }, actions },
    ],
  },
});

function LocationProbe(): ReactElement {
  const location = useLocation();
  return (
    <output data-testid='location'>{`${location.pathname}${location.search}`}</output>
  );
}

async function renderJobs(
  route: string,
  answer: (call: ApiCall) => unknown,
  actions: readonly string[] = ['read', 'retry'],
) {
  const calls: ApiCall[] = [];
  const view = await renderWithApp(
    <>
      <Routes>
        <Route
          path='/settings/background-jobs'
          element={<BackgroundJobsPage />}
        >
          <Route path='failed' element={<BackgroundJobsFailedDrawer />} />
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
          return permitted(actions);
        const answered = answer(call);
        if (answered !== undefined) return answered;
        return new Response(null, { status: 404 });
      }),
    },
  );
  return { calls, view };
}

const redisAnswers =
  (overrides: (call: ApiCall) => unknown = () => undefined) =>
  (call: ApiCall) => {
    const own = overrides(call);
    if (own !== undefined) return own;
    if (call.path === 'backgroundJobs') return { data: redisOverview };
    if (call.path === 'backgroundJobs/backends/redis')
      return { data: status() };
    if (call.path === 'backgroundJobs/backends/redis/failedJobs')
      return {
        data: failedJobs,
        meta: { total: failedJobs.length, offset: 0, limit: 20 },
      };
    return undefined;
  };

describe('background jobs model', () => {
  it('adds up the queues and groups worker connections by process', () => {
    const queues = status().queues;
    expect(totalsOf(queues)).toEqual({
      waiting: 4,
      delayed: 3,
      active: 1,
      failed: 2,
      failedQueues: 1,
      workers: 3,
      processes: 2,
    });
    expect(processesOf(queues)).toEqual([
      {
        process: 'web-1:101',
        scopes: ['erp2.excel', 'erp2.approval'],
        ageSeconds: 3600,
        idleSeconds: 2,
      },
      {
        process: 'worker-2:202',
        scopes: ['erp2.approval'],
        ageSeconds: 120,
        idleSeconds: 30,
      },
    ]);
  });

  it('says a length of time in its largest whole unit', () => {
    expect(durationText(59, 'en-US')).toBe('59 seconds');
    expect(durationText(3600, 'en-US')).toBe('1 hour');
    expect(durationText(90_000, 'en-US')).toBe('1 day');
  });
});

describe('System settings → Background jobs', () => {
  it('on the memory backend says work runs in one process, with nothing to watch or retry', async () => {
    const { calls } = await renderJobs('/settings/background-jobs', (call) =>
      call.path === 'backgroundJobs' ? { data: memoryOverview } : undefined,
    );
    expect(await screen.findByText(copy.memory.title)).toBeInTheDocument();
    expect(screen.getByText(copy.memory.description)).toBeInTheDocument();
    expect(screen.getByText('jobs.default: redis')).toBeInTheDocument();
    expect(screen.getByText(copy.facts.memory)).toBeInTheDocument();
    expect(document.querySelector('[data-slot="stat-strip"]')).toBeNull();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(
      calls.some((call) => call.path.startsWith('backgroundJobs/backends')),
    ).toBe(false);
  });

  it('shows the backend, its queues, schedules and worker processes, without figure tiles', async () => {
    await renderJobs('/settings/background-jobs', redisAnswers());
    // The page opens with the queues; the address of Redis is a setting of the deployment, never printed for a user.
    await screen.findAllByRole('table');
    expect(screen.queryByText('127.0.0.1:6379/0')).toBeNull();
    // The counts are on each queue's row (docs/design/table.md, "Số liệu trên trang danh sách", 2026-11-22).
    expect(document.querySelector('[data-slot="stat-strip"]')).toBeNull();

    // Queues, schedules and workers are three tabs (docs/design/lam-lai-ky-thuat.md); the queues tab opens first.
    const user = userEvent.setup();
    const [queues] = screen.getAllByRole('table');
    const excel = within(queues!).getByRole('row', { name: /erp2\.excel/u });
    expect(
      within(excel).getByText(enUS.technical.jobs.kinds.jobs),
    ).toBeInTheDocument();
    // Waiting counts the prioritized jobs too: 3 + 1.
    expect(within(excel).getByText('4')).toBeInTheDocument();
    await user.click(
      screen.getByRole('radio', { name: enUS.technical.jobs.tabSchedules }),
    );
    const [schedules] = await screen.findAllByRole('table');
    const sweep = within(schedules!).getByRole('row', { name: /sweep/u });
    expect(within(sweep).getByText('Every 1 minute')).toBeInTheDocument();
    expect(within(sweep).getByText(copy.schedules.failed)).toBeInTheDocument();
    expect(within(sweep).getByText('Database is locked')).toBeInTheDocument();
    await user.click(
      screen.getByRole('radio', { name: enUS.technical.jobs.tabWorkers }),
    );
    const [workers] = await screen.findAllByRole('table');
    expect(within(workers!).getAllByRole('row')).toHaveLength(3);
    expect(within(workers!).getByText('web-1:101')).toBeInTheDocument();
  });

  it('filters the queues to those with failed jobs by the "Failed" count, and reads an old preset link', async () => {
    await renderJobs('/settings/background-jobs', redisAnswers());
    const user = userEvent.setup();
    await screen.findAllByRole('table');
    // Only the queue table filters: one Filter button on the page.
    const editor = await addFilter(copy.queues.failed, user);
    await user.type(
      within(editor).getByRole('textbox', {
        name: `Value of ${copy.queues.failed}`,
      }),
      '0{Enter}',
    );
    await user.click(within(editor).getByRole('button', { name: 'Done' }));
    expect(
      decodeURIComponent(screen.getByTestId('location').textContent ?? ''),
    ).toContain('"field":"failed","op":"gt","value":"0"');
    expect(chipTexts()).toEqual([`${copy.queues.failed} greater than 0`]);
    const [queues] = screen.getAllByRole('table');
    await waitFor(() =>
      expect(
        within(queues!).queryByRole('row', { name: /erp2\.approval/u }),
      ).not.toBeInTheDocument(),
    );
    expect(
      within(queues!).getByRole('row', { name: /erp2\.excel/u }),
    ).toBeInTheDocument();
  });

  it('opens a queue’s failed jobs from the row menu and retries one', async () => {
    const { calls, view } = await renderJobs(
      '/settings/background-jobs',
      redisAnswers((call) =>
        call.method === 'POST'
          ? new Response(null, { status: 204 })
          : undefined,
      ),
    );
    const user = userEvent.setup();
    const [queues] = await screen.findAllByRole('table');
    await within(queues!).findByText('erp2.excel');
    await user.click(
      within(queues!).getByRole('button', {
        name: copy.queues.actions.replace('{{name}}', 'erp2.excel'),
      }),
    );
    await user.click(
      await screen.findByRole('menuitem', { name: copy.queues.viewFailed }),
    );
    const drawer = await screen.findByRole('dialog', {
      name: copy.failed.title,
    });
    expect(screen.getByTestId('location')).toHaveTextContent(
      `/settings/background-jobs/failed?backend=redis&queue=${encodeURIComponent(EXCEL_QUEUE)}`,
    );
    expect(
      await within(drawer).findByText('The file could not be written'),
    ).toBeInTheDocument();
    expect(
      within(drawer).getByText(/^Queue erp2\.excel\./u),
    ).toBeInTheDocument();
    expect(within(drawer).getByText('3 attempts')).toBeInTheDocument();
    await user.click(
      within(drawer).getByRole('button', { name: copy.failed.stack }),
    );
    expect(
      await within(drawer).findByText(/at write \(excel\.ts:10:5\)/u),
    ).toBeInTheDocument();

    await user.click(
      within(drawer).getByRole('button', { name: copy.failed.retry }),
    );
    await waitFor(() =>
      expect(calls.filter((call) => call.method === 'POST')).toEqual([
        {
          method: 'POST',
          path: 'backgroundJobs/backends/redis/failedJobs/job-1/retry',
          json: { queue: EXCEL_QUEUE },
        },
      ]),
    );
    await waitFor(() =>
      expect(view.toasts()).toEqual([
        expect.objectContaining({
          type: 'success',
          title: 'Job excel.task is waiting again',
        }),
      ]),
    );
  });

  it('reports a job that is no longer failed instead of retrying it', async () => {
    const { view } = await renderJobs(
      `/settings/background-jobs/failed?backend=redis&queue=${encodeURIComponent(EXCEL_QUEUE)}`,
      redisAnswers((call) =>
        call.method === 'POST'
          ? Response.json(
              {
                error: {
                  code: 400,
                  reason: 'JOB_NOT_FAILED',
                  domain: 'backgroundJobs',
                  message: 'Job "job-1" has not failed.',
                },
              },
              { status: 400 },
            )
          : undefined,
      ),
    );
    const drawer = await screen.findByRole('dialog', {
      name: copy.failed.title,
    });
    await userEvent.click(
      await within(drawer).findByRole('button', { name: copy.failed.retry }),
    );
    await waitFor(() =>
      expect(view.toasts()).toEqual([
        expect.objectContaining({
          type: 'error',
          title: copy.failed.notFailed,
        }),
      ]),
    );
  });

  it('hides Retry from a viewer who may only read', async () => {
    await renderJobs(
      `/settings/background-jobs/failed?backend=redis&queue=${encodeURIComponent(EXCEL_QUEUE)}`,
      redisAnswers(),
      ['read'],
    );
    const drawer = await screen.findByRole('dialog', {
      name: copy.failed.title,
    });
    expect(
      await within(drawer).findByText('The file could not be written'),
    ).toBeInTheDocument();
    expect(
      within(drawer).queryByRole('button', { name: copy.failed.retry }),
    ).not.toBeInTheDocument();
  });

  it('says Redis cannot be reached when the backend answers 503', async () => {
    await renderJobs(
      '/settings/background-jobs',
      redisAnswers((call) =>
        call.path === 'backgroundJobs/backends/redis'
          ? Response.json(
              {
                error: {
                  code: 503,
                  reason: 'REDIS_UNAVAILABLE',
                  domain: 'backgroundJobs',
                  message: 'Redis is unavailable.',
                },
              },
              { status: 503 },
            )
          : undefined,
      ),
    );
    expect(await screen.findByText(copy.unavailable.title)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
