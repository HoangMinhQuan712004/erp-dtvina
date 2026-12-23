import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const NOW = Date.parse('2026-12-23T06:00:00Z');
const HOUR = 3_600_000;

/** The server of `operation-receipt.ts`: a key more than a minute ahead or a day old is refused, others are kept once. */
function server(saved: Map<string, number>) {
  return vi.fn((_url: unknown, init?: RequestInit) => {
    const date = { date: new Date(NOW).toUTCString() };
    const key = new Headers(init?.headers).get('Idempotency-Key');
    if (!key) return Promise.resolve(new Response('{}', { headers: date }));
    const issued = Number(key.split('.')[0]);
    const reason =
      issued > NOW + 60_000
        ? 'OPERATION_CLOCK_SKEW'
        : issued + 24 * HOUR <= NOW
          ? 'OPERATION_EXPIRED'
          : '';
    if (reason)
      return Promise.resolve(
        new Response(JSON.stringify({ error: { reason } }), {
          status: 400,
          headers: date,
        }),
      );
    saved.set(key, (saved.get(key) ?? 0) + 1);
    return Promise.resolve(new Response('{}', { headers: date }));
  });
}

async function install(deviceTime: number, saved: Map<string, number>) {
  vi.setSystemTime(deviceTime);
  vi.stubGlobal('window', {
    fetch: server(saved),
    location: new URL('http://app.test/main/'),
  });
  const clock = await import('../../client/lib/server-clock.js');
  clock.installServerClock();
  return clock;
}

const write = (key: string) =>
  window.fetch('/main/api/items', {
    method: 'POST',
    headers: { 'Idempotency-Key': key },
  });

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  const store = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

for (const [name, gap] of [
  ['10 minutes fast', HOUR / 6],
  ['7 hours fast', 7 * HOUR],
  ['2 days slow', -48 * HOUR],
] as const) {
  test(`a device ${name} saves once`, async () => {
    const saved = new Map<string, number>();
    const clock = await install(NOW + gap, saved);
    // A key of the library's (device time), before any answer was read: refused, then sent again on the server's time.
    const early = `${Date.now()}.11111111-1111-4111-8111-111111111111`;
    expect((await write(early)).status).toBe(200);
    // Pressing save again sends the same operation.
    expect((await write(early)).status).toBe(200);
    expect([...saved.values()]).toEqual([2]);
    // A key made after the gap is known goes through at once.
    expect((await write(clock.operationKey())).status).toBe(200);
    expect(saved.size).toBe(2);
  });
}

test('an old operation with a right clock stays refused', async () => {
  const saved = new Map<string, number>();
  await install(NOW, saved);
  await window.fetch('/main/api/items');
  const old = `${NOW - 48 * HOUR}.22222222-2222-4222-8222-222222222222`;
  expect((await write(old)).status).toBe(400);
  expect(saved.size).toBe(0);
});

test('a slow answer does not move a right clock', async () => {
  const clock = await install(NOW, new Map());
  await window.fetch('/main/api/items');
  // Sent six minutes ago, stamped by the server as it left: the middle of the trip says 3 minutes off.
  clock.sampleClock(new Date(NOW).toUTCString(), Date.now() - 6 * 60_000);
  expect(clock.clockOffset()).toBe(0);
});
