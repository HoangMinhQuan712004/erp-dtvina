// @vitest-environment jsdom
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RecordPageContextValue } from '#components/record-page/context';

import enUS from '../../client/locales/en-US.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { JobCardRunPanel } from '../../client/pages/manufacturing/job-card/run-panel.js';

/**
 * The start, pause and end of a run of a job card all write through one operation key (`useSubmission`, submission.md): the
 * server refuses a write without an `Idempotency-Key` (OPERATION_KEY_REQUIRED), which is how the finish sheet once failed.
 */
const sent: {
  method: string;
  path: string;
  key: string | null;
  body: unknown;
}[] = [];
const api = vi.fn(({ method, path }: { method: string; path: string }) => {
  if (method === 'GET' && path.startsWith('documents/uom')) return { data: [] };
  return { data: [] };
});

const services = (app: {
  container: {
    singleton: (token: unknown, factory: (resolver: never) => unknown) => void;
  };
}) =>
  app.container.singleton(
    authorizationClientToken,
    ((resolver: { resolve: (token: unknown) => never }) =>
      new AuthorizationClient(resolver.resolve(apiClientToken))) as never,
  );

const pageOf = (record: Record<string, unknown>): RecordPageContextValue =>
  ({
    bundle: { record },
    editable: true,
    reload: vi.fn(),
  }) as unknown as RecordPageContextValue;

const base = {
  id: 'card-1',
  status: 'draft',
  isPaused: false,
  forQuantity: '50',
  totalCompletedQty: '0',
  pendingQty: '0',
  operationId: 'op-1',
  workOrderId: 'wo-1',
  uomId: 'u1',
};
const running = {
  ...base,
  lines: {
    timeLogs: [
      {
        id: 'log-1',
        employeeName: null,
        fromTime: new Date(Date.now() - 30 * 60000).toISOString(),
        toTime: null,
        completedQty: '0',
      },
    ],
  },
};

const show = (record: Record<string, unknown>) =>
  renderWithApp(<JobCardRunPanel page={pageOf(record)} />, {
    route: '/',
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: async (request) => {
      if (request.method === 'PATCH')
        sent.push({
          method: request.method,
          path: new URL(request.url).pathname,
          key: request.headers.get('Idempotency-Key'),
          body: await request.clone().json(),
        });
      return answerApi(api)(request);
    },
    services: services as never,
  });

afterEach(cleanup);
beforeEach(() => {
  sent.length = 0;
  api.mockClear();
});

describe('the run buttons of a job card', () => {
  it('Start run writes with an operation key', async () => {
    await show(base);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Start run' }),
    );
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.path).toMatch(/documents\/jobCard\/records\/card-1$/u);
    expect(sent[0]!.key).toBeTruthy();
    expect(sent[0]!.body).toMatchObject({ values: { isPaused: false } });
  });

  it('Pause writes with an operation key', async () => {
    await show(running);
    await userEvent.click(await screen.findByRole('button', { name: 'Pause' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.key).toBeTruthy();
    expect(sent[0]!.body).toMatchObject({ values: { isPaused: true } });
  });

  it('End run, then Write run, sends the good count and the pending quantity with an operation key', async () => {
    await show(running);
    await userEvent.click(
      await screen.findByRole('button', { name: 'End run' }),
    );
    await userEvent.click(
      await screen.findByRole('button', { name: /Write run/u }),
    );
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.key).toBeTruthy();
    expect(sent[0]!.body).toMatchObject({
      values: { isPaused: false, pendingQty: 0 },
    });
  });
  it('a good count below what is left puts the rest in "left for another card"; the loss stays 0 unless it is typed (job_card.js complete_job_card)', async () => {
    await show({ ...running, forQuantity: '100' });
    await userEvent.click(
      await screen.findByRole('button', { name: 'End run' }),
    );
    const good = await screen.findByRole('textbox', { name: /^Good count/u });
    await userEvent.clear(good);
    await userEvent.type(good, '60');
    await userEvent.click(
      await screen.findByRole('button', { name: /Save, carry on later/u }),
    );
    await waitFor(() => expect(sent).toHaveLength(1));
    // The server works the loss out as for - made - pending: 100 - 60 - 40 = 0.
    expect(sent[0]!.body).toMatchObject({ values: { pendingQty: 40 } });
  });

  it('with the whole quantity made and no run open there is no Start run button', async () => {
    await show({ ...base, forQuantity: '50', totalCompletedQty: '50' });
    expect(screen.queryByRole('button', { name: 'Start run' })).toBeNull();
  });
});
