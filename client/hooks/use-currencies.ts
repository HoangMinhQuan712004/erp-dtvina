import { currencyPrecision } from '@erp2/accounting-calc';
import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

import { useFeatureOff } from '#lib/features';

import { readErpSettings } from './use-erp-settings';

/** A currency of the books as `GET /api/documents/currency/records` lists it (the code is the record's `name`). */
export interface CurrencyInfo {
  /** The ISO 4217 code ("USD"). */
  readonly code: string;
  readonly title: string;
  readonly symbol: string;
  /** The digits of an amount in the currency. */
  readonly precision: number;
  readonly enabled: boolean;
}

export interface Currencies {
  readonly list: readonly CurrencyInfo[];
  /** The company's currency (`defaultCurrency`), "VND" until the company is read. */
  readonly base: string;
}

/**
 * The company's currency as the forms know it before the company is read. The books keep one company whose currency is VND (the
 * owner does not change it); the rules of a form (`kinds.ts`) are data and name it, so a change of the company's currency starts here.
 */
export const COMPANY_CURRENCY = 'VND';

const FALLBACK: Currencies = { list: [], base: COMPANY_CURRENCY };
const TTL = 30_000;
let cached: { at: number; promise: Promise<Currencies> } | undefined;

type Raw = Record<string, unknown>;

/** A cell read as text: the string it is, else the fallback (never an object's default text). */
const text = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;

/** Forget what was read (a currency was switched on or off, the company's currency changed). */
export function forgetCurrencies(): void {
  cached = undefined;
}

function read(api: ReturnType<typeof useApiClient>): Promise<Currencies> {
  if (cached && Date.now() - cached.at < TTL) return cached.promise;
  const promise = Promise.all([
    api.request<{ data: { items: Raw[] } }>({
      path: 'documents/currency/records?limit=200',
    }),
    api
      .request<{ data: Raw }>({ path: 'accounting/company' })
      .catch(() => undefined),
    readErpSettings(api, 'system'),
  ])
    .then(([records, company, system]) => ({
      list: records.data.items
        .map((row): CurrencyInfo => ({
          code: text(row.name),
          title: text(row.currencyName, text(row.name)),
          symbol: text(row.symbol),
          // `get_field_precision` of a Currency field: System Settings first, then the currency's own format.
          precision: currencyPrecision(
            {
              currencyPrecision:
                typeof system.currencyPrecision === 'number'
                  ? system.currencyPrecision
                  : null,
              numberFormat:
                typeof system.numberFormat === 'string'
                  ? system.numberFormat
                  : 'commaDot2',
              useNumberFormatFromCurrency:
                system.useNumberFormatFromCurrency !== false,
            },
            typeof row.numberFormat === 'string' ? row.numberFormat : null,
          ),
          enabled: row.active !== false,
        }))
        .sort((a, b) => a.code.localeCompare(b.code)),
      base: text(company?.data?.defaultCurrency, COMPANY_CURRENCY),
    }))
    .catch(() => {
      cached = undefined;
      return FALLBACK;
    });
  cached = { at: Date.now(), promise };
  return promise;
}

/**
 * The currencies of the books and the company's own, read once and kept for half a minute. A form that draws a currency cell asks
 * here, so the cell lists the switched-on ones and a foreign-currency field is shown only when there is a currency other than the
 * company's to choose (`foreign` is false until the first read and when only the company's currency is on).
 */
export function useCurrencies(): Currencies & { readonly ready: boolean } {
  const api = useApiClient();
  const [value, setValue] = useState<Currencies>();
  useEffect(() => {
    let live = true;
    void read(api).then((found) => {
      if (live) setValue(found);
    });
    return () => {
      live = false;
    };
  }, [api]);
  // With foreign currencies switched off there is one currency to choose: every screen that shows a currency or a rate
  // only when there is another one shows none.
  const off = useFeatureOff('foreignCurrency');
  const found = value ?? FALLBACK;
  return {
    ...found,
    list: off
      ? found.list.filter((currency) => currency.code === found.base)
      : found.list,
    ready: Boolean(value),
  };
}
