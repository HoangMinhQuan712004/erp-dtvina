import { useListData } from '#hooks/use-list-data';

import { BOM_KEY } from '../../../pages/manufacturing/bom/model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';

/** `server/project/dtvina/item-specs/boms.ts`. */
export interface ItemBom {
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
  readonly standard: boolean;
}
export interface BomOfItem {
  readonly product: boolean;
  /** It has a BOM the reader may not open. */
  readonly hidden: boolean;
  readonly bom: ItemBom | null;
  readonly materials: readonly {
    /** The line: one BOM may take a material twice. */
    readonly id: string;
    readonly itemId: string;
    readonly itemName: string;
    readonly qty: number;
    readonly uom: string;
  }[];
}

const SCOPES = [`documents/${BOM_KEY}`, 'documents/item'];

/**
 * The BOM of every product, by item. Every cell of a list asks this one path at once, so the list makes one request
 * (`use-list-data.ts` joins them).
 */
export function useItemBoms():
  Readonly<Record<string, ItemBom | null>> | undefined {
  return useListData<{ data: Readonly<Record<string, ItemBom | null>> }>(
    'dtv/itemBoms',
    { scopes: SCOPES },
  ).data?.data;
}

/** What one item is made of; asks nothing for who may not view BOMs. */
export function useItemBom(itemId: string): {
  readonly made: BomOfItem | undefined;
  readonly failed: boolean;
} {
  const may = useDocumentCan(itemId ? BOM_KEY : '', 'view').can;
  const { data, error } = useListData<{ data: BomOfItem }>(
    `dtv/itemBoms/${encodeURIComponent(itemId)}`,
    { active: may && itemId !== '', scopes: SCOPES },
  );
  return { made: data?.data, failed: Boolean(error) && !data };
}
