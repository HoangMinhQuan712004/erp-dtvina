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
import type { ReactElement } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';

import BackgroundJobsPage from '../../client/pages/settings/background-jobs/index.js';
import BackgroundJobsFailedDrawer from '../../client/pages/settings/background-jobs/failed-jobs.js';
import {
  durationText,
  doneTotal,
  longestWaitSeconds,
  queueRowsOf,
  rowsByActivity,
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
const v3 = enUS.technical.jobs.v3;
const REASONS: Record<string, string> = {
  'job-1': 'The file could not be written',
  'job-2': 'Recipient was deleted',
};
const findJob = async (id: string): Promise<HTMLElement> =>
  (await screen.findByText(REASONS[id]!)).closest('tr') as HTMLElement;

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
  doneByQueue: { [EXCEL_QUEUE]: 40, 'erp2.approval': 5 },
  doneByHour: Array.from({ length: 24 }, (_, hour) => ({
    at: Date.now() - (23 - hour) * 3_600_000,
    count: hour === 23 ? 45 : 0,
  })),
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
      oldestWaitingAt: minutesAgo(5),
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
    requestedBy: 'u-1',
    requestedByName: 'Trần Minh Đức',
  },
  {
    id: 'job-2',
    jobName: 'excel.task',
    failedReason: 'Recipient was deleted',
    stack: [],
    attemptsMade: 3,
    enqueuedAt: minutesAgo(8),
    finishedAt: minutesAgo(7),
    requestedByName: null,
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

  it('finds the longest wait, adds up the day, puts busy queues first and splits into runs', () => {
    const current = status();
    expect(
      longestWaitSeconds(current.queues, Date.now()),
    ).toBeGreaterThanOrEqual(299);
    expect(longestWaitSeconds([], Date.now())).toBeNull();
    expect(doneTotal(current)).toBe(45);
    const rows = queueRowsOf(
      [
        { ...current.queues[1]!, scope: 'a.quiet', name: 'a.quiet' },
        ...current.queues,
        // A second queue of the same scope (its schedule) is added into the row.
        {
          ...current.queues[0]!,
          name: 'second',
          counts: {
            ...current.queues[0]!.counts,
            waiting: 10,
            prioritized: 0,
            active: 0,
          },
        },
      ],
      current.doneByQueue ?? {},
    );
    const order = rowsByActivity(rows, (row) => row.scope);
    expect(order.map((row) => row.scope)).toEqual([
      'erp2.excel',
      'a.quiet',
      'erp2.approval',
    ]);
    expect(order[0]).toEqual({
      scope: 'erp2.excel',
      waiting: 14,
      active: 1,
      done: 40,
    });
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

  it('shows the verdict, four figures, the failed jobs with who asked, and every queue as a row of three numbers', async () => {
    await renderJobs('/settings/background-jobs', redisAnswers());
    // The address of Redis is a setting of the deployment, never printed for a user.
    await screen.findByText(v3.failedOthersOk_other.replace('{{count}}', '2'));
    expect(screen.queryByText('127.0.0.1:6379/0')).toBeNull();
    // Waiting counts the prioritized jobs too (3 + 1), then the longest wait; running; done in 24 hours (40 + 5).
    expect(screen.getAllByText(v3.tiles.waiting).length).toBeGreaterThan(0);
    expect(screen.getByText(/longest wait \d+ minutes?/u)).toBeInTheDocument();
    expect(screen.getByText('45')).toBeInTheDocument();
    expect(screen.getByTestId('done-by-hour')).toBeInTheDocument();
    // The failed job: why, tries, and the person.
    const failed = within(await findJob('job-1'));
    expect(
      failed.getByText('The file could not be written'),
    ).toBeInTheDocument();
    expect(failed.getByText(/attempt 3\/3/u)).toBeInTheDocument();
    expect(failed.getByText('Trần Minh Đức')).toBeInTheDocument();
    // A job nobody asked for (or one queued before this was kept) has a dash.
    const other = await findJob('job-2');
    expect(within(other).getByText('—')).toBeInTheDocument();
    // Every queue is a row; the ones with work come first and carry their three numbers.
    const queueRow = document
      .querySelector('th [title="erp2.excel"], span[title="erp2.excel"]')!
      .closest('tr') as HTMLElement;
    const cells = within(queueRow)
      .getAllByRole('cell')
      .map((c) => c.textContent);
    expect(cells.slice(1)).toEqual(['4', '1', '40']);
    expect(
      document.querySelector('span[title="erp2.approval"]'),
    ).not.toBeNull();
  });

  it('opens the worker processes from their figure', async () => {
    await renderJobs('/settings/background-jobs', redisAnswers());
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: new RegExp(v3.tiles.processes, 'u'),
      }),
    );
    const sheet = await screen.findByTestId('technical-detail');
    expect(within(sheet).getByText('web-1:101')).toBeInTheDocument();
    expect(within(sheet).getByText('worker-2:202')).toBeInTheDocument();
  });

  it('retries a failed job in its row', async () => {
    const { calls, view } = await renderJobs(
      '/settings/background-jobs',
      redisAnswers((call) =>
        call.method === 'POST'
          ? new Response(null, { status: 204 })
          : undefined,
      ),
    );
    const user = userEvent.setup();
    const row = await findJob('job-1');
    await user.click(
      await within(row).findByRole('button', { name: v3.failed.retry }),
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
        expect.objectContaining({ type: 'success' }),
      ]),
    );
  });

  it('skips a failed job only after the question is answered', async () => {
    const { calls } = await renderJobs(
      '/settings/background-jobs',
      redisAnswers((call) =>
        call.method === 'POST'
          ? new Response(null, { status: 204 })
          : undefined,
      ),
    );
    const user = userEvent.setup();
    const row = await findJob('job-1');
    await user.click(
      await within(row).findByRole('button', {
        name: copy.queues.actions.replace(
          '{{name}}',
          'Excel import and export',
        ),
      }),
    );
    await user.click(
      await screen.findByRole('menuitem', { name: v3.failed.skip }),
    );
    const dialog = await screen.findByRole('alertdialog');
    expect(calls.filter((call) => call.method === 'POST')).toEqual([]);
    await user.click(
      within(dialog).getByRole('button', { name: v3.failed.skip }),
    );
    await waitFor(() =>
      expect(calls.filter((call) => call.method === 'POST')).toEqual([
        {
          method: 'POST',
          path: 'backgroundJobs/backends/redis/failedJobs/job-1/discard',
          json: { queue: EXCEL_QUEUE },
        },
      ]),
    );
  });

  it('opens the whole error of a queue’s failed jobs in the drawer from the job’s name', async () => {
    const user = userEvent.setup();
    await renderJobs('/settings/background-jobs', redisAnswers());
    const row = await findJob('job-1');
    await user.click(
      within(row).getByRole('link', {
        name: new RegExp(`^${v3.failed.detail.split('{{name}}')[0]}`, 'u'),
      }),
    );
    const drawer = await screen.findByRole('dialog', {
      name: copy.failed.title,
    });
    expect(screen.getByTestId('location')).toHaveTextContent(
      `/settings/background-jobs/failed?backend=redis&queue=${encodeURIComponent(EXCEL_QUEUE)}`,
    );
    await user.click(
      within(drawer).getByRole('button', { name: copy.failed.stack }),
    );
    expect(
      await within(drawer).findByText(/at write \(excel\.ts:10:5\)/u),
    ).toBeInTheDocument();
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
      (
        await within(drawer).findAllByRole('button', {
          name: copy.failed.retry,
        })
      )[0]!,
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
