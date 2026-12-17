import { numberFormatDecimals } from '@erp2/accounting-calc';
import type { DatabaseConnection } from '@nocobase/db';

import { addDays } from './date-math.js';
import { AccountingError } from './errors.js';
import { numberOf, roundTo, setCurrencyPrecisions } from './posting-math.js';
import { dateText, flag, text } from './records.js';
import { readSettings } from './settings.js';

/**
 * The exchange rate of a day (docs/design/accounting-fields/gd3-ngoai-te.md, sections 1 and 2): `get_exchange_rate` and
 * `get_stored_exchange_rate` of erpnext/setup/utils.py, `Currency Exchange` (currency_exchange.py) and `Currency Exchange Settings`
 * (currency_exchange_settings.py). One place gives a rate to every voucher: the invoice, the payment, the journal entry, the
 * revaluation.
 *
 * Differences from ERPNext, each kept on purpose: the pegged rates (`allow_pegged_currencies_exchange_rates`) are not made; the
 * provider `use_http` is not made (https only); the external answer is cached in this process for six hours (ERPNext uses the site's
 * cache) and is never written to the table, as ERPNext never does either. Vietcombank is the exception: its rates are
 * written to the table by a job and only read from there (fx-vcb.ts).
 */

/** Fetched ahead by a job (fx-vcb.ts): asking for a rate never calls the bank. */
export const VIETCOMBANK = 'Vietcombank';

export const SOURCE_PROVIDERS = [
  VIETCOMBANK,
  'frankfurter.dev',
  'exchangerate.host',
  'frankfurter.dev - v2',
  'Custom',
] as const;
export type SourceProvider = (typeof SOURCE_PROVIDERS)[number];

/** `get_api_endpoint` (currency_exchange_settings.py:143), https only. */
export const PROVIDER_ENDPOINTS: Readonly<Record<string, string>> = {
  'exchangerate.host': 'https://api.exchangerate.host/convert',
  'frankfurter.dev': 'https://api.frankfurter.dev/v1/{transaction_date}',
  'frankfurter.dev - v2':
    'https://api.frankfurter.dev/v2/rate/{from_currency}/{to_currency}',
};

/** The parameters and the path of the result of each provider that fills its own (`set_parameters_and_result`, :55). */
export const PROVIDER_PRESETS: Readonly<
  Record<
    string,
    {
      readonly params: readonly (readonly [string, string])[];
      readonly result: readonly string[];
    }
  >
> = {
  'exchangerate.host': {
    params: [
      ['amount', '1'],
      ['date', '{transaction_date}'],
      ['from', '{from_currency}'],
      ['to', '{to_currency}'],
    ],
    result: ['result'],
  },
  'frankfurter.dev': {
    params: [
      ['base', '{from_currency}'],
      ['symbols', '{to_currency}'],
    ],
    result: ['rates', '{to_currency}'],
  },
  'frankfurter.dev - v2': {
    params: [['date', '{transaction_date}']],
    result: ['rate'],
  },
};

export interface CurrencyRow {
  readonly id: string;
  readonly name: string;
  readonly currencyName: string | null;
  readonly active: boolean;
  readonly symbol: string | null;
  readonly precision: number;
}

/** `Currency Exchange Settings` as the rate lookup reads it (`access_key` stays on the server). */
export interface SourceSettings {
  readonly serviceProvider: string;
  readonly apiEndpoint: string | null;
  readonly disabled: boolean;
  readonly accessKey: string | null;
  readonly params: readonly { key: string; value: string }[];
  readonly resultKeys: readonly string[];
}

/** What a fetcher answers: the part of `Response` that is read. */
export interface FetchedAnswer {
  readonly ok: boolean;
  readonly status: number;
  json(): Promise<unknown>;
}
/** The way out to the network; tests give a fake, so no test calls a real service. */
export type RateFetcher = (
  url: string,
  options: { readonly timeoutMs: number },
) => Promise<FetchedAnswer>;

/** The one that goes to the network. */
export const NETWORK_FETCHER: RateFetcher = async (url, { timeoutMs }) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  return response;
};

