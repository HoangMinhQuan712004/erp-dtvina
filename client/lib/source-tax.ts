import type { CatalogDraft, LineDraft } from '../pages/catalogs/form-model.js';

/** The tax of the head of the document a line comes from (server/documents/source-taxes.ts). */
export interface HeadTax {
  readonly template: string | null;
  readonly rows: readonly {
    readonly chargeType: string;
    readonly accountHead: string | null;
    readonly description: string | null;
    readonly rate: number;
    readonly taxAmount: number;
    readonly category: string | null;
    readonly addDeductTax: string | null;
    readonly includedInPrintRate: boolean;
    readonly rowId: string | null;
  }[];
  readonly rateTemplate: string | null;
}

export interface SourceTaxLine {
  readonly id: string;
  readonly headTax?: HeadTax | null;
}

const rowSign = (
  chargeType: string,
  account: string,
  rate: number,
  amount: number,
  included: boolean,
): string =>
  [
    chargeType,
    account,
    rate,
    chargeType === 'actual' ? amount : 0,
    included,
  ].join('|');

const signOf = (tax: HeadTax | null | undefined): string =>
  !tax
    ? ''
    : (tax.template ??
      tax.rows
        .map((row) =>
          rowSign(
            row.chargeType,
            row.accountHead ?? '',
            row.rate,
            row.taxAmount,
            row.includedInPrintRate,
          ),
        )
        .join(';'));

const draftSign = (draft: CatalogDraft): string =>
  draft.values.taxesAndCharges ||
  (draft.lines.taxes ?? [])
    .filter((row) => row.values.setByItemTaxTemplate !== 'true')
    .map((row) =>
      rowSign(
        row.values.chargeType ?? '',
        row.values.accountHead ?? '',
        Number(row.values.rate) || 0,
        Number(row.values.taxAmount) || 0,
        row.values.includedInPrintRate === 'true',
      ),
    )
    .join(';');

const rowsOf = (tax: HeadTax): LineDraft[] =>
  tax.rows.map((row, index) => ({
    key: `src-tax-${index}`,
    values: {
      chargeType: row.chargeType,
      accountHead: row.accountHead ?? '',
      description: row.description ?? '',
      rate: String(row.rate),
      taxAmount: row.chargeType === 'actual' ? String(row.taxAmount) : '',
      includedInPrintRate: String(row.includedInPrintRate),
      ...(row.category ? { category: row.category } : {}),
      ...(row.addDeductTax ? { addDeductTax: row.addDeductTax } : {}),
      ...(row.rowId ? { rowId: row.rowId } : {}),
    },
  }));

/**
 * The draft with the tax of the documents the added lines came from (lỗi #266). One tax in all: its template (answered, for
 * the form to read its rows) or its rows. Different taxes: each added line without a tax of its own takes the item tax
 * template of its document's rate, so it stays at that rate. Done when lines are taken only: what the person clears later
 * is not filled again.
 */
export function sourceTax(
  draft: CatalogDraft,
  lines: readonly SourceTaxLine[],
): { readonly draft: CatalogDraft; readonly template: string } {
  const taxes = new Map(
    lines.map((line) => [`src-${line.id}`, line.headTax ?? null]),
  );
  const items = draft.lines.items ?? [];
  const added = items.filter((row) => taxes.has(row.key));
  const held = items.filter(
    (row) => !taxes.has(row.key) && row.values.itemCode,
  );
  if (!added.length) return { draft, template: '' };
  const signs = new Set(added.map((row) => signOf(taxes.get(row.key))));
  if (signs.size === 1 && (!held.length || signs.has(draftSign(draft)))) {
    const tax = taxes.get(added[0]?.key ?? '');
    if (!tax) return { draft, template: '' };
    if (tax.template) return { draft, template: tax.template };
    return {
      draft: { ...draft, lines: { ...draft.lines, taxes: rowsOf(tax) } },
      template: '',
    };
  }
  return {
    draft: {
      ...draft,
      lines: {
        ...draft.lines,
        items: items.map((row) => {
          const rate = taxes.get(row.key)?.rateTemplate;
          return rate && !row.values.itemTaxTemplate
            ? { ...row, values: { ...row.values, itemTaxTemplate: rate } }
            : row;
        }),
      },
    },
    template: '',
  };
}
