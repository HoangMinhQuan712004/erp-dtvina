import { useMemo } from 'react';

import {
  DOCUMENT_TYPE_ROUTES,
  resolveDocumentLinks,
} from '#lib/document-links';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { routeKey } from '../../routing/route-navigation.js';
import type { WorkItem } from './model.js';

// These documents are made from their source, not from the shared "Tạo" menu, so the catalogue names no create page
// for them; a work item is exactly "from the source", so it does.
const MADE_FROM_SOURCE: Readonly<Record<string, string>> = {
  deliveryNote: 'salesDeliveryNotesNew',
  manufactureTransfer: 'manufacturingTransfersNew',
  manufactureEntry: 'manufacturingEntriesNew',
  workOrder: 'manufacturingWorkOrdersNew',
};
const WORK_TYPE_ROUTES = DOCUMENT_TYPE_ROUTES.map((entry) =>
  MADE_FROM_SOURCE[entry.type]
    ? { ...entry, create: MADE_FROM_SOURCE[entry.type] }
    : entry,
);

/**
 * Where "Lập B" and the source's number lead: the module's create page and the record page, as the routes declare. No
 * record page for who may not open the paper: its number is then plain words, never a search (#305).
 */
export function useWorkLinks(): {
  readonly create: (item: WorkItem) => string | undefined;
  readonly record: (type: string, id: string) => string | undefined;
} {
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  const links = useMemo(
    () => resolveDocumentLinks(routes, denied, routeKey, WORK_TYPE_ROUTES),
    [routes, denied],
  );
  return useMemo(
    () => ({
      // The create page reads `source` as "Tạo ▾" does, and `workItem` for the lines of a split item and for the
      // server to mark the item done (`workItemId`).
      create: (item) => {
        const path = links.creates.find(
          (entry) => entry.type === item.target.type,
        )?.path;
        if (!path) return undefined;
        const next = item.summary?.next;
        return `${path}?${new URLSearchParams({
          source: `${item.source.type}:${item.source.id}`,
          workItem: item.id,
          // A work order is made of an item, not of an order: the first line still to make.
          ...(item.target.type === 'workOrder' && next
            ? { itemId: next.itemId, qty: String(next.qty) }
            : {}),
        })}`;
      },
      record: (type, id) => links.recordPath(type, id),
    }),
    [links],
  );
}
