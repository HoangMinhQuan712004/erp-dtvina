import type { ComponentType } from 'react';

import type {
  CatalogRefs,
  DocumentTypeDescription,
} from '#components/document-list';
import type { RecordSummaryItem } from '#components/record-page/context';
import type { RecordPageBundle } from '#components/record-page/model';

import type { LineRules } from './conditions.js';
import type { LineHints } from './lines-editor.js';
import type { CatalogKey } from './config.js';
import { useCustomerSummary } from './customer-summary.js';
import type { LineDraft } from './form-model.js';
import { ItemImage } from './item-image.js';
import { useItemSummary } from './item-summary.js';
import type { CatalogPlace } from './modules.js';
import {
  ITEM_DEFAULTS_SPEC,
  ITEM_TAX_SPEC,
  ITEM_TAXES_SPEC,
  CREDIT_LIMIT_SPEC,
  PAYABLE_ACCOUNTS_SPEC,
  RECEIVABLE_ACCOUNTS_SPEC,
  MODE_ACCOUNT_SPEC,
  PURCHASE_TAXES_SPEC,
  SALES_TAXES_SPEC,
  TERMS_SPEC,
  LETTER_SPEC,
  RULE_ACCOUNTS_SPEC,
  RULE_CONDITIONS_SPEC,
  linesFor,
} from './line-specs.js';
import { PeriodClosedLines } from './period-lines.js';
import {
  DimensionDefaultsLines,
  DimensionFilterLines,
} from './dimension-lines.js';
import { PriceLinesEditor } from './price-lines.js';

export interface CatalogLinesProps {
  readonly place: CatalogPlace;
  /** The line table as the type describes it. */
  readonly line: DocumentTypeDescription['lines'][number];
  readonly rows: readonly LineDraft[];
  /** Left out, the lines are read only. */
  readonly onChange?: (rows: readonly LineDraft[]) => void;
  /** Translated problems by field path (`lines.<key>.<index on screen>.<field>`). */
  readonly problems: Readonly<Record<string, string>>;
  /** The names of the records the saved lines point to. */
  readonly refs?: CatalogRefs;
  /** The rules of the table's cells (`CatalogConfig.lineRules`). */
  readonly rules?: LineRules;
  /** The record's own values, which a rule of a cell may look at. */
  readonly parent?: Readonly<Record<string, string>>;
  /** What an empty cell takes from the group or the company, and the cells left out for now. */
  readonly hints?: LineHints;
}

/** What one catalog adds to the shared screens beyond its configuration (`config.ts`). */
export interface CatalogParts {
  /** A line table, drawn after the fields in the record's "Thông tin" tab and in the add form, with its heading. */
  readonly Lines?: ComponentType<CatalogLinesProps>;
  /** Drawn above the fields of an existing record's "Thông tin" tab (an item's picture). */
  readonly Lead?: ComponentType<{
    readonly recordId: string;
    readonly name: string;
  }>;
  /** The figures of the record drawer's "Tóm tắt"; a hook, so it may read more. */
  readonly useSummary?: (
    bundle: RecordPageBundle | undefined,
    place: CatalogPlace,
  ) => readonly RecordSummaryItem[];
}

/** Only the lazy pages import this, so a catalog's components stay out of the startup bundle. */
export const CATALOG_PARTS: Partial<Record<CatalogKey, CatalogParts>> = {
  item: {
    Lead: ItemImage,
    useSummary: useItemSummary,
    Lines: linesFor('item', {
      itemDefaults: ITEM_DEFAULTS_SPEC,
      taxes: ITEM_TAXES_SPEC,
    }),
  },
  itemGroup: {
    Lines: linesFor('itemGroup', {
      itemGroupDefaults: ITEM_DEFAULTS_SPEC,
      taxes: ITEM_TAXES_SPEC,
    }),
  },
  customerGroup: {
    Lines: linesFor('customerGroup', {
      accounts: RECEIVABLE_ACCOUNTS_SPEC,
      creditLimits: CREDIT_LIMIT_SPEC,
    }),
  },
  supplier: {
    Lines: linesFor('supplier', { accounts: PAYABLE_ACCOUNTS_SPEC }),
  },
  supplierGroup: {
    Lines: linesFor('supplierGroup', { accounts: PAYABLE_ACCOUNTS_SPEC }),
  },
  // No summary: the count of lines is the heading of its own section, so "Số dòng giá" would say it twice (R4-4).
  priceList: { Lines: PriceLinesEditor },
  customer: {
    useSummary: useCustomerSummary,
    Lines: linesFor('customer', {
      accounts: RECEIVABLE_ACCOUNTS_SPEC,
      creditLimits: CREDIT_LIMIT_SPEC,
    }),
  },
  paymentTermsTemplate: {
    Lines: linesFor('paymentTermsTemplate', TERMS_SPEC),
  },
  dunningType: { Lines: linesFor('dunningType', { dunningLetterText: LETTER_SPEC }) },
  bankTransactionRule: {
    Lines: linesFor('bankTransactionRule', {
      descriptionRules: RULE_CONDITIONS_SPEC,
      accounts: RULE_ACCOUNTS_SPEC,
    }),
  },
  accountingPeriod: { Lines: PeriodClosedLines },
  accountingDimension: { Lines: DimensionDefaultsLines },
  accountingDimensionFilter: { Lines: DimensionFilterLines },
  modeOfPayment: { Lines: linesFor('modeOfPayment', MODE_ACCOUNT_SPEC) },
  salesTaxesAndChargesTemplate: {
    Lines: linesFor('salesTaxesAndChargesTemplate', SALES_TAXES_SPEC),
  },
  purchaseTaxesAndChargesTemplate: {
    Lines: linesFor('purchaseTaxesAndChargesTemplate', PURCHASE_TAXES_SPEC),
  },
  itemTaxTemplate: { Lines: linesFor('itemTaxTemplate', ITEM_TAX_SPEC) },
};
