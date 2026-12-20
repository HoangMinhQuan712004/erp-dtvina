import { useApiClient } from '@nocobase/app-client';
import type { RoundingMethod } from '@erp2/accounting-calc';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import { COMPANY_CURRENCY, useCurrencies } from '#hooks/use-currencies';
import { useFeatureOff } from '#lib/features';
import { useListData } from '#hooks/use-list-data';

import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';
import { bankDefaults } from './bank-defaults.js';
import { recalculate, type Refusal } from './calc.js';

/**
 * What the form does when something is typed (docs/design/accounting-ui.md 6, "Hành vi phía trình duyệt", after
 * `payment_entry.js`): the kind decides the party and the accounts, a mode of payment brings its account, a party brings its
 * name and its receivable or payable account, a bank account brings the account of the books, and every change works the
 * figures out again (`calc.ts`). The server has no "details of this party" call, so the form reads the catalog records the way
 * the line editor does (`documents/<type>/records/<id>`).
 */

type Record_ = Record<string, unknown>;

const text = (value: unknown): string => {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  return '';
};

const firstLine = (record: Record_, key: string): Record_ | undefined => {
  const lines = (record.lines ?? {}) as Record<string, Record_[] | undefined>;
  return lines[key]?.[0];
};

export interface SettingsData {
  readonly roundingMethod?: RoundingMethod;
  /** B17 (Accounts Settings): a stored rate of any age may be typed over; off, the rate cells are locked (`erpnext.stale_rate_allowed`). */
  readonly allowStale?: boolean;
}

export interface CompanyData {
  readonly [name: string]: string | null | undefined;
}

/** The accounting settings and the company, the two things the payment screens ask. */
export function usePaymentSettings(): {
  readonly settings: SettingsData;
  readonly company: CompanyData;
  readonly ready: boolean;
} {
  // With Kế toán off the accounting settings are closed: Bán hàng's own answer carries what the form reads.
  const booksOff = useFeatureOff('accounting');
  const settings = useListData<{ data: SettingsData }>('accounting/settings', {
    active: !booksOff,
  });
  const company = useListData<{ data: CompanyData }>('accounting/company', {
    active: !booksOff,
  });
  const own = useListData<{
    data: { settings: SettingsData; company: CompanyData };
  }>('sales/formSettings', { active: booksOff });
  if (booksOff)
    return {
      settings: own.data?.data.settings ?? {},
      company: own.data?.data.company ?? {},
      ready: Boolean(own.data),
    };
  return {
    settings: settings.data?.data ?? {},
    company: company.data?.data ?? {},
    ready: Boolean(settings.data && company.data),
  };
}

/** The money side and the party side of a kind: the field of each account. */
export const sidesOf = (
  kind: string,
): {
  readonly party?: 'paidFrom' | 'paidTo';
  readonly money: readonly ('paidFrom' | 'paidTo')[];
} =>
  kind === 'receive'
    ? { party: 'paidFrom', money: ['paidTo'] }
    : kind === 'pay'
      ? { party: 'paidTo', money: ['paidFrom'] }
      : { money: ['paidFrom', 'paidTo'] };

export interface PaymentEngine {
  /** Every change the person makes goes through here: the figures follow, and what the change implies is brought in. */
  readonly change: (next: CatalogDraft) => void;
  /** Puts a draft the screen built (the rows of "Lấy chứng từ còn nợ") into the form and works the figures again. */
  readonly commit: (next: CatalogDraft) => void;
  readonly refusal: Refusal | undefined;
  /** B17: the side whose rate the day has none of (`ACCOUNTING_FX_RATE_MISSING`), so the rate cell names it. */
  readonly rateMissing: readonly ('source' | 'target')[];
  /** The record of a catalog, read once. */
  readonly record: (
    catalog: string,
    id: string,
  ) => Promise<Record_ | undefined>;
}

