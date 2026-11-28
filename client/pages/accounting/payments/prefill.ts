import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

import type { DocumentTypeDescription } from '#components/document-list';

import { draftOf, type CatalogDraft } from '../../catalogs/form-model.js';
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
        const accounts = (['paidFrom', 'paidTo'] as const).filter(
          (name) => values[name],
        );
        for (const name of accounts) {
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
  }, [api, from, description, ready, method, company]);
  return state;
}
