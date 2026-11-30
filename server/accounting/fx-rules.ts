import type { DocumentRules } from '../documents/rules.js';
import { AccountingError } from './errors.js';
import { isCurrencyCode, readCurrency } from './fx.js';
import { numberFormatDecimals } from '@erp2/accounting-calc';
import { numberOf, setCurrencyPrecision } from './posting-math.js';
import { readCompanyRow, dateText, flag, text } from './records.js';
import { todayOf } from './invoice-build.js';

/**
 * The rules of the three catalogs of the foreign currency part (gd3-ngoai-te.md 1.0, 1.1, 6.1).
 */

/** The three words of the record's name: `<date>-<from>-<to>-<purpose>` (currency_exchange.py `autoname`). */
export function exchangeName(values: {
  date: string;
  fromCurrency: string;
  toCurrency: string;
  forBuying: boolean;
  forSelling: boolean;
}): string {
  let purpose = 'Selling-Buying';
  if (!values.forBuying && values.forSelling) purpose = 'Selling';
  if (values.forBuying && !values.forSelling) purpose = 'Buying';
  return `${values.date}-${values.fromCurrency}-${values.toCurrency}-${purpose}`;
}

/** `Currency`: the code is three capital letters; VND (the company's currency) stays on; a used currency is not deleted. */
export function currencyRules(): DocumentRules {
  return {
    beforeCreate: (_context, values) => {
      const code = text(values.name);
      if (!isCurrencyCode(code))
        throw new AccountingError(
          'ACCOUNTING_FX_CURRENCY_CODE',
          'The code of a currency is three capital letters (ISO 4217).',
          'name',
        );
      setCurrencyPrecision(
        code,
        text(values.numberFormat) ? numberFormatDecimals(text(values.numberFormat)) : null,
      );
      return Promise.resolve();
    },
    beforeUpdate: (_context, { before, values }) => {
      if ('name' in values && values.name !== before.name)
        throw new AccountingError(
          'ACCOUNTING_FX_LOCKED',
          'The code of a currency cannot change.',
          'name',
        );
      if ('numberFormat' in values)
        setCurrencyPrecision(
          String(before.name),
          text(values.numberFormat) ? numberFormatDecimals(text(values.numberFormat)) : null,
        );
      return Promise.resolve();
    },
    beforeActive: async ({ tx }, { before, active }) => {
      if (active) return;
      const company = await readCompanyRow(tx);
      if (String(before.name) === (text(company.defaultCurrency) ?? 'VND'))
        throw new AccountingError(
          'ACCOUNTING_FX_BASE_CURRENCY_ON',
          'The currency of the company cannot be switched off.',
        );
    },
    beforeRemove: async ({ tx }, { before }) => {
      const code = String(before.name);
      const used =
        (await tx.query
          .selectFrom('accounts')
          .select(['id'])
          .where('accountCurrency', '=', code)
          .limit(1)
          .executeTakeFirst()) ??
        (await tx.query
          .selectFrom('currencyExchanges')
          .select(['id'])
          .where('fromCurrency', '=', code)
          .limit(1)
          .executeTakeFirst()) ??
        (await tx.query
          .selectFrom('currencyExchanges')
          .select(['id'])
          .where('toCurrency', '=', code)
          .limit(1)
          .executeTakeFirst()) ??
        (await tx.query
          .selectFrom('glEntries')
          .select(['id'])
          .where('accountCurrency', '=', code)
          .limit(1)
          .executeTakeFirst()) ??
        (text((await readCompanyRow(tx)).defaultCurrency) === code
          ? { id: 'company' }
          : undefined);
      if (used)
        throw new AccountingError(
          'ACCOUNTING_FX_CURRENCY_IN_USE',
          'The currency is used by an account, an exchange rate or an entry.',
        );
    },
  };
}

/**
 * `Currency Exchange.validate` and `autoname` (currency_exchange.py): the rate is above zero, the two currencies are two currencies
 * of the catalog, at least one of the two sides is on; the date is today when left out; the name is made of the keys. The date, the
 * two currencies and the two sides are set once: to change one, delete the record and make another.
 */
export function currencyExchangeRules(): DocumentRules {
  return {
    beforeCreate: async ({ tx }, values) => {
      const date = dateText(values.date) ?? todayOf();
      const from = text(values.fromCurrency) ?? '';
      const to = text(values.toCurrency) ?? '';
      const forBuying = values.forBuying === undefined ? true : flag(values.forBuying);
      const forSelling = values.forSelling === undefined ? true : flag(values.forSelling);
      await check(tx, { from, to, rate: numberOf(values.exchangeRate), forBuying, forSelling });
      values.date = date;
      values.forBuying = forBuying;
      values.forSelling = forSelling;
      values.name = exchangeName({ date, fromCurrency: from, toCurrency: to, forBuying, forSelling });
    },
    beforeUpdate: async ({ tx }, { before, values }) => {
      for (const name of ['date', 'fromCurrency', 'toCurrency', 'forBuying', 'forSelling', 'name'])
        if (name in values && !same(values[name], before[name]))
          throw new AccountingError(
            'ACCOUNTING_FX_LOCKED',
            'The date, the two currencies and the two sides of a rate are set once; delete the rate and make another.',
            name,
          );
      await check(tx, {
        from: String(before.fromCurrency),
        to: String(before.toCurrency),
        rate: numberOf(values.exchangeRate ?? before.exchangeRate),
        forBuying: flag(before.forBuying),
        forSelling: flag(before.forSelling),
      });
    },
  };
}

const same = (a: unknown, b: unknown): boolean => {
  if (typeof a === 'boolean' || typeof b === 'boolean') return flag(a) === flag(b);
  const left = dateText(a) ?? a;
  const right = dateText(b) ?? b;
  return left === right;
};

async function check(
  tx: Parameters<typeof readCurrency>[0],
  input: { from: string; to: string; rate: number; forBuying: boolean; forSelling: boolean },
): Promise<void> {
  if (!(input.rate > 0))
    throw new AccountingError(
      'ACCOUNTING_FX_RATE_NOT_POSITIVE',
      'The exchange rate must be greater than 0.',
      'exchangeRate',
    );
  if (input.from === input.to)
    throw new AccountingError(
      'ACCOUNTING_FX_SAME_CURRENCY',
      'From Currency and To Currency cannot be same.',
      'toCurrency',
    );
  for (const [field, code] of [
    ['fromCurrency', input.from],
    ['toCurrency', input.to],
  ] as const) {
    const row = isCurrencyCode(code) ? await readCurrency(tx, code) : undefined;
    if (!row)
      throw new AccountingError(
        'ACCOUNTING_FX_CURRENCY_INVALID',
        `Invalid currency: ${code}`,
        field,
      );
    if (!row.active)
      throw new AccountingError(
        'ACCOUNTING_FX_CURRENCY_DISABLED',
        `The currency ${code} is switched off.`,
        field,
      );
  }
  if (!input.forBuying && !input.forSelling)
    throw new AccountingError(
      'ACCOUNTING_FX_SIDES_REQUIRED',
      'Currency Exchange must be applicable for Buying or for Selling.',
      'forBuying',
    );
}
