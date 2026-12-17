// @vitest-environment node
import type { Application } from '@nocobase/app-server/application';
import { expect, vi } from 'vitest';

import {
  VcbError,
  parseVcbJson,
  parseVcbXml,
  runVietcombankFetch,
  type VcbFetcher,
} from '../../server/accounting/fx-vcb.js';
import { documentRegistryToken } from '../../server/documents/registry.js';
import { numberingServiceToken } from '../../server/numbering/service.js';
import { call, connectionOf, send, test, world } from './accounting-fx-world.js';

/** The Vietcombank source (docs/design/ngoai-te.md task 2). No test calls the bank: every fetcher is a fake. */

const xml = (date: string, usd = '26,260.00') => {
  const [year, month, day] = date.split('-').map(Number);
  return `<!--For reference only. Only one request every 5 minutes!-->
<ExrateList>
  <DateTime>${month}/${day}/${year} 9:40:18 AM</DateTime>
  <Exrate CurrencyCode="USD" CurrencyName="US DOLLAR           " Buy="25,850.00" Transfer="25,880.00" Sell="${usd}" />
  <Exrate CurrencyCode="DKK" CurrencyName="DANISH KRONE        " Buy="-" Transfer="-" Sell="3,818.87" />
</ExrateList>`;
};
const json = (date: string, sell = '26180.00', count = 1) =>
  JSON.stringify({
    Count: count,
    Date: `${date}T00:00:00`,
    Data: [{ currencyCode: 'USD', cash: '0.00', transfer: '25800.00', sell }],
  });

test('the XML and JSON lists are read, a missing price leaves the currency out', () => {
  const read = parseVcbXml(xml('2026-03-05'));
  expect(read.date).toBe('2026-03-05');
  expect([...read.rates]).toEqual([['USD', 26_070]]);
  expect(() => parseVcbXml('<html>blocked</html>')).toThrow(VcbError);

  expect([...parseVcbJson(json('2026-03-05'), '2026-03-05')!.rates]).toEqual([
    ['USD', 25_990],
  ]);
  expect(parseVcbJson(json('2026-03-05', '26180.00', 0), '2026-03-05')).toBeNull();
  expect(parseVcbJson(json('2026-03-04'), '2026-03-05')).toBeNull();
  expect(parseVcbJson(json('2026-03-05', '0.00'), '2026-03-05')!.rates.size).toBe(0);
  expect(() => parseVcbJson('<html>', '2026-03-05')).toThrow(VcbError);
});

const NOW = new Date('2026-03-10T09:30:00+07:00');
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

function bank(calls: string[], answer: (url: string) => string): VcbFetcher {
  return async (url) => {
    calls.push(url);
    return answer(url);
  };
}
const published: (url: string) => string = (url) => {
  const day = /date=([\d-]+)/u.exec(url)?.[1];
  return day ? json(day) : xml('2026-03-10');
};

const contextOf = (app: Application, fetcher: VcbFetcher, now: Date) => ({
  database: () => connectionOf(app),
  type: app.container.resolve(documentRegistryToken).get('currencyExchange')!,
  numbering: app.container.resolve(numberingServiceToken),
  fetcher,
  now,
});

const rates = async (app: Application) =>
  (
    await connectionOf(app)
      .query.selectFrom('currencyExchanges')
      .select(['date', 'exchangeRate', 'code'])
      .where('fromCurrency', '=', 'USD')
      .orderBy('date')
      .execute<{ date: unknown; exchangeRate: unknown; code: string | null }>()
  ).map((row) => [
    String(row.date).slice(0, 10),
    Number(row.exchangeRate),
    row.code !== null,
  ]);