/** Which side of a trade the voucher is: `for_selling` for a sales voucher, `for_buying` for a purchase one (`args`). */
export type RateSide = 'forBuying' | 'forSelling';

export interface RateOptions {
  /** The network: the default is the real one. */
  readonly fetcher?: RateFetcher;
  /** Read the settings of Accounts Settings once, for a caller that asks for many rates. */
  readonly staleness?: {
    readonly allowStale: boolean;
    readonly staleDays: number;
  };
}

const CACHE_SECONDS = 6 * 3600;
const cache = new Map<string, { value: number; until: number }>();
/** `frappe.cache.delete_keys("currency_exchange_rate_")` (on_update of the settings). */
export const clearRateCache = (): void => cache.clear();

const CURRENCY_CODE = /^[A-Z]{3}$/u;

export function isCurrencyCode(value: unknown): value is string {
  return typeof value === 'string' && CURRENCY_CODE.test(value);
}

/** The currency of a code, or nothing. */
export async function readCurrency(
  connection: DatabaseConnection,
  code: string,
): Promise<CurrencyRow | undefined> {
  const row = await connection.query
    .selectFrom('currencies')
    .select(['id', 'name', 'currencyName', 'active', 'symbol', 'numberFormat'])
    .where('name', '=', code)
    .executeTakeFirst<Record<string, unknown>>();
  if (!row) return undefined;
  return {
    id: String(row.id),
    name: String(row.name),
    currencyName: text(row.currencyName),
    active: flag(row.active),
    symbol: text(row.symbol),
    precision: numberFormatDecimals(text(row.numberFormat)),
  };
}

/** The precision of every currency of the catalog, given to `precisionOf` (a code the catalog does not know keeps the built-in one). */
export async function loadCurrencyPrecisions(
  connection: DatabaseConnection,
): Promise<void> {
  const rows = await connection.query
    .selectFrom('currencies')
    .select(['name', 'numberFormat'])
    .execute<Record<string, unknown>>();
  setCurrencyPrecisions(
    rows.map(
      (row) =>
        [
          String(row.name),
          text(row.numberFormat)
            ? numberFormatDecimals(text(row.numberFormat))
            : null,
        ] as const,
    ),
  );
}

/** `frappe.db.exists("Currency", code)`: the throw of `get_exchange_rate` for a code that is not a currency. */
export async function assertCurrency(
  connection: DatabaseConnection,
  code: string,
  field?: string,
): Promise<CurrencyRow> {
  const row = isCurrencyCode(code)
    ? await readCurrency(connection, code)
    : undefined;
  if (!row)
    throw new AccountingError(
      'ACCOUNTING_FX_CURRENCY_INVALID',
      `Invalid currency: ${String(code)}`,
      field,
      { currency: code },
    );
  return row;
}

/**
 * `get_stored_exchange_rate` (setup/utils.py:65): the newest record on or before the day for the pair. For a buying voucher the
 * records meant for buying qualify and, on one day, the one meant only for buying beats the one meant for both (`for_selling asc`);
 * for a selling voucher the other way round. Then the name, last first.
 */
export async function storedExchangeRate(
  connection: DatabaseConnection,
  from: string,
  to: string,
  day: string,
  side: RateSide | undefined,
  checkpoint: string | null,
): Promise<number | null> {
  const found = await storedRate(connection, from, to, day, side, checkpoint);
  return found ? found.rate : null;
}