export function usePaymentEngine({
  draft,
  onChange,
  settings,
  company,
}: {
  readonly draft: CatalogDraft;
  /** Left out, the payment reads only and nothing is worked out. */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly settings: SettingsData;
  readonly company: CompanyData;
}): PaymentEngine {
  const api = useApiClient();
  const currencies = useCurrencies();
  const booksOff = useFeatureOff('accounting');
  const draftRef = useRef(draft);
  const changeRef = useRef(onChange);
  const contextOf = () => ({
    roundingMethod: settings.roundingMethod ?? 'bankers',
    bankChargesAccount: text(company.bankChargesAccount),
    costCenter: text(company.costCenter),
    companyCurrency: currencies.base,
    precisions: Object.fromEntries(
      currencies.list.map((item) => [item.code, item.precision]),
    ),
  });
  const contextRef = useRef(contextOf());
  useLayoutEffect(() => {
    draftRef.current = draft;
    changeRef.current = onChange;
    contextRef.current = contextOf();
  });
  const cacheRef = useRef(new Map<string, Promise<Record_ | undefined>>());
  const [refusal, setRefusal] = useState<Refusal>();
  const [rateMissing, setRateMissing] = useState<('source' | 'target')[]>([]);

  const record = useCallback(
    (catalog: string, id: string): Promise<Record_ | undefined> => {
      const key = `${catalog}:${id}`;
      const held = cacheRef.current.get(key);
      if (held) return held;
      const asked = api
        .request<{ data: Record_ }>({
          path: `documents/${catalog}/records/${encodeURIComponent(id)}`,
        })
        .then((answer) => answer.data)
        .catch(() => undefined);
      cacheRef.current.set(key, asked);
      return asked;
    },
    [api],
  );

  /** Works the figures out for a draft and hands it to the form. */
  const finish = useCallback((next: CatalogDraft) => {
    const result = recalculate(next, contextRef.current);
    setRefusal(result.refusal);
    draftRef.current = result.draft;
    changeRef.current?.(result.draft);
  }, []);

  const withValues = useCallback(
    (values: Record<string, string>): CatalogDraft => ({
      ...draftRef.current,
      values: { ...draftRef.current.values, ...values },
    }),
    [],
  );

  /**
   * The rate of a currency on the voucher's date (`payment_entry.js` `set_exchange_rate`, `get_exchange_rate`): the company's currency
   * is 1; a day with no rate leaves the cell empty and says so. Two accounts of one currency share a rate.
   */
  const fillRates = useCallback(async () => {
    const values = draftRef.current.values;
    const base = COMPANY_CURRENCY;
    const from = values.paidFromAccountCurrency || base;
    const to = values.paidToAccountCurrency || base;
    const date = values.postingDate ?? '';
    const missing: ('source' | 'target')[] = [];
    const rateOf = async (code: string): Promise<string> => {
      if (code === base) return '1';
      const got = await api
        .request<{ data: { rate: number | string } }>({
          path: booksOff ? 'sales/exchangeRate' : 'accounting/exchangeRate',
          query: booksOff
            ? { from: code, to: base, date }
            : { from: code, to: base, date, forType: 'paymentEntry' },
        })
        .then((answer) => Number(answer.data.rate) || 0)
        .catch(() => 0);
      return got ? String(got) : '';
    };
    const source = await rateOf(from);
    const target = from === to ? source : await rateOf(to);
    const now = draftRef.current.values;
    if (
      (now.paidFromAccountCurrency || base) !== from ||
      (now.paidToAccountCurrency || base) !== to ||
      now.postingDate !== date
    )
      return;
    if (!source) missing.push('source');
    if (!target && to !== from) missing.push('target');
    setRateMissing(missing);
    finish(
      withValues({ sourceExchangeRate: source, targetExchangeRate: target }),
    );
  }, [api, booksOff, finish, withValues]);

  /** What the account is: its use (a bank account asks for the bank's reference) and its currency. */
  const fillAccountTypes = useCallback(
    async (fields: readonly ('paidFrom' | 'paidTo')[]) => {
      const values: Record<string, string> = {};
      let currencyChanged = false;
      for (const field of fields) {
        const held = draftRef.current.values;
        const id = held[field];
        const found = id ? await record('account', id) : undefined;
        values[`${field}AccountType`] = text(found?.accountType);
        // An account kept in the company's currency takes the debt's on the party side, the bank account's on the money side.
        const declared = text(found?.accountCurrency);
        let code = id ? declared || COMPANY_CURRENCY : '';
        if (id && code === COMPANY_CURRENCY) {
          if (field === sidesOf(held.paymentType).party)
            code = held.partyCurrency || COMPANY_CURRENCY;
          else {
            const bankId =
              held.paymentType === 'internalTransfer'
                ? held[`${field}BankAccount`]
                : held.bankAccount;
            const bank = bankId
              ? await record('bankAccount', bankId)
              : undefined;
            code = text(bank?.currency) || COMPANY_CURRENCY;
          }
        }
        if (code !== (draftRef.current.values[`${field}AccountCurrency`] ?? ''))
          currencyChanged = true;
        values[`${field}AccountCurrency`] = code;
      }
      finish(withValues(values));
      if (currencyChanged) void fillRates();
    },
    [record, finish, withValues, fillRates],
  );

  const fillMode = useCallback(
    async (id: string) => {
      const found = id ? await record('modeOfPayment', id) : undefined;
      if (draftRef.current.values.modeOfPayment !== id) return;
      const account = text(firstLine(found ?? {}, 'accounts')?.defaultAccount);
      const kind = draftRef.current.values.paymentType;
      const side = sidesOf(kind).money[0];
      if (!account || !side) return;
      finish(withValues({ [side]: account }));
      void fillAccountTypes([side]);
    },
    [record, finish, withValues, fillAccountTypes],
  );

  const fillBank = useCallback(
    async (id: string) => {
      if (!id) return finish(withValues({ bank: '', bankAccountNo: '' }));
      const found = await record('bankAccount', id);
      if (!found || draftRef.current.values.bankAccount !== id) return;
      const side = sidesOf(draftRef.current.values.paymentType).money[0];
      const values: Record<string, string> = {
        bankAccountNo: text(found.bankAccountNo),
        bank: text(found.bank),
      };
      if (side && text(found.companyAccount))
        values[side] = text(found.companyAccount);
      finish(withValues(values));
      if (side) void fillAccountTypes([side]);
    },
    [record, finish, withValues, fillAccountTypes],
  );

  const fillParty = useCallback(
    async (id: string) => {
      const type = draftRef.current.values.partyType;
      if (!id || !type) return;
      const found = await record(type, id);
      if (!found || draftRef.current.values.party !== id) return;
      const sides = sidesOf(draftRef.current.values.paymentType);
      const own = text(firstLine(found, 'accounts')?.account);
      const fallback = text(
        company[
          type === 'customer'
            ? 'defaultReceivableAccount'
            : 'defaultPayableAccount'
        ],
      );
      const values: Record<string, string> = {
        partyCurrency: '',
        partyName: text(found.name),
        partyBankAccount: '',
      };
      if (sides.party) values[sides.party] = own || fallback;
      // The company's own bank, and the account of the books behind it, when nothing is chosen yet.
      const money = sides.money[0];
      if (money && !draftRef.current.values[money])
        values[money] = text(company.defaultBankAccount);
      // `get_default_company_bank_account` (bank_account.py 122): the company bank account the party names starts the payment while it is
      // in use, else the company's default one; the party's own default account fills "Tài khoản ngân hàng của đối tác"
      // (`get_party_bank_account`). The account of the books behind the company's follows below, through `fillBank`.
      const bankId = text(found.defaultBankAccount);
      const named = bankId ? await record('bankAccount', bankId) : undefined;
      // The party's own account and the company's default one are read only for a customer or a supplier (`get_party_details`).
      const defaults = await bankDefaults(
        api,
        type,
        id,
        named ? { id: bankId, active: named.active !== false } : undefined,
      );
      if (defaults.company) values.bankAccount = defaults.company;
      if (defaults.party) values.partyBankAccount = defaults.party;
      const touched: ('paidFrom' | 'paidTo')[] = [
        ...(sides.party ? [sides.party] : []),
        ...(money && values[money] ? [money] : []),
      ];
      finish({
        ...withValues(values),
        lines: { ...draftRef.current.lines, references: [] },
      });
      void fillAccountTypes(touched);
      if (values.bankAccount) void fillBank(values.bankAccount);
    },
    [api, record, company, finish, withValues, fillAccountTypes, fillBank],
  );

  const fillTaxes = useCallback(
    async (catalog: string, id: string) => {
      if (!id) {
        finish({
          ...draftRef.current,
          lines: { ...draftRef.current.lines, taxes: [] },
        });
        return;
      }
      const found = await record(catalog, id);
      if (!found) return;
      const rows =
        ((found.lines ?? {}) as Record<string, Record_[]>).taxes ?? [];
      const lines: LineDraft[] = rows.map((row, index) => ({
        key: `template-tax-${index}`,
        values: {
          chargeType: [
            'actual',
            'onPreviousRowAmount',
            'onPreviousRowTotal',
          ].includes(text(row.chargeType))
            ? text(row.chargeType)
            : 'onPaidAmount',
          rowId: text(row.rowId),
          accountHead: text(row.accountHead),
          description: text(row.description),
          costCenter: text(row.costCenter),
          rate: text(row.rate),
          taxAmount: text(row.taxAmount),
          addDeductTax: text(row.addDeductTax) === 'deduct' ? 'deduct' : 'add',
          includedInPaidAmount:
            text(row.includedInPrintRate) === 'true' ? 'true' : '',
        },
      }));
      finish({
        ...draftRef.current,
        lines: { ...draftRef.current.lines, taxes: lines },
      });
    },
    [record, finish],
  );

  const change = useCallback(
    (next: CatalogDraft) => {
      const before = draftRef.current;
      const changed = (name: string) =>
        (before.values[name] ?? '') !== (next.values[name] ?? '');
      const values: Record<string, string> = { ...next.values };
      const lines: Record<string, readonly LineDraft[]> = { ...next.lines };

      // A new kind: who pays whom, and which accounts are whose.
      if (changed('paymentType')) {
        const kind = values.paymentType;
        const was = before.values.paymentType;
        if (kind === 'internalTransfer') {
          Object.assign(values, {
            partyType: '',
            party: '',
            partyName: '',
            partyCurrency: '',
            partyBankAccount: '',
            paidFrom: '',
            paidTo: '',
            paidFromAccountType: '',
            paidToAccountType: '',
            paidFromAccountCurrency: '',
            paidToAccountCurrency: '',
            sourceExchangeRate: '1',
            targetExchangeRate: '1',
            bankAccount: '',
            salesTaxesAndChargesTemplate: '',
            purchaseTaxesAndChargesTemplate: '',
          });
          lines.references = [];
          lines.taxes = [];
        } else {
          const partyType = kind === 'receive' ? 'customer' : 'supplier';
          if (values.partyType !== partyType || was === 'internalTransfer') {
            Object.assign(values, {
              partyType,
              party: '',
              partyName: '',
              partyBankAccount: '',
              salesTaxesAndChargesTemplate: '',
              purchaseTaxesAndChargesTemplate: '',
            });
            lines.references = [];
            lines.taxes = [];
          }
          // The accounts of the old kind are on the wrong sides: start them again.
          const sides = sidesOf(kind);
          values.paidFrom = '';
          values.paidTo = '';
          values.paidFromAccountType = '';
          values.paidToAccountType = '';
          values.paidFromAccountCurrency = '';
          values.paidToAccountCurrency = '';
          values.sourceExchangeRate = '1';
          values.targetExchangeRate = '1';
          if (sides.party)
            values[sides.party] = text(
              company[
                partyType === 'customer'
                  ? 'defaultReceivableAccount'
                  : 'defaultPayableAccount'
              ],
            );
          const money = sides.money[0];
          if (money) values[money] = text(company.defaultBankAccount);
          values.bankAccount = '';
        }
        finish({ values, lines });
        const touched = (['paidFrom', 'paidTo'] as const).filter(
          (field) => values[field],
        );
        setRateMissing([]);
        void fillAccountTypes(touched);
        if (values.modeOfPayment) void fillMode(values.modeOfPayment);
        return;
      }

      // A new kind of party (the segmented control) starts the party and its accounts over.
      if (changed('partyType')) {
        Object.assign(values, {
          party: '',
          partyName: '',
          partyBankAccount: '',
          salesTaxesAndChargesTemplate: '',
          purchaseTaxesAndChargesTemplate: '',
        });
        lines.references = [];
        lines.taxes = [];
        const sides = sidesOf(values.paymentType);
        if (sides.party)
          values[sides.party] = text(
            company[
              values.partyType === 'customer'
                ? 'defaultReceivableAccount'
                : 'defaultPayableAccount'
            ],
          );
      }
      // `payment_entry.js`: two accounts of one currency have one rate, whichever of the two the person types.
      const sameCurrency =
        (values.paidFromAccountCurrency || COMPANY_CURRENCY) ===
        (values.paidToAccountCurrency || COMPANY_CURRENCY);
      if (sameCurrency && changed('sourceExchangeRate'))
        values.targetExchangeRate = values.sourceExchangeRate;
      else if (sameCurrency && changed('targetExchangeRate'))
        values.sourceExchangeRate = values.targetExchangeRate;
      if (changed('sourceExchangeRate') || changed('targetExchangeRate'))
        setRateMissing([]);
      finish({ values, lines });
      if (
        changed('postingDate') &&
        (values.paidFromAccountCurrency || values.paidToAccountCurrency)
      )
        void fillRates();
      if (changed('party')) void fillParty(values.party);
      if (changed('modeOfPayment')) void fillMode(values.modeOfPayment);
      if (changed('bankAccount')) void fillBank(values.bankAccount);
      const moved = new Set((['paidFrom', 'paidTo'] as const).filter(changed));
      if (changed('partyCurrency')) {
        const side = sidesOf(values.paymentType).party;
        if (side) moved.add(side);
      }
      for (const side of ['paidFrom', 'paidTo'] as const)
        if (changed(`${side}BankAccount`)) moved.add(side);
      if (changed('bankAccount')) {
        const side = sidesOf(values.paymentType).money[0];
        if (side) moved.add(side);
      }
      if (moved.size) void fillAccountTypes([...moved]);
      if (changed('salesTaxesAndChargesTemplate'))
        void fillTaxes(
          'salesTaxesAndChargesTemplate',
          values.salesTaxesAndChargesTemplate,
        );
      if (changed('purchaseTaxesAndChargesTemplate'))
        void fillTaxes(
          'purchaseTaxesAndChargesTemplate',
          values.purchaseTaxesAndChargesTemplate,
        );
    },
    [
      company,
      finish,
      fillParty,
      fillMode,
      fillBank,
      fillAccountTypes,
      fillRates,
      fillTaxes,
    ],
  );

  return { change, commit: finish, refusal, rateMissing, record };
}
