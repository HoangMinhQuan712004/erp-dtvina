import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentType } from '../documents/registry.js';
import { searchTextOf } from '../documents/search.js';
import type { NumberingService } from '../numbering/service.js';
import { readCompany } from './company.js';
import { companyToday } from './company-today.js';
import { addDays } from './date-math.js';
import { exchangeName } from './fx-rules.js';
import { VIETCOMBANK, readSourceSettings } from './fx.js';
import { roundTo } from './posting-math.js';
import { dateText } from './records.js';

/**
 * The rates of Vietcombank, fetched by the server ahead of the vouchers (docs/design/ngoai-te.md, decision 6;
 * ngoai-te-dac-ta.md 3): a job of every process runs hourly from 08:30, today from the XML the bank publishes, the missing
 * days of the last week from the JSON address its website calls. A day that already has a rate is never written again, a
 * typed one included. Opening or saving a voucher never calls the bank.
 *
 * The rate is the average of the transfer buying price and the selling price (TT99, TK 413 1.2.1); a currency without one of
 * the two is left out. The addresses are fixed here: a person cannot type them.
 */

const XML_URL =
  'https://portal.vietcombank.com.vn/Usercontrols/TVPortal.TyGia/pXML.aspx?b=10';
const JSON_URL = 'https://www.vietcombank.com.vn/api/exchangerates';
const TIMEOUT_MS = 10_000;
const MAX_BYTES = 256 * 1024;
/** The XML says "Only one request every 5 minutes": one run of any process claims this long. */
const CLAIM_MS = 5 * 60_000;
export const BACKFILL_DAYS = 7;

/** What the bank lists. A currency outside it is typed by hand, so it is not asked for again and again. */
const VCB_CURRENCIES: ReadonlySet<string> = new Set(
  'AUD CAD CHF CNY DKK EUR GBP HKD INR JPY KRW KWD MYR NOK RUB SAR SEK SGD THB USD'.split(
    ' ',
  ),
);

export type VcbErrorCode = 'timeout' | 'network' | 'http' | 'format';

export class VcbError extends Error {
  constructor(
    readonly code: VcbErrorCode,
    message: string = code,
  ) {
    super(message);
  }
}

/** The way out to the bank: the text of the answer. Tests give a fake. */
export type VcbFetcher = (url: string) => Promise<string>;

export const VCB_FETCHER: VcbFetcher = async (url) => {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
    });
    if (!response.ok) throw new VcbError('http', `HTTP ${response.status}`);
    const chunks: Uint8Array[] = [];
    let size = 0;
    const body = (response.body ?? []) as AsyncIterable<Uint8Array>;
    for await (const chunk of body) {
      size += chunk.byteLength;
      if (size > MAX_BYTES) throw new VcbError('format', 'answer too large');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
  } catch (error) {
    if (error instanceof VcbError) throw error;
    throw new VcbError(
      (error as Error)?.name === 'TimeoutError' ? 'timeout' : 'network',
      String((error as Error)?.message ?? error),
    );
  }
};

/** "25,880.00" → 25880; "-", "" and "0.00" → no price. */
const priceOf = (value: unknown): number | null => {
  if (typeof value !== 'string') return null;
  const number = Number(value.replaceAll(',', '').trim());
  return Number.isFinite(number) && number > 0 ? number : null;
};

const rateOf = (transfer: unknown, sell: unknown): number | null => {
  const buy = priceOf(transfer);
  const offer = priceOf(sell);
  return buy === null || offer === null ? null : roundTo((buy + offer) / 2, 4);
};

export interface BankRates {
  readonly date: string;
  readonly rates: ReadonlyMap<string, number>;
}

export function parseVcbXml(xml: string): BankRates {
  const stamp =
    /<DateTime>\s*(\d{1,2})\/(\d{1,2})\/(\d{4})[^<]*<\/DateTime>/u.exec(xml);
  if (!xml.includes('<ExrateList') || !stamp)
    throw new VcbError('format', 'not the rate list');
  const [, month, day, year] = stamp;
  const rates = new Map<string, number>();
  for (const [element] of xml.matchAll(/<Exrate\s[^>]*\/>/gu)) {
    const attribute = (name: string) =>
      new RegExp(`\\s${name}="([^"]*)"`, 'u').exec(element)?.[1];
    const code = attribute('CurrencyCode')?.trim();
    const rate = rateOf(attribute('Transfer'), attribute('Sell'));
    if (code && rate !== null) rates.set(code, rate);
  }
  return {
    date: `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`,
    rates,
  };
}

/** The rates of `day`; nothing when the bank has none for it, or answers another day. */
export function parseVcbJson(body: string, day: string): BankRates | null {
  let answer: { Count?: unknown; Date?: unknown; Data?: unknown };
  try {
    answer = JSON.parse(body) as typeof answer;
  } catch {
    throw new VcbError('format', 'not JSON');
  }
  if (typeof answer?.Count !== 'number' || !Array.isArray(answer.Data))
    throw new VcbError('format', 'not the rate list');
  if (answer.Count <= 0 || String(answer.Date).slice(0, 10) !== day)
    return null;
  const rates = new Map<string, number>();
  for (const item of answer.Data as Record<string, unknown>[]) {
    const code =
      typeof item?.currencyCode === 'string' ? item.currencyCode.trim() : '';
    const rate = rateOf(item?.transfer, item?.sell);
    if (code && rate !== null) rates.set(code, rate);
  }
  return { date: day, rates };
}