/** The same record with its day. */
async function storedRate(
  connection: DatabaseConnection,
  from: string,
  to: string,
  day: string,
  side: RateSide | undefined,
  checkpoint: string | null,
): Promise<DatedRate | null> {
  let query = connection.query
    .selectFrom('currencyExchanges')
    .select(['exchangeRate', 'date'])
    .where('date', '<=', day)
    .where('fromCurrency', '=', from)
    .where('toCurrency', '=', to);
  if (side === 'forBuying')
    query = query
      .where('forBuying', '=', true)
      .orderBy('date', 'desc')
      .orderBy('forSelling', 'asc');
  else if (side === 'forSelling')
    query = query
      .where('forSelling', '=', true)
      .orderBy('date', 'desc')
      .orderBy('forBuying', 'asc');
  else query = query.orderBy('date', 'desc');
  if (checkpoint) query = query.where('date', '>', checkpoint);
  const row = await query
    .orderBy('name', 'desc')
    .limit(1)
    .executeTakeFirst<Record<string, unknown>>();
  return row
    ? { rate: numberOf(row.exchangeRate), rateDate: dateText(row.date) }
    : null;
}

/** A rate and the day it is of; `rate` 0 (and no day) means there is none. */
export interface DatedRate {
  readonly rate: number;
  readonly rateDate: string | null;
}

/** `Currency Exchange Settings` with its two tables. */
export async function readSourceSettings(
  connection: DatabaseConnection,
): Promise<SourceSettings> {
  const row = await connection.query
    .selectFrom('currencyExchangeSettings')
    .selectAll()
    .where('id', '=', 'main')
    .executeTakeFirst<Record<string, unknown>>();
  const params = await connection.query
    .selectFrom('currencyExchangeSettingsDetails')
    .select(['key', 'value'])
    .where('documentId', '=', 'main')
    .orderBy('sort')
    .execute<Record<string, unknown>>();
  const results = await connection.query
    .selectFrom('currencyExchangeSettingsResults')
    .select(['key'])
    .where('documentId', '=', 'main')
    .orderBy('sort')
    .execute<Record<string, unknown>>();
  return {
    serviceProvider: text(row?.serviceProvider) ?? 'frankfurter.dev',
    apiEndpoint: text(row?.apiEndpoint),
    // A missing row is a source that is off: nothing is fetched.
    disabled: row ? flag(row.disabled) : true,
    accessKey: text(row?.accessKey),
    params: params.map((item) => ({
      key: String(item.key),
      value: String(item.value),
    })),
    resultKeys: results.map((item) => String(item.key)),
  };
}

/** `format_ces_api`: the three words a template may hold. */
export function formatTemplate(
  template: string,
  values: Readonly<Record<string, string>>,
): string {
  return template.replace(
    /\{(transaction_date|from_currency|to_currency)\}/gu,
    (_, key: string) => values[key] ?? '',
  );
}

/**
 * The call of `get_exchange_rate` to the source (setup/utils.py:150-200): the endpoint with the three words put in and quoted,
 * the parameters with the words put in, the access key of `exchangerate.host`; the answer is walked down the result keys. A number
 * that is not positive and finite is refused (`ValueError`), the answer of ERPNext to every failure here is 0 (after a log).
 */
export async function fetchExternalRate(
  settings: SourceSettings,
  from: string,
  to: string,
  day: string,
  fetcher: RateFetcher,
): Promise<number> {
  if (!settings.apiEndpoint) throw new Error('no endpoint');
  const words = { transaction_date: day, from_currency: from, to_currency: to };
  const quoted = Object.fromEntries(
    Object.entries(words).map(([key, value]) => [
      key,
      encodeURIComponent(value),
    ]),
  );
  const base = formatTemplate(settings.apiEndpoint, quoted);
  const url = new URL(base);
  for (const item of settings.params)
    url.searchParams.set(item.key, formatTemplate(item.value, words));
  if (settings.serviceProvider === 'exchangerate.host' && settings.accessKey)
    url.searchParams.set('access_key', settings.accessKey);
  const response = await fetcher(url.toString(), { timeoutMs: 10_000 });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  let value: unknown = await response.json();
  for (const key of settings.resultKeys) {
    const name = formatTemplate(String(key), words);
    if (typeof value !== 'object' || value === null || !(name in value))
      throw new Error('invalid result key');
    value = (value as Record<string, unknown>)[name];
  }
  if (
    typeof value === 'boolean' ||
    (typeof value === 'string' && value.trim() === '')
  )
    throw new Error('Invalid exchange rate');
  const rate = Number(value);
  if (!Number.isFinite(rate) || rate <= 0)
    throw new Error('Exchange rate must be a positive finite number');
  return rate;
}

