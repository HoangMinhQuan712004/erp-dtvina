import { randomUUID } from 'node:crypto';

import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import { createServiceToken, type ServiceToken } from '@nocobase/service-provider';
import type { Knex } from 'knex';

import { diffFields } from '../audit/service.js';
import type { AuditService } from '../audit/service.js';
import { AccountingError } from './errors.js';
import {
  NETWORK_FETCHER,
  PROVIDER_ENDPOINTS,
  PROVIDER_PRESETS,
  SOURCE_PROVIDERS,
  clearRateCache,
  fetchExternalRate,
  readSourceSettings,
  type RateFetcher,
  type SourceSettings,
} from './fx.js';
import { exchangeName } from './fx-rules.js';
import { readCompany } from './company.js';
import { numberOf } from './posting-math.js';
import { flag, text } from './records.js';

/**
 * Currency Exchange Settings (currency_exchange_settings.py) and the job that fills the table of rates (gd3-ngoai-te.md 2.4).
 *
 * The source is the one of ERPNext: three providers that fill their own parameters, and `Custom` that the person fills. It is off
 * by default ("Mặc định nhập tay"): while `disabled` is on, `getExchangeRate` answers 0 for a day without a record and this job does
 * nothing. The network is a fetcher the caller gives, so a test never calls a real service.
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
  reason: 'ACCOUNTING_FX_SOURCE_INVALID' | 'ACCOUNTING_FX_ACCESS_KEY' | 'ACCOUNTING_FX_SOURCE_FAILED',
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
    .select(['url'])
    .where('id', '=', 'main')
    .executeTakeFirst<Record<string, unknown>>();
  return {
    serviceProvider: settings.serviceProvider,
    apiEndpoint: settings.apiEndpoint,
    url: text(row?.url),
    disabled: settings.disabled,
    hasAccessKey: Boolean(settings.accessKey),
    reqParams: settings.params,
    resultKey: settings.resultKeys.map((key) => ({ key })),
  };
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
  let endpoint = input.apiEndpoint === undefined ? current.apiEndpoint : text(input.apiEndpoint);
  let params = (input.reqParams ?? current.params).map((item) => ({
    key: item.key.trim(),
    value: item.value.trim(),
  }));
  let results = (input.resultKey?.map((item) => item.key) ?? current.resultKeys).map(
    (key) => key.trim(),
  );
  const disabled = input.disabled ?? before.disabled;
  if (provider === 'exchangerate.host' && !accessKey)
    refuse(
      'ACCOUNTING_FX_ACCESS_KEY',
      `Access Key is required for Service Provider: ${provider}`,
      'accessKey',
    );
  const preset = PROVIDER_PRESETS[provider];
  if (preset) {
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
  if (!disabled) {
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
      await fetchExternalRate(next, 'USD', 'INR', context.today, context.fetcher ?? NETWORK_FETCHER);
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
      .values({ id: randomUUID(), documentId: 'main', sort: index + 1, key: item.key, value: item.value })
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

// ------------------------------------------------------------------------------------------------ the rate fetch job

export interface FxFetchDeps {
  readonly database: DatabaseManager;
  readonly fetcher?: RateFetcher;
  readonly now?: () => Date;
  /** How long a claim holds, in seconds, before another process may take the run again. */
  readonly claimSeconds?: number;
}

export interface FxFetchResult {
  readonly written: number;
  readonly skipped: number;
  readonly failed: number;
}

/**
 * The fetch of a day (gd3-ngoai-te.md 2.4), run by the person from System settings (no schedule: ERPNext has no job for the rates, it
 * asks the source when a voucher needs a rate, which `getExchangeRate` does): for each enabled currency that is not the company's, one call
 * to the source and one record `for_buying = for_selling = 1` of today. A run of a day and a pair is claimed by an atomic update
 * (`status = 'pending'` or a claim that ran out), the network is called with no transaction open, the record is written with
 * `ON CONFLICT DO NOTHING` so a rate typed by hand always wins, and a failure is kept with its reason for the next tick.
 */
export class FxFetchService {
  constructor(private readonly deps: FxFetchDeps) {}

  private get connection(): DatabaseConnection {
    return this.deps.database.connection();
  }

