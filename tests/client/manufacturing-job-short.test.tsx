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

import enUS from '../../client/locales/en-US.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { JobRun } from '../../client/pages/manufacturing/job-card/run-screen.js';
import { WorkerView } from '../../client/pages/manufacturing/work-order/worker.js';

/** A job ended with less than asked, on a phone: what was made is confirmed, the rest is one press away, no screen is a dead end. */
let may = true;
vi.mock('../../client/routing/document-view-access.js', () => ({
  useDocumentCan: () => ({ can: may }),
}));

type Sent = { method: string; path: string; body: Record<string, unknown> };
const sent: Sent[] = [];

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

const show = (ui: React.ReactElement) =>
  renderWithApp(ui, {
    route: '/',
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: async (request) => {
      const path = new URL(request.url).pathname;
      if (request.method !== 'GET')
        sent.push({
          method: request.method,
          path,
          body: (await request.clone().json()) as Record<string, unknown>,
        });
      return answerApi(
        vi.fn(() => {
          if (path.endsWith('/process'))
            return {
              data: {
                version: 1,
                transitions: [{ name: 'submit', allowed: true }],
              },
            };
          if (path.endsWith('/rest')) return { data: { cardId: 'card-2' } };
          if (path.endsWith('/records/wo-1')) return { data: order };
          return { data: { id: 'card-2', lines: { timeLogs: [] } } };
        }),
      )(request);
    },
    services: services as never,
  });

/** The order as the card's screen reads it: one operation, 100 of 120 confirmed. */
let order: Record<string, unknown>;
const orderWith = (completedQty: string) => ({
  qty: '120',
  status: 'active',
  lines: {
    operations: [
      { id: 'r1', sequence: '1', status: 'inProgress', completedQty },
    ],
  },
});

const log = (completedQty: number) => ({
  id: 'log-1',
  employeeName: 'An',
  fromTime: '2026-12-24T01:00:00.000Z',
  toTime: '2026-12-24T02:00:00.000Z',
  completedQty,
});
const card = (patch: Record<string, unknown>) => ({
  id: 'card-1',
  workOrderId: 'wo-1',
  workOrderOperationId: 'r1',
  status: 'draft',
  workStatus: 'onHold',
  isPaused: true,
  forQuantity: '120',
  totalCompletedQty: '100',
  processLossQty: '0',
  pendingQty: '20',
  lines: { timeLogs: [log(100)] },
  ...patch,
});
const job = (
  record: Record<string, unknown>,
  onNext?: () => void,
  onStarted?: (cardId: string) => void,
) => (
  <JobRun
    onStarted={onStarted}
    record={record}
    reload={vi.fn()}
    name='Mixing'
    orderNumber='LSX-1'
    station='Mixer'
    nextName='Milling'
    planned={29}
    uom='L'
    onNext={onNext}
  />
);

afterEach(cleanup);
beforeEach(() => {
  sent.length = 0;
  order = orderWith('0');
  may = true;
});
const open = () =>
  card({
    isPaused: false,
    workStatus: 'inProgress',
    totalCompletedQty: '0',
    pendingQty: '0',
    lines: { timeLogs: [{ ...log(0), toTime: null }] },
  });
const closed = () =>
  card({ status: 'approved', workStatus: 'completed', isPaused: false });
const type = async (keys: string) => {
  for (const key of keys)
    await userEvent.click(
      document.querySelector(`[data-worker-key='${key}']`)!,
    );
};
const press = async (name: string | RegExp) =>
  userEvent.click(await screen.findByRole('button', { name }));

describe('a job short of its quantity', () => {
  it('100 of 120 asks one thing, and "later" confirms the 100 at once with 20 handed on', async () => {
    await show(job(open()));
    await press('Done');
    await type('100');
    expect(screen.getByText('20 L short')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Make it later' })).toHaveProperty(
      'ariaChecked',
      'true',
    );
    await press('Save, carry on later');
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[0]!.body).toMatchObject({
      values: { isPaused: false, pendingQty: 20 },
    });
    expect(sent[1]!.path).toMatch(/card-1\/transitions\/submit$/u);
  });

  it('the whole quantity asks nothing', async () => {
    await show(job(open()));
    await press('Done');
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it('"No more" writes the rest as loss and confirms, nothing typed as spoiled', async () => {
    await show(job(open()));
    await press('Done');
    await type('100');
    await userEvent.click(screen.getByRole('radio', { name: 'No more' }));
    await press('Save and end the operation');
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[0]!.body).toMatchObject({
      values: { pendingQty: 0, processLossQty: 20 },
    });
  });

  it('the confirmed card says what was made, and carries on with the rest into its run', async () => {
    order = orderWith('100');
    const started = vi.fn();
    await show(job(closed(), undefined, started));
    expect(await screen.findByText('100 of 120 L made')).toBeTruthy();
    expect(screen.queryByText('Paused')).toBeNull();
    await press('Make the other 20 L');
    await waitFor(() => expect(started).toHaveBeenCalledWith('card-2'));
    expect(sent[0]!.path).toMatch(/workOrders\/wo-1\/operations\/r1\/rest$/u);
    expect(sent[0]!.body).toEqual({ giveUp: false });
  });

  it('who only reads is told whom it waits for', async () => {
    order = orderWith('100');
    may = false;
    await show(job(closed()));
    expect(
      await screen.findByText(
        'Waiting for the shift lead to make a card for the other 20 L',
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: /Make the other/u }),
    ).toBeNull();
  });

  it('a change of mind needs no figure: one press and a yes', async () => {
    order = orderWith('100');
    await show(job(closed()));
    await press('Give up the other 20 L');
    await press('End the operation');
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]!.body).toEqual({ giveUp: true });
  });
});

const view = (first: string, second: Record<string, unknown>) => (
  <WorkerView
    orderId='wo-1'
    orderQty={120}
    orderNumber='LSX-1'
    orderUom='L'
    steps={[
      { key: 'r1', previous: [], values: { operationId: 'o1' } } as never,
      { key: 'r2', previous: ['r1'], values: { operationId: 'o2' } } as never,
    ]}
    rows={
      new Map<string, Record<string, unknown>>([
        [
          'r1',
          { status: 'inProgress', completedQty: first, operationId: 'o1' },
        ],
        ['r2', { operationId: 'o2', ...second }],
      ])
    }
    cards={[
      {
        id: 'card-1',
        workOrderOperationId: 'r1',
        status: 'approved',
        workStatus: 'completed',
      },
      {
        id: 'card-3',
        workOrderOperationId: 'r2',
        status: 'draft',
        workStatus: 'open',
      },
    ]}
    names={{
      operation: (id) => (id === 'o1' ? 'Mixing' : 'Milling'),
      station: () => 'Mixer',
      uom: () => 'L',
    }}
    running
    whole={null}
    onChanged={vi.fn()}
  />
);

describe('the worker screen of an order', () => {
  it('the next operation may start on what was handed over, without waiting for the whole', async () => {
    await show(view('100', { status: 'pending' }));
    expect(await screen.findByRole('button', { name: 'Start' })).toBeTruthy();
    expect(screen.queryByText('Waits for Mixing')).toBeNull();
    expect(screen.getByText('100 of 120 L made')).toBeTruthy();
  });

  it('having made all it was handed, it waits for the rest from the one before', async () => {
    await show(view('100', { status: 'inProgress', completedQty: '100' }));
    expect(
      await screen.findByText('20 L to go, waiting for Mixing'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
  });
});
