import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import { diffFields } from '../audit/service.js';
import type { AuditService } from '../audit/service.js';
import { AccountingError } from './errors.js';
import {
  NETWORK_FETCHER,
  PROVIDER_ENDPOINTS,
  PROVIDER_PRESETS,
  SOURCE_PROVIDERS,
  VIETCOMBANK,
  clearRateCache,
  fetchExternalRate,
  readSourceSettings,
  type RateFetcher,
  type SourceSettings,
} from './fx.js';
import { companyToday } from './company-today.js';
import { numberOf } from './posting-math.js';
import { dateText, flag, text } from './records.js';

/**
 * Currency Exchange Settings (currency_exchange_settings.py) (gd3-ngoai-te.md 2.4).
 *
 * The source is the one of ERPNext: three providers that fill their own parameters, and `Custom` that the person fills. It is off
 * by default ("Mặc định nhập tay"): while `disabled` is on, `getExchangeRate` answers 0 for a day without a record. The network is a fetcher the caller gives, so a test never calls a real service.
 */

export interface SourceView {
  readonly serviceProvider: string;
  readonly apiEndpoint: string | null;
  readonly url: string | null;
  readonly disabled: boolean;
  /** The access key is never sent back: the page only learns whether there is one. */
  readonly hasAccessKey: boolean;
  readonly reqParams: readonly { key: string; value: string }[];
  readonly resultKey: readonly { key: string }[];
  /** The Vietcombank job's last run, and why it failed (fx-vcb.ts). */
  readonly lastFetchAt: string | null;
  readonly lastFetchError: string | null;
  /** The newest rate of each foreign currency in use: what a voucher of today takes. */
  readonly latestRates: readonly {
    currency: string;
    date: string | null;
    rate: number | null;
  }[];
}

export interface SourceInput {
  serviceProvider?: string;
  apiEndpoint?: string | null;
  disabled?: boolean;
  accessKey?: string | null;
  reqParams?: readonly { key: string; value: string }[];
  resultKey?: readonly { key: string }[];
}

const refuse = (
  reason:
    | 'ACCOUNTING_FX_SOURCE_INVALID'
    | 'ACCOUNTING_FX_ACCESS_KEY'
    | 'ACCOUNTING_FX_SOURCE_FAILED',
  message: string,
  field?: string,
): never => {
  throw new AccountingError(reason, message, field);
};

export async function readSourceView(
  connection: DatabaseConnection,
): Promise<SourceView> {
  const settings = await readSourceSettings(connection);
  const row = await connection.query
    .selectFrom('currencyExchangeSettings')
    .select(['url', 'lastFetchAt', 'lastFetchError'])
    .where('id', '=', 'main')
    .executeTakeFirst<Record<string, unknown>>();
  return {
    lastFetchAt: text(row?.lastFetchAt),
    lastFetchError: text(row?.lastFetchError),
    latestRates:
      settings.serviceProvider === VIETCOMBANK
        ? await latestRates(connection)
        : [],
    serviceProvider: settings.serviceProvider,
    apiEndpoint: settings.apiEndpoint,
    url: text(row?.url),
    disabled: settings.disabled,
    hasAccessKey: Boolean(settings.accessKey),
    reqParams: settings.params,
    resultKey: settings.resultKeys.map((key) => ({ key })),
  };
}

async function latestRates(
  connection: DatabaseConnection,
): Promise<SourceView['latestRates']> {
  const currencies = await connection.query
    .selectFrom('currencies')
    .select(['name'])
    .where('active', '=', true)
    .where('name', '!=', 'VND')
    .orderBy('name')
    .execute<{ name: string }>();
  const today = companyToday();
  const rows: SourceView['latestRates'][number][] = [];
  for (const { name } of currencies) {
    const found = await connection.query
      .selectFrom('currencyExchanges')
      .select(['date', 'exchangeRate'])
      .where('fromCurrency', '=', name)
      .where('toCurrency', '=', 'VND')
      .where('date', '<=', today)
      .orderBy('date', 'desc')
      .orderBy('name', 'desc')
      .limit(1)
      .executeTakeFirst<Record<string, unknown>>();
    rows.push({
      currency: name,
      date: found ? dateText(found.date) : null,
      rate: found ? numberOf(found.exchangeRate) : null,
    });
  }
  return rows;
}

/** `remove_access_key`: the example address never holds the key. */
const withoutKey = (address: string): string => {
  try {
    const url = new URL(address);
    url.searchParams.delete('access_key');
    return url.toString();
  } catch {
    return address;
  }
};

/**
 * `validate` + `set_parameters_and_result` of the settings: a provider that fills its own parameters has them put in whatever was
 * sent; `exchangerate.host` needs an access key; `Custom` needs an endpoint, a parameter list and a result path. A source that is on
 * is tried once, with USD to INR on today's date (`validate_parameters`, `validate_result`), through the fetcher.
 */
