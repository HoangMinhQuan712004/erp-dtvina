import type { ComponentType } from 'react';

import type {
  CatalogRefs,
  DocumentTypeDescription,
} from '#components/document-list';
import type { RecordSummaryItem } from '#components/record-page/context';
import type { RecordPageBundle } from '#components/record-page/model';

import type { CatalogKey } from './config.js';
import { useCustomerSummary } from './customer-summary.js';
import type { LineDraft } from './form-model.js';
import { ItemImage } from './item-image.js';
import { useItemSummary } from './item-summary.js';
import type { CatalogPlace } from './modules.js';
import { usePriceListSummary } from './price-list-summary.js';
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
  item: { Lead: ItemImage, useSummary: useItemSummary },
  priceList: { Lines: PriceLinesEditor, useSummary: usePriceListSummary },
  customer: { useSummary: useCustomerSummary },
};
