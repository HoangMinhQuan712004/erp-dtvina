/**
 * The three papers of a work order on the client (docs/design/san-xuat-fields/dot-3-xuat-nvl.md, dot-5-nhap-thanh-pham.md): what each
 * is called, where its pages are, and the "kind" a create page is opened with (`?kind=`). The server decides everything else
 * (`GET /api/manufacturing/workOrders/:id/paperDefaults?kind=`); the pages only draw what it says.
 */
import { textOf, type CatalogDraft } from '../../catalogs/form-model.js';

export const TRANSFER_KEY = 'manufactureTransfer';
export const ENTRY_KEY = 'manufactureEntry';
export const CONSUMPTION_KEY = 'manufactureConsumption';

export const TRANSFER_PATH = '/manufacturing/transfers';
export const ENTRY_PATH = '/manufacturing/entries';
export const CONSUMPTION_PATH = '/manufacturing/consumptions';

/** Who has the work of a paper, when that is not the reader (`may`: they may still write it). */
export interface PaperWork {
  readonly holder?: string;
  readonly may: boolean;
  readonly reassign?: { readonly itemId: string; readonly unitId: string };
}

/** Where the person who hands work out changes who does it. */
export const workItemPath = (
  reassign: NonNullable<PaperWork['reassign']>,
): string =>
  `/work?${new URLSearchParams({ tab: `unit:${reassign.unitId}`, workItem: reassign.itemId })}`;

/** What `paperDefaults` is asked for. */
export type PaperKind = 'transfer' | 'additional' | 'return' | 'entry';

export type PaperType =
  typeof TRANSFER_KEY | typeof ENTRY_KEY | typeof CONSUMPTION_KEY;

export const PAPER_PATH: Record<PaperType, string> = {
  [TRANSFER_KEY]: TRANSFER_PATH,
  [ENTRY_KEY]: ENTRY_PATH,
  [CONSUMPTION_KEY]: CONSUMPTION_PATH,
};

/** The type a kind makes. */
export const typeOfKind = (kind: PaperKind): PaperType =>
  kind === 'entry' ? ENTRY_KEY : TRANSFER_KEY;

export function kindOf(value: string | null): PaperKind {
  return value === 'additional' || value === 'return' || value === 'entry'
    ? value
    : 'transfer';
}

/** The path of the page that makes a paper of `kind` for an order. */
export function newPaperPath(kind: PaperKind, orderId: string): string {
  const base = `${PAPER_PATH[typeOfKind(kind)]}/new`;
  const query = new URLSearchParams({
    source: `workOrder:${orderId}`,
    ...(kind === 'transfer' || kind === 'entry' ? {} : { kind }),
  });
  return `${base}?${query}`;
}

/** Which kind a stored issue is: a return, an additional issue, or the plain one. */
export function kindOfRecord(
  record: Readonly<Record<string, unknown>>,
): PaperKind {
  if (record.isReturn === true) return 'return';
  if (record.isAdditionalTransfer === true) return 'additional';
  return 'transfer';
}

/** The id of the order a create page was opened for (`?source=workOrder:<id>`), or ''. */
export function orderOfSource(source: string | null): string {
  const [type, id] = (source ?? '').split(':');
  return type === 'workOrder' ? textOf(id) : '';
}

/**
 * A warehouse of the head and the same warehouse on every row of the table that has the column (ERPNext `set_warehouse`: the
 * head's warehouse is what its rows take). The server fills an empty row only on a save that sends rows, and a save that changed
 * the head alone sends none, so a paper saved without a warehouse kept rows without one (qt-mold re-check, item 5).
 */
export function followHeadWarehouse(
  held: CatalogDraft,
  table: string,
  head: string,
  rowField: string,
  next: string,
): CatalogDraft {
  return {
    ...held,
    values: { ...held.values, [head]: next },
    lines: {
      ...held.lines,
      [table]: (held.lines[table] ?? []).map((row) => ({
        ...row,
        values: { ...row.values, [rowField]: next },
      })),
    },
  };
}
