// Approving from the Inbox waits five seconds and can be undone; leaving the page sends what waits
// (docs/design/inbox-redo.md, "Duyệt nhanh").
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import packageMetadata from '../../package.json' with { type: 'json' };
import locales from '../../client/locales/index.js';
import {
  UNDO_MS,
  useDeferredApprovals,
} from '../../client/extensions/nocobase-inbox/deferred-context.ts';
import { DeferredApprovalsProvider } from '../../client/extensions/nocobase-inbox/deferred-decisions.tsx';

const calls: ApiCall[] = [];
const api = vi.fn((call: ApiCall) => {
  calls.push(call);
  return { data: {} };
});

function Probe() {
  const { defer, waiting } = useDeferredApprovals();
  return (
    <>
      <button
        type='button'
        onClick={() =>
          defer([{ taskId: 't1', title: 'A-2026-1', comment: '' }])
        }
      >
        approve
      </button>
      <output data-testid='waiting'>{[...waiting].join(',')}</output>
    </>
  );
}

const render = () =>
  renderWithApp(
    <DeferredApprovalsProvider>
      <Probe />
    </DeferredApprovalsProvider>,
    {
      route: '/inbox',
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: locales },
      fetch: answerApi(api),
    },
  );

const approvals = () => calls.filter((call) => call.path.endsWith('/approve'));

beforeEach(() => {
  calls.length = 0;
  api.mockClear();
});
afterEach(() => vi.useRealTimers());

it('marks the row at once, sends after the undo window, only once', async () => {
  const view = await render();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  fireEvent.click(screen.getByText('approve'));
  expect(screen.getByTestId('waiting')).toHaveTextContent('t1');
  await act(async () => {
    await vi.advanceTimersByTimeAsync(UNDO_MS - 500);
  });
  expect(approvals()).toHaveLength(0);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });
  expect(approvals()).toHaveLength(1);
  expect(approvals()[0]).toMatchObject({
    method: 'POST',
    path: 'approvals/tasks/t1/approve',
  });
  expect(screen.getByTestId('waiting')).toHaveTextContent('');
  view.unmount();
  expect(approvals()).toHaveLength(1);
});

it('sends what waits at once when the page is left, with keepalive', async () => {
  const keepalive = vi.fn(async () => new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', keepalive);
  try {
    const view = await render();
    fireEvent.click(screen.getByText('approve'));
    view.unmount();
    expect(keepalive).toHaveBeenCalledTimes(1);
    expect(keepalive.mock.calls[0]).toMatchObject([
      expect.stringContaining('/approve'),
      { keepalive: true, method: 'POST' },
    ]);
  } finally {
    vi.unstubAllGlobals();
  }
});
