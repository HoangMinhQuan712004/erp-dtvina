import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

import type { DocumentTypeDescription } from '#components/document-list';
import { COMPANY_CURRENCY } from '#hooks/use-currencies';
import { useFeatureOff } from '#lib/features';

import {
  draftOf,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { today } from '../invoices/draft.js';
import {
  amountOf,
  plain,
  recalculate,
  referenceRow,
  type Outstanding,
} from './calc.js';
import type { CompanyData, SettingsData } from './engine.js';
import { sidesOf } from './engine.js';

/**
 * "Ghi nhận thanh toán" and "Hoàn tiền" (docs/design/accounting-ui.md 6): a payment started from an approved invoice. The
 * party, the account of the books the invoice posted its debt to, one allocation row for what it still owes and the amount
 * paid are filled in; the money side starts as the company's own bank. A sales invoice is paid by a receipt and a purchase
 * invoice by a payment; a return goes the other way (the customer is paid back, the supplier pays back), and its row is
 * negative.
 */

const text = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? String(value)
      : '';

/** `salesInvoice:<id>` as the add link carries it, or nothing. */
export function parseFromInvoice(
  value: string | null,
):
  | { readonly type: 'salesInvoice' | 'purchaseInvoice'; readonly id: string }
  | undefined {
  const [type, id] = (value ?? '').split(':');
  return (type === 'salesInvoice' || type === 'purchaseInvoice') && id
    ? { type, id }
    : undefined;
}

export function usePrefill({
  from,
  description,
  settings,
  company,
  ready,
}: {
  readonly from: ReturnType<typeof parseFromInvoice>;
  readonly description: DocumentTypeDescription | undefined;
  readonly settings: SettingsData;
  readonly company: CompanyData;
  readonly ready: boolean;
}): {
  readonly draft?: CatalogDraft;
  readonly number: string;
  readonly failed: boolean;
} {
  const api = useApiClient();
  const booksOff = useFeatureOff('accounting');
  const [state, setState] = useState<{
    draft?: CatalogDraft;
    number: string;
    failed: boolean;
  }>({ number: '', failed: false });
  const method = settings.roundingMethod;
  useEffect(() => {
    if (!from || !description || !ready) return;
    let live = true;
    void (async () => {
      try {
        const answer = await api.request<{ data: Record<string, unknown> }>({
          path: `documents/${from.type}/records/${encodeURIComponent(from.id)}`,
        });
        const invoice = answer.data;
        const sales = from.type === 'salesInvoice';
        const partyType = sales ? 'customer' : 'supplier';
        const isReturn = invoice.isReturn === true;
        // A sale is received and a purchase paid; a return gives the money back.
        const received = sales ? !isReturn : isReturn;
        const kind = received ? 'receive' : 'pay';
        const owed = Number(text(invoice.outstandingAmount) || '0');
        const row: Outstanding = {
          type: from.type,
          id: text(invoice.id),
          number: text(invoice.number),
          dueDate: text(invoice.dueDate) || null,
          postingDate: text(invoice.postingDate) || null,
          total:
            Number(text(invoice.roundedTotal) || '0') ||
            Number(text(invoice.grandTotal) || '0'),
          outstanding: owed,
          billNo: text(invoice.billNo),
          account: text(invoice.debitTo) || text(invoice.creditTo),
        };
        const side = sidesOf(kind);
        const money = side.money[0];
        const bank = text(company.defaultBankAccount);
        const values: Record<string, string> = {
          postingDate: today(),
          paymentType: kind,
          partyType,
          party: text(invoice[sales ? 'customer' : 'supplier']),
          partyName: text(invoice[sales ? 'customerName' : 'supplierName']),
          paidAmount: plain(Math.abs(owed)),
        };
        if (side.party) values[side.party] = row.account;
        if (money && bank) values[money] = bank;
        // No account is named with Kế toán off: the money comes in or goes out of the cash box until a source is chosen.
        if (booksOff) values.paymentSource = 'cash';
        const accounts = (['paidFrom', 'paidTo'] as const).filter(
          (name) => values[name],
        );
        for (const name of accounts) {
          try {
            const found = await api.request<{ data: Record<string, unknown> }>({
              path: `documents/account/records/${encodeURIComponent(values[name])}`,
            });
            values[`${name}AccountType`] = text(found.data.accountType);
            values[`${name}AccountCurrency`] =
              text(found.data.accountCurrency) || COMPANY_CURRENCY;
          } catch {
            values[`${name}AccountType`] = '';
          }
        }
        // `get_payment_entry`: each side's rate of the day (a foreign account asks for one; the company's own is 1), so the
        // rate cells show and the received amount is worked out from them. A day with no rate leaves the cell for the person.
        for (const [name, rate] of [
          ['paidFrom', 'sourceExchangeRate'],
          ['paidTo', 'targetExchangeRate'],
        ] as const) {
          const code = values[`${name}AccountCurrency`] || COMPANY_CURRENCY;
          if (code === COMPANY_CURRENCY) {
            values[rate] = '1';
            continue;
          }
          const got = await api
            .request<{ data: { rate: number | string } }>({
              path: booksOff ? 'sales/exchangeRate' : 'accounting/exchangeRate',
              query: {
                from: code,
                to: COMPANY_CURRENCY,
                date: values.postingDate,
                ...(booksOff ? {} : { forType: 'paymentEntry' }),
              },
            })
            .then((answer) => Number(answer.data.rate) || 0)
            .catch(() => 0);
          values[rate] = got ? String(got) : '';
        }
        const base = draftOf(description, undefined, values);
        const draft: CatalogDraft = {
          ...base,
          lines: {
            ...base.lines,
            references: [
              referenceRow(row, owed, kind, 'new-line-from-invoice'),
            ],
          },
        };
        const worked = recalculate(draft, {
          roundingMethod: method ?? 'bankers',
          bankChargesAccount: text(company.bankChargesAccount),
          costCenter: text(company.costCenter),
        }).draft;
        if (live)
          setState({
            draft: worked,
            number: row.number,
            failed: amountOf(worked.values.paidAmount) === 0 && owed === 0,
          });
      } catch {
        if (live) setState({ number: '', failed: true });
      }
    })();
    return () => {
      live = false;
    };
  }, [api, booksOff, from, description, ready, method, company]);
  return state;
}

/** `get_payment_entry` of a dunning and `make_payment_entry` of a payment request: the server makes the values and rows. */
export function serverPrefillPath(params: URLSearchParams): string | undefined {
  const dunning = params.get('fromDunning');
  if (dunning)
    return `accounting/dunnings/${encodeURIComponent(dunning)}/paymentEntry`;
  const request = params.get('fromRequest');
  if (request)
    return `accounting/paymentRequests/${encodeURIComponent(request)}/paymentEntry`;
  return undefined;
}

/**
 * The add form of a receipt or a payment that starts from a dunning or a payment request (`?fromDunning=<id>`,
 * `?fromRequest=<id>`): the server answers with the head's values and the references and deductions, as `get_payment_entry`
 * does, and the form works the totals out again from them.
 */
export function useServerPrefill({
  path,
  description,
  settings,
  company,
  ready,
}: {
  readonly path: string | undefined;
  readonly description: DocumentTypeDescription | undefined;
  readonly settings: SettingsData;
  readonly company: CompanyData;
  readonly ready: boolean;
}): { readonly draft?: CatalogDraft; readonly failed: boolean } {
  const api = useApiClient();
  const [state, setState] = useState<{ draft?: CatalogDraft; failed: boolean }>(
    {
      failed: false,
    },
  );
  const method = settings.roundingMethod;
  useEffect(() => {
    if (!path || !description || !ready) return;
    let live = true;
    void (async () => {
      try {
        const answer = await api.request<{
          data: {
            values: Record<string, unknown>;
            lines: Record<string, readonly Record<string, unknown>[]>;
          };
        }>({ path });
        const values: Record<string, string> = { postingDate: today() };
        for (const [name, value] of Object.entries(answer.data.values))
          if (value !== null && value !== undefined) values[name] = text(value);
        // `get_payment_entry` of a dunning leaves the money side and the amount to the form: the money goes into the company's
        // bank, the party's account is the one of the first invoice named, and what is paid is what the rows ask for plus the
        // fee and interest the deduction collects (a negative amount).
        const rows = answer.data.lines.references ?? [];
        const cuts = answer.data.lines.deductions ?? [];
        const receive = values.paymentType !== 'pay';
        if (
          !values[receive ? 'paidTo' : 'paidFrom'] &&
          text(company.defaultBankAccount)
        )
          values[receive ? 'paidTo' : 'paidFrom'] = text(
            company.defaultBankAccount,
          );
        const first = rows[0];
        if (
          !values[receive ? 'paidFrom' : 'paidTo'] &&
          first &&
          text(first.referenceName)
        ) {
          try {
            const bill = await api.request<{ data: Record<string, unknown> }>({
              path: `documents/${text(first.referenceDoctype)}/records/${encodeURIComponent(text(first.referenceName))}`,
            });
            const account = text(bill.data.debitTo) || text(bill.data.creditTo);
            if (account) values[receive ? 'paidFrom' : 'paidTo'] = account;
          } catch {
            // The account is left for the person to choose.
          }
        }
        if (!values.paidAmount) {
          const asked = rows.reduce(
            (sum, row) => sum + Number(text(row.allocatedAmount) || '0'),
            0,
          );
          const cut = cuts.reduce(
            (sum, row) => sum + Number(text(row.amount) || '0'),
            0,
          );
          values.paidAmount = plain(asked - cut);
        }
        for (const name of ['paidFrom', 'paidTo'] as const) {
          if (!values[name]) continue;
          try {
            const found = await api.request<{ data: Record<string, unknown> }>({
              path: `documents/account/records/${encodeURIComponent(values[name])}`,
            });
            values[`${name}AccountType`] = text(found.data.accountType);
          } catch {
            values[`${name}AccountType`] = '';
          }
        }
        const base = draftOf(description, undefined, values);
        const lines: Record<string, readonly LineDraft[]> = { ...base.lines };
        for (const [line, rows] of Object.entries(answer.data.lines))
          lines[line] = rows.map((row, index) => ({
            key: `new-line-${line}-${index}`,
            values: Object.fromEntries(
              Object.entries(row)
                .filter(([, value]) => value !== null && value !== undefined)
                .map(([name, value]) => [name, text(value)]),
            ),
          }));
        const worked = recalculate(
          { ...base, lines },
          {
            roundingMethod: method ?? 'bankers',
            bankChargesAccount: text(company.bankChargesAccount),
            costCenter: text(company.costCenter),
          },
        ).draft;
        if (live) setState({ draft: worked, failed: false });
      } catch {
        if (live) setState({ failed: true });
      }
    })();
    return () => {
      live = false;
    };
  }, [api, path, description, ready, method, company]);
  return state;
}
