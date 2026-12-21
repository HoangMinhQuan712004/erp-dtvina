import type { RoundingMethod } from '@erp2/accounting-calc';

import type { DocumentTypeDescription } from '#components/document-list';

import { companyToday } from '#lib/company-day';
import { draftOf, type CatalogDraft } from '../../catalogs/form-model.js';
import { amountOf, NO_CONTEXT, plain, recalculate } from './calc.js';
import type { InvoiceKind } from './kinds.js';

/** Starting drafts of an invoice: a new one, and a return or debit note made from an approved invoice. */

/** Today as the posting date starts: the company's calendar day (`client/lib/company-day.ts`), not UTC's. */
export const today = (): string => companyToday();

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

export type InvoiceForm = 'regular' | 'return';

/** The draft of a return made from an approved invoice (docs/design/accounting-ui.md 5, "Trả hàng"). */
export function draftFromOriginal(
  kind: InvoiceKind,
  description: DocumentTypeDescription,
  original: Readonly<Record<string, unknown>>,
  form: Exclude<InvoiceForm, 'regular'>,
  roundingMethod: RoundingMethod | undefined,
): CatalogDraft {
  const base = draftOf(description, original);
  const reset: Record<string, string> = {
    postingDate: today(),
    dueDate: '',
    returnAgainst: String(original.id),
    isReturn: form === 'return' ? 'true' : 'false',
    isDebitNote: 'false',
    updateOutstandingForSelf: form === 'return' ? 'true' : 'false',
    totalAdvance: '',
    outstandingAmount: '',
    paidAmount: '',
    isPaid: 'false',
    isPos: 'false',
    onHold: 'false',
    releaseDate: '',
    holdComment: '',
    allocateAdvancesAutomatically: 'false',
    paymentStatus: '',
    // A return of imported goods carries no import tax and no declaration of its own.
    customsDeclarationNo: '',
    customsDeclarationDate: '',
    customsExchangeRate: '',
    importVatPaidDate: '',
    importTaxReceiptNo: '',
  };
  // Only what this invoice type has: a sales invoice has no `isPaid` or `onHold`, and the server refuses a field it does not know.
  const known = new Set(description.fields.map((field) => field.name));
  const values: Record<string, string> = {
    ...base.values,
    ...Object.fromEntries(
      Object.entries(reset).filter(([name]) => known.has(name)),
    ),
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

/**
 * The sales invoice the "Bán" button of a card opens (asset.py `make_sales_invoice`, with the quantity of `sell_asset`): one row of the
 * card's item with the card, the quantity to sell and what the card is worth now. Everything else (name, unit, account, price) comes
 * from the item the way picking it does (`useInvoiceEngine` fills a row that has only its item), and the person types the price.
 */
export function draftWithCard(
  base: CatalogDraft,
  card: Readonly<Record<string, unknown>>,
  quantity: number,
): CatalogDraft {
  const text = (value: unknown): string =>
    typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  const count = Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
  return {
    ...base,
    lines: {
      ...base.lines,
      items: [
        {
          key: `card-${text(card.id)}`,
          values: {
            itemCode: text(card.itemCode),
            qty: String(count),
            isFixedAsset: 'true',
            asset: text(card.id),
            assetGrossValue: text(card.totalAssetCost),
            assetValueAfterDepreciation: text(card.valueAfterDepreciation),
          },
        },
      ],
    },
  };
}
