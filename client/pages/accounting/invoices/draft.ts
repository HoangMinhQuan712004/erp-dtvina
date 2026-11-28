import type { RoundingMethod } from '@erp2/accounting-calc';

import type { DocumentTypeDescription } from '#components/document-list';

import { draftOf, type CatalogDraft } from '../../catalogs/form-model.js';
import { amountOf, NO_CONTEXT, plain, recalculate } from './calc.js';
import type { InvoiceKind } from './kinds.js';

/** Starting drafts of an invoice: a new one, and a return or debit note made from an approved invoice. */

/** Today as the posting date starts: the person's own calendar day, not UTC's. */
export function today(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** What a row of the item table needs on screen that the server does not store. */
export function withPseudo(draft: CatalogDraft): CatalogDraft {
  return {
    ...draft,
    lines: {
      ...draft.lines,
      items: (draft.lines.items ?? []).map((row) => ({
        ...row,
        values: {
          ...row.values,
          uomDiffers:
            row.values.uom &&
            row.values.stockUom &&
            row.values.uom !== row.values.stockUom
              ? 'true'
              : '',
        },
      })),
    },
  };
}

export type InvoiceForm = 'regular' | 'return' | 'debitNote';

/** The draft of a return or a debit note made from an approved invoice (docs/design/accounting-ui.md 5, "Trả hàng"). */
export function draftFromOriginal(
  kind: InvoiceKind,
  description: DocumentTypeDescription,
  original: Readonly<Record<string, unknown>>,
  form: Exclude<InvoiceForm, 'regular'>,
  roundingMethod: RoundingMethod | undefined,
): CatalogDraft {
  const base = draftOf(description, original);
  const values: Record<string, string> = {
    ...base.values,
    postingDate: today(),
    dueDate: '',
    returnAgainst: String(original.id),
    isReturn: form === 'return' ? 'true' : 'false',
    isDebitNote: form === 'debitNote' ? 'true' : 'false',
    updateOutstandingForSelf: form === 'return' ? 'true' : 'false',
    totalAdvance: '',
    outstandingAmount: '',
    paidAmount: '',
    isPaid: 'false',
    onHold: 'false',
    releaseDate: '',
    holdComment: '',
    allocateAdvancesAutomatically: 'false',
    paymentStatus: '',
  };
  const itemLink =
    kind.key === 'sales' ? 'salesInvoiceItem' : 'purchaseInvoiceItem';
  const items = (base.lines.items ?? []).map((row, index) => ({
    key: `return-item-${index}`,
    values: {
      ...row.values,
      [itemLink]: row.key,
      qty:
        form === 'return'
          ? plain(-Math.abs(amountOf(row.values.qty)))
          : row.values.qty,
    },
  }));
  const taxes = (base.lines.taxes ?? []).map((row, index) => ({
    key: `return-tax-${index}`,
    values: { ...row.values },
  }));
  const draft = withPseudo({
    values,
    lines: {
      ...base.lines,
      items,
      taxes,
      advances: [],
      paymentSchedule: [],
      itemWiseTaxDetails: [],
    },
  });
  const result = recalculate(draft, {
    ...NO_CONTEXT,
    kind: kind.key,
    roundingMethod: roundingMethod ?? 'bankers',
  });
  return result.draft;
}