/**
 * `get_exchange_rate` (setup/utils.py:100): 1 for one currency; a blank code answers nothing (0 here); a code that is not a currency
 * is refused. Then, in order: the stored record of the pair (a stale one is refused when `allow_stale` is off); the stored record of
 * the opposite pair, inverted; 0 when the source is off; the source. The answer 0 means "no rate": the caller refuses the voucher
 * (`validate_conversion_rate`).
 */
export async function getExchangeRate(
  connection: DatabaseConnection,
  from: string | null | undefined,
  to: string | null | undefined,
  transactionDate: string | null | undefined,
  side?: RateSide,
  options: RateOptions = {},
): Promise<number> {
  return (
    await getDatedExchangeRate(
      connection,
      from,
      to,
      transactionDate,
      side,
      options,
    )
  ).rate;
}

/** `getExchangeRate` with the day of the rate, for the forms that say it. */
export async function getDatedExchangeRate(
  connection: DatabaseConnection,
  from: string | null | undefined,
  to: string | null | undefined,
  transactionDate: string | null | undefined,
  side?: RateSide,
  options: RateOptions = {},
): Promise<DatedRate> {
  const none: DatedRate = { rate: 0, rateDate: null };
  if (!from || !to) return none;
  await assertCurrency(connection, from);
  await assertCurrency(connection, to);
  if (from === to)
    return { rate: 1, rateDate: dateText(transactionDate ?? null) };
  const day = dateText(transactionDate ?? null);
  if (!day)
    throw new AccountingError(
      'ACCOUNTING_FX_DATE_INVALID',
      'Invalid transaction date',
      'postingDate',
    );
  const staleness = options.staleness ?? (await readSettings(connection));
  const checkpoint = staleness.allowStale
    ? null
    : addDays(day, -staleness.staleDays);
  const direct = await storedRate(connection, from, to, day, side, checkpoint);
  if (direct !== null) return direct;
  // No direct record: the inverse of a record for the opposite direction, the buying side of one being the selling side of the other.
  const opposite: RateSide | undefined =
    side === 'forBuying'
      ? 'forSelling'
      : side === 'forSelling'
        ? 'forBuying'
        : undefined;
  const inverse = await storedRate(
    connection,
    to,
    from,
    day,
    opposite,
    checkpoint,
  );
  if (inverse?.rate)
    return { rate: 1 / inverse.rate, rateDate: inverse.rateDate };
  const source = await readSourceSettings(connection);
  if (source.disabled || source.serviceProvider === VIETCOMBANK) return none;
  const key = `${day}:${from}:${to}`;
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return { rate: hit.value, rateDate: day };
  try {
    const value = await fetchExternalRate(
      source,
      from,
      to,
      day,
      options.fetcher ?? NETWORK_FETCHER,
    );
    cache.set(key, { value, until: Date.now() + CACHE_SECONDS * 1000 });
    return { rate: value, rateDate: day };
  } catch {
    // ERPNext logs the error and answers 0: "Unable to find exchange rate ... Please create a Currency Exchange record manually".
    return none;
  }
}

/** The side of a voucher: a sales document sells, a purchase document buys. */
export const sideOf = (kind: 'sales' | 'purchase'): RateSide =>
  kind === 'sales' ? 'forSelling' : 'forBuying';

/** `flt(value, precision)` with the round of the caller; a thin name for the converters below. */
export const roundAmount = (value: number, precision: number): number =>
  roundTo(value, precision);

/** What `validate_conversion_rate` (accounts/services/taxes.py:272) refuses with: no rate, and the pair that has none. */
export function missingRate(
  from: string,
  to: string,
  field: string,
  label = 'Exchange Rate',
): AccountingError {
  return new AccountingError(
    'ACCOUNTING_FX_RATE_MISSING',
    `${label} is mandatory. Maybe Currency Exchange record is not created for ${from} to ${to}`,
    field,
    { from, to },
  );
}