export interface VcbRunContext {
  readonly database: () => DatabaseConnection;
  /** The `currencyExchange` catalog, for the searchable text of a new row. */
  readonly type: DocumentType;
  /** Gives the row its code, like a typed rate; without it the code stays empty. */
  readonly numbering?: NumberingService;
  readonly fetcher?: VcbFetcher;
  readonly now?: Date;
  readonly warn?: (message: string) => void;
}

export interface VcbRun {
  /** `off`: another source; `nothing`: no day is missing; `busy`: another run holds the five minutes. */
  readonly status: 'off' | 'nothing' | 'busy' | 'fetched' | 'failed';
  readonly written: number;
}

/** One run of the job: fetch what is missing and record how it went. */
export async function runVietcombankFetch(
  context: VcbRunContext,
): Promise<VcbRun> {
  const connection = context.database();
  const source = await readSourceSettings(connection);
  if (source.disabled || source.serviceProvider !== VIETCOMBANK)
    return { status: 'off', written: 0 };
  if ((await readCompany(connection)).defaultCurrency !== 'VND')
    return { status: 'off', written: 0 };
  const active = await connection.query
    .selectFrom('currencies')
    .select(['name'])
    .where('active', '=', true)
    .execute<{ name: string }>();
  const wanted = active
    .map((row) => String(row.name))
    .filter((code) => VCB_CURRENCIES.has(code));
  if (!wanted.length) return { status: 'nothing', written: 0 };

  const now = context.now ?? new Date();
  const today = companyToday(now);
  const oldest = addDays(today, -BACKFILL_DAYS);
  const held = new Set(
    (
      await connection.query
        .selectFrom('currencyExchanges')
        .select(['date', 'fromCurrency'])
        .where('toCurrency', '=', 'VND')
        .where('date', '>=', oldest)
        .where('date', '<=', today)
        .execute<{ date: unknown; fromCurrency: string }>()
    ).map((row) => `${dateText(row.date)}:${row.fromCurrency}`),
  );
  const missing = Array.from({ length: BACKFILL_DAYS + 1 }, (_, index) =>
    addDays(today, -index),
  ).filter((day) => wanted.some((code) => !held.has(`${day}:${code}`)));
  if (!missing.length) return { status: 'nothing', written: 0 };

  const claimed = await connection.query
    .updateTable('currencyExchangeSettings')
    .set({ fetchClaimedAt: now.toISOString() })
    .where('id', '=', 'main')
    .where(
      'fetchClaimedAt',
      '<',
      new Date(now.getTime() - CLAIM_MS).toISOString(),
    )
    .execute();
  if (!claimed.updatedCount) return { status: 'busy', written: 0 };

  const fetcher = context.fetcher ?? VCB_FETCHER;
  let failure: VcbErrorCode | null = null;
  let written = 0;
  for (const day of missing) {
    try {
      const answer =
        day === today
          ? parseVcbXml(await fetcher(XML_URL))
          : parseVcbJson(await fetcher(`${JSON_URL}?date=${day}`), day);
      // Before the bank publishes, the XML still carries an earlier day; the backfill takes that one.
      if (answer?.date !== day) continue;
      for (const code of wanted) {
        const rate = answer.rates.get(code);
        if (rate === undefined || held.has(`${day}:${code}`)) continue;
        if (await insertRate(connection, context, day, code, rate, now))
          written += 1;
      }
    } catch (error) {
      if (!(error instanceof VcbError)) throw error;
      failure ??= error.code;
      context.warn?.(`Vietcombank ${day}: ${error.code} ${error.message}`);
      // The bank does not answer: the next days would only wait out the same limit.
      if (
        day !== today &&
        (error.code === 'timeout' || error.code === 'network')
      )
        break;
    }
  }
  await connection.query
    .updateTable('currencyExchangeSettings')
    .set({ lastFetchAt: now.toISOString(), lastFetchError: failure })
    .where('id', '=', 'main')
    .execute();
  return { status: failure ? 'failed' : 'fetched', written };
}

/** A new rate of the day for both sides; false when the day already has one (another process, or a person just now). */
async function insertRate(
  connection: DatabaseConnection,
  context: VcbRunContext,
  date: string,
  from: string,
  rate: number,
  now: Date,
): Promise<boolean> {
  const plan = await context.numbering?.plan(context.type.key, { date });
  try {
    return await connection.transaction(async (tx) => {
      const existing = await tx.query
        .selectFrom('currencyExchanges')
        .select(['id'])
        .where('date', '=', date)
        .where('fromCurrency', '=', from)
        .where('toCurrency', '=', 'VND')
        .limit(1)
        .executeTakeFirst();
      if (existing) return false;
      const issued = plan
        ? await context.numbering!.issue(tx, plan)
        : undefined;
      const record: Record<string, unknown> = {
        id: randomUUID(),
        code: issued?.number ?? null,
        active: true,
        ownerId: null,
        createdById: null,
        updatedById: null,
        createdAt: now,
        updatedAt: now,
        name: exchangeName({
          date,
          fromCurrency: from,
          toCurrency: 'VND',
          forBuying: true,
          forSelling: true,
        }),
        date,
        fromCurrency: from,
        toCurrency: 'VND',
        exchangeRate: rate,
        forBuying: true,
        forSelling: true,
      };
      record.searchText = searchTextOf(context.type, record);
      await tx.query.insertInto('currencyExchanges').values(record).execute();
      return true;
    });
  } catch (error) {
    // The name is unique: the other writer of the same day won.
    if (/unique|duplicate/iu.test(String((error as Error)?.message ?? '')))
      return false;
    throw error;
  }
}