  async fetchDay(day: string, workerId: string = randomUUID()): Promise<FxFetchResult> {
    const connection = this.connection;
    const source = await readSourceSettings(connection);
    if (source.disabled) return { written: 0, skipped: 0, failed: 0 };
    const company = await readCompany(connection);
    const currencies = await connection.query
      .selectFrom('currencies')
      .select(['name'])
      .where('active', '=', true)
      .where('name', '!=', company.defaultCurrency)
      .execute<Record<string, unknown>>();
    const knex = await connection.client<Knex>();
    const now = this.deps.now?.() ?? new Date();
    const until = new Date(now.getTime() + (this.deps.claimSeconds ?? 300) * 1000);
    let written = 0;
    let skipped = 0;
    let failed = 0;
    for (const { name } of currencies) {
      const from = String(name);
      const to = company.defaultCurrency;
      // A record of the day for the pair (by hand or by an earlier run) ends the work: the person's number wins.
      const exists = await knex('currency_exchanges')
        .where({ date: day, from_currency: from, to_currency: to })
        .first<Record<string, unknown> | undefined>('id');
      if (exists) {
        skipped += 1;
        continue;
      }
      await knex('fx_fetch_runs')
        .insert({
          id: randomUUID(),
          run_date: day,
          from_currency: from,
          to_currency: to,
          status: 'pending',
          created_at: now,
          updated_at: now,
        })
        .onConflict(['run_date', 'from_currency', 'to_currency'])
        .ignore();
      // The claim: only a pending run, a failed one (the next tick tries again) or one whose claim ran out.
      const claimed = await knex('fx_fetch_runs')
        .where({ run_date: day, from_currency: from, to_currency: to })
        .andWhere(function () {
          this.whereIn('status', ['pending', 'failed']).orWhere(function () {
            this.where('status', 'claimed').andWhere('claimed_until', '<', now);
          });
        })
        .update({
          status: 'claimed',
          claimed_by: workerId,
          claimed_until: until,
          updated_at: now,
        });
      if (!claimed) {
        skipped += 1;
        continue;
      }
      try {
        const rate = await fetchExternalRate(
          source,
          from,
          to,
          day,
          this.deps.fetcher ?? NETWORK_FETCHER,
        );
        const inserted = await knex('currency_exchanges')
          .insert({
            id: randomUUID(),
            name: exchangeName({
              date: day,
              fromCurrency: from,
              toCurrency: to,
              forBuying: true,
              forSelling: true,
            }),
            active: true,
            date: day,
            from_currency: from,
            to_currency: to,
            exchange_rate: rate,
            for_buying: true,
            for_selling: true,
            created_at: now,
            updated_at: now,
            search_text: `|||${day}-${from}-${to}-selling-buying|`,
          })
          .onConflict(['name'])
          .ignore();
        void inserted;
        await knex('fx_fetch_runs')
          .where({ run_date: day, from_currency: from, to_currency: to })
          .update({ status: 'done', claimed_until: null, reason: null, updated_at: new Date() });
        written += 1;
      } catch (error) {
        failed += 1;
        await knex('fx_fetch_runs')
          .where({ run_date: day, from_currency: from, to_currency: to })
          .update({
            status: 'failed',
            claimed_until: null,
            reason: error instanceof Error ? error.message.slice(0, 500) : 'error',
            updated_at: new Date(),
          });
      }
    }
    return { written, skipped, failed };
  }

  /** The failed runs of a day, for the page that tells the chief accountant the rate is still missing. */
  async failures(day: string): Promise<{ fromCurrency: string; toCurrency: string; reason: string | null }[]> {
    const rows = await this.connection.query
      .selectFrom('fxFetchRuns')
      .select(['fromCurrency', 'toCurrency', 'reason'])
      .where('runDate', '=', day)
      .where('status', '=', 'failed')
      .execute<Record<string, unknown>>();
    return rows.map((row) => ({
      fromCurrency: String(row.fromCurrency),
      toCurrency: String(row.toCurrency),
      reason: text(row.reason),
    }));
  }
}

export const fxFetchServiceToken: ServiceToken<FxFetchService> =
  createServiceToken<FxFetchService>('erp2.accounting.fxFetch');

export { flag, numberOf };
