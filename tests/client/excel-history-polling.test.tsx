// perf-client.md P1: the Excel history reads its list again every two seconds only while one of its tasks runs and
// the tab is visible. A hidden tab sends nothing; showing it again reads once at once and resumes the two seconds.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ExcelHistory } from '../../client/pages/excel/history.js';
import enUS from '../../client/locales/en-US.js';

const namespace = '@nocobase/excel-history-polling-test';
const options = {
  namespace,
  namespaces: { [namespace]: { 'en-US': async () => ({ default: enUS }) } },
};

const task = (status: string) => ({
  id: 't1',
  kind: 'export',
  seq: null,
  typeKey: 'A',
  status,
  userId: 'u1',
  userName: 'Lan',
  fileName: null,
  hasFile: false,
  hasErrors: false,
  total: 100,
  processed: 10,
  counts: {},
  options: { typeTitle: 'Orders' },
  message: null,
  createdAt: '2026-11-23T03:00:00.000Z',
  startedAt: '2026-11-23T03:00:00.000Z',
  finishedAt: null,
  undoneAt: null,
  undoneById: null,
});

let status = 'running';
let listReads = 0;
const api = vi.fn(({ path }: { path: string }) => {
  if (path === 'excel/tasks')
    return { data: [task(status)], meta: { total: 1 } };
  if (path === 'excel/types') return { data: [] };
  return new Response(null, { status: 404 });
});

const answer = answerApi(api);
/** Counts the list requests the page sends, whether or not they are answered before the next one. */
const countingFetch = (request: Request): Promise<Response> => {
  if (new URL(request.url).pathname.endsWith('/api/excel/tasks'))
    listReads += 1;
  return answer(request);
};

let visibility: DocumentVisibilityState = 'visible';
function setVisibility(next: DocumentVisibilityState): void {
  visibility = next;
  document.dispatchEvent(new Event('visibilitychange'));
}

async function advance(ms: number): Promise<void> {
  await act(() => vi.advanceTimersByTimeAsync(ms));
}

beforeEach(() => {
  status = 'running';
  listReads = 0;
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(
    () => visibility,
  );
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Excel history polling (perf-client.md P1)', () => {
  it('reads every two seconds while a task runs, nothing while the tab is hidden, once on return', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await renderWithApp(<ExcelHistory scope='mine' />, {
      ...options,
      route: '/excel',
      fetch: countingFetch,
    });
    await screen.findByText('Orders', { selector: 'a' });
    const first = listReads;
    expect(first).toBe(1);

    for (let step = 0; step < 5; step += 1) await advance(2_000);
    const visibleReads = listReads - first;
    expect(visibleReads).toBe(5);

    act(() => setVisibility('hidden'));
    const hiddenStart = listReads;
    for (let step = 0; step < 30; step += 1) await advance(2_000);
    expect(listReads - hiddenStart).toBe(0);

    act(() => setVisibility('visible'));
    await advance(0);
    expect(listReads - hiddenStart).toBe(1);
    await advance(2_000);
    await advance(2_000);
    expect(listReads - hiddenStart).toBe(3);
  });

  it('stops once no task runs', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    status = 'completed';
    await renderWithApp(<ExcelHistory scope='mine' />, {
      ...options,
      route: '/excel',
      fetch: countingFetch,
    });
    await screen.findByText('Orders', { selector: 'a' });
    await advance(10_000);
    expect(listReads).toBe(1);
  });
});
