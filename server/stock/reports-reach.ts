import {
  MAX_SCAN,
  type DocumentCaller,
  type DocumentService,
} from '../documents/service.js';
import { EVERYTHING, type Reach } from './reports-shared.js';

/**
 * The items and warehouses a caller may open, as the stock reports need them (K3): `null` for a kind they may open whole, the ids for a
 * scoped caller, and `undefined` when they may not open that kind at all. Read page by page; an unrestricted caller reads nothing.
 * The routes of the reports and the print of the stock books share it, so a print shows what the screen shows.
 */
async function idsOf(
  documents: DocumentService,
  caller: DocumentCaller,
  type: 'item' | 'warehouse',
): Promise<Set<string> | null | undefined> {
  const scope = await documents.viewScope(caller, documents.type(type));
  if (scope === false) return undefined;
  if (scope === true) return null;
  const ids = new Set<string>();
  for (let offset = 0; ; offset += MAX_SCAN) {
    const page = await documents.list(
      caller,
      type,
      { limit: MAX_SCAN, offset },
      { idsOnly: true, scan: true },
    );
    for (const item of page.items) ids.add(String(item.id));
    if (page.items.length < MAX_SCAN) break;
  }
  return ids;
}

/** `undefined` when the caller may not view items or warehouses at all. */
export async function reachFor(
  documents: DocumentService,
  caller: DocumentCaller,
): Promise<Reach | undefined> {
  const [items, warehouses] = await Promise.all([
    idsOf(documents, caller, 'item'),
    idsOf(documents, caller, 'warehouse'),
  ]);
  if (items === undefined || warehouses === undefined) return undefined;
  return items === null && warehouses === null
    ? EVERYTHING
    : { items, warehouses };
}