export async function updateSource(
  tx: DatabaseConnection,
  input: SourceInput,
  context: {
    readonly userId: string;
    readonly audit: AuditService | undefined;
    readonly fetcher?: RateFetcher;
    readonly today: string;
  },
): Promise<SourceView> {
  const before = await readSourceView(tx);
  const current = await readSourceSettings(tx);
  const provider = input.serviceProvider ?? before.serviceProvider;
  if (!(SOURCE_PROVIDERS as readonly string[]).includes(provider))
    refuse(
      'ACCOUNTING_FX_SOURCE_INVALID',
      `The source of rates ${provider} is not one of the list.`,
      'serviceProvider',
    );
  const accessKey =
    input.accessKey === undefined
      ? current.accessKey
      : (text(input.accessKey?.trim()) ?? null);
  let endpoint =
    input.apiEndpoint === undefined
      ? current.apiEndpoint
      : text(input.apiEndpoint);
  let params = (input.reqParams ?? current.params).map((item) => ({
    key: item.key.trim(),
    value: item.value.trim(),
  }));
  let results = (
    input.resultKey?.map((item) => item.key) ?? current.resultKeys
  ).map((key) => key.trim());
  const disabled = input.disabled ?? before.disabled;
  if (provider === 'exchangerate.host' && !accessKey)
    refuse(
      'ACCOUNTING_FX_ACCESS_KEY',
      `Access Key is required for Service Provider: ${provider}`,
      'accessKey',
    );
  const preset = PROVIDER_PRESETS[provider];
  if (provider === VIETCOMBANK) {
    // The address is fixed in the code and the job does the calling (fx-vcb.ts).
    endpoint = null;
    params = [];
    results = [];
  } else if (preset) {
    endpoint = PROVIDER_ENDPOINTS[provider] ?? endpoint;
    params = preset.params.map(([key, value]) => ({ key, value }));
    results = [...preset.result];
  } else {
    if (!endpoint)
      refuse(
        'ACCOUNTING_FX_SOURCE_INVALID',
        'A source of your own needs the address to call.',
        'apiEndpoint',
      );
    if (!results.length || results.some((key) => !key))
      refuse(
        'ACCOUNTING_FX_SOURCE_INVALID',
        'A source of your own needs the path to the rate in its answer.',
        'resultKey',
      );
    if (params.some((item) => !item.key || !item.value))
      refuse(
        'ACCOUNTING_FX_SOURCE_INVALID',
        'Each parameter needs a name and a value.',
        'reqParams',
      );
  }
  const next: SourceSettings = {
    serviceProvider: provider,
    apiEndpoint: endpoint,
    disabled,
    accessKey,
    params,
    resultKeys: results,
  };
  // A source that is on is tried once; one that is off is never called.
  let example: string | null = null;
  if (!disabled && provider !== VIETCOMBANK) {
    try {
      const sample = new URL(
        (next.apiEndpoint ?? '')
          .replace('{transaction_date}', context.today)
          .replace('{from_currency}', 'USD')
          .replace('{to_currency}', 'INR'),
      );
      for (const item of next.params)
        sample.searchParams.set(
          item.key,
          item.value
            .replace('{transaction_date}', context.today)
            .replace('{from_currency}', 'USD')
            .replace('{to_currency}', 'INR'),
        );
      example = withoutKey(sample.toString());
      await fetchExternalRate(
        next,
        'USD',
        'INR',
        context.today,
        context.fetcher ?? NETWORK_FETCHER,
      );
    } catch (error) {
      refuse(
        'ACCOUNTING_FX_SOURCE_FAILED',
        `The source of rates did not answer a rate: ${error instanceof Error ? error.message : 'error'}`,
        'apiEndpoint',
      );
    }
  }
  const now = new Date();
  await tx.query
    .updateTable('currencyExchangeSettings')
    .set({
      serviceProvider: provider,
      apiEndpoint: endpoint,
      url: example ?? text(before.url),
      disabled,
      accessKey,
      updatedById: context.userId,
      updatedAt: now,
    })
    .where('id', '=', 'main')
    .execute();
  for (const table of [
    'currencyExchangeSettingsDetails',
    'currencyExchangeSettingsResults',
  ] as const)
    await tx.query.deleteFrom(table).where('documentId', '=', 'main').execute();
  for (const [index, item] of params.entries())
    await tx.query
      .insertInto('currencyExchangeSettingsDetails')
      .values({
        id: randomUUID(),
        documentId: 'main',
        sort: index + 1,
        key: item.key,
        value: item.value,
      })
      .execute();
  for (const [index, key] of results.entries())
    await tx.query
      .insertInto('currencyExchangeSettingsResults')
      .values({ id: randomUUID(), documentId: 'main', sort: index + 1, key })
      .execute();
  const after = await readSourceView(tx);
  const changes = diffFields(
    before as unknown as Record<string, unknown>,
    { ...after, accessKey: accessKey ? '***' : null },
    ['serviceProvider', 'apiEndpoint', 'disabled', 'reqParams', 'resultKey'],
  );
  if (Object.keys(changes).length || input.accessKey !== undefined)
    await context.audit?.record(tx, {
      category: 'admin',
      action: 'accounting.exchangeRateSourceUpdate',
      objectType: 'accounting.currencyExchangeSettings',
      objectId: 'main',
      objectLabel: 'Currency Exchange Settings',
      changes: { fields: changes },
    });
  // `on_update`: the rates the old source answered are forgotten.
  clearRateCache();
  return after;
}

export { flag, numberOf };