test('the job writes today and the missing days, once across processes, never over a typed rate, and recovers from a failure', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const source = async () =>
    (await call(w.admin, '/accounting/exchangeRateSource')).body.data as unknown as {
      serviceProvider: string;
      disabled: boolean;
      lastFetchAt: string | null;
      lastFetchError: string | null;
    };
  // A new company has the bank chosen and on.
  expect(await source()).toMatchObject({
    serviceProvider: 'Vietcombank',
    disabled: false,
    lastFetchAt: null,
  });

  // A rate typed by a person for one of the days.
  expect(
    (
      await call(
        w.admin,
        '/documents/currencyExchange/records',
        send({
          values: {
            date: '2026-03-08',
            fromCurrency: 'USD',
            toCurrency: 'VND',
            exchangeRate: 24_000,
            forSelling: false,
          },
        }),
      )
    ).status,
  ).toBe(201);

  // The bank does not answer: nothing is written, the page can say so.
  const down: VcbFetcher = async () => {
    throw new VcbError('timeout');
  };
  expect(await runVietcombankFetch(contextOf(app, down, NOW))).toEqual({
    status: 'failed',
    written: 0,
  });
  expect((await source()).lastFetchError).toBe('timeout');

  // Within five minutes no other run calls the bank.
  const calls: string[] = [];
  expect(
    await runVietcombankFetch(contextOf(app, bank(calls, published), later(4))),
  ).toMatchObject({ status: 'busy' });
  expect(calls).toEqual([]);

  // Two processes at once: one fetches, the other stands aside.
  const both = await Promise.all([
    runVietcombankFetch(contextOf(app, bank(calls, published), later(60))),
    runVietcombankFetch(contextOf(app, bank(calls, published), later(60))),
  ]);
  expect(both.map((run) => run.status).sort()).toEqual(['busy', 'fetched']);
  // Today from the XML once, the six other missing days of the week from the JSON.
  expect(calls).toHaveLength(7);
  expect(calls.filter((url) => url.includes('pXML'))).toHaveLength(1);
  expect(await rates(app)).toEqual([
    ['2026-03-03', 25_990, true],
    ['2026-03-04', 25_990, true],
    ['2026-03-05', 25_990, true],
    ['2026-03-06', 25_990, true],
    ['2026-03-07', 25_990, true],
    ['2026-03-08', 24_000, true],
    ['2026-03-09', 25_990, true],
    ['2026-03-10', 26_070, true],
  ]);
  expect(await source()).toMatchObject({ lastFetchError: null });

  // Nothing is missing: the bank is not asked, and the number of the day stays.
  calls.length = 0;
  expect(
    await runVietcombankFetch(
      contextOf(app, bank(calls, () => xml('2026-03-10', '29,000.00')), later(120)),
    ),
  ).toMatchObject({ status: 'nothing' });
  expect(calls).toEqual([]);

  // A voucher's rate says its day and never calls out.
  const network = vi.spyOn(globalThis, 'fetch');
  try {
    const reply = await call(
      w.admin,
      '/accounting/exchangeRate?forType=salesInvoice&from=USD&to=VND&date=2026-03-12',
    );
    expect(reply.body.data).toMatchObject({ rate: 26_070, rateDate: '2026-03-10' });
    const none = await call(
      w.admin,
      '/accounting/exchangeRate?forType=salesInvoice&from=USD&to=VND&date=2026-01-01',
    );
    expect(none.body.data).toMatchObject({ rate: 0, rateDate: null });
    // Saving the bank as the source does not try it either.
    const saved = await call(
      w.admin,
      '/accounting/exchangeRateSource',
      send({ serviceProvider: 'Vietcombank', disabled: false }, 'PUT'),
    );
    expect(saved.status).toBe(200);
    expect(network).not.toHaveBeenCalled();
  } finally {
    network.mockRestore();
  }

  // Another source, or the source off: the job does nothing.
  await connectionOf(app)
    .query.updateTable('currencyExchangeSettings')
    .set({ disabled: true })
    .where('id', '=', 'main')
    .execute();
  expect(
    await runVietcombankFetch(contextOf(app, down, later(3000))),
  ).toMatchObject({ status: 'off' });
});
