import { useApiClient } from '@nocobase/app-client';
import { useAuthorizationClient } from '@nocobase/app-plugin-authorization/client';
import {
  Suspense,
  createElement,
  useEffect,
  useMemo,
  useState,
  type ComponentType,
  type LazyExoticComponent,
  type ReactElement,
} from 'react';

import type { RecordCreateItem } from '#components/record-page/record-page';
import { useFeatures, type FeatureKey } from '#lib/features';

import { canAccess } from '../routing/document-view-access.js';

/**
 * "Tạo ▾" of a record, extended by other modules (docs: .agents/rules/sales.md, "The Tạo menu").
 *
 * A module adds an entry for a record type with `registerCreateMenuEntry`, once, when its client code loads (the module's
 * routes file is a good place). The record drawer of the type shows the entry when all of these hold: the module's switch is
 * on (`feature`), the person may create the type the entry makes (`creates`), and `visible` says yes for the record. The
 * menu is a list of links: the entry's `to` is the page that makes the document, with the record on the query as
 * `?source=<type>:<id>` as the process does. An entry can open a dialog right over the record instead (`dialog`, ERPNext's
 * "Make" dialogs): a lazy component that is drawn on the record's drawer, so the person keeps the order in view.
 *
 * Example (Sản xuất adds "Lệnh sản xuất" to a confirmed sales order):
 *
 *   registerCreateMenuEntry({
 *     key: 'workOrder',
 *     from: 'salesOrder',
 *     creates: 'workOrder',
 *     feature: 'manufacturing',
 *     label: 'manufacturing.createFromOrder',
 *     visible: (record) => ['approved', 'active'].includes(String(record.status)),
 *     to: (record) => `/manufacturing/work-orders/new?source=salesOrder:${record.id}`,
 *   });
 *
 * The same with a dialog (the drawer asks for it with `useCreateMenuState`, see below):
 *
 *   registerCreateMenuEntry({
 *     key: 'workOrder',
 *     from: 'salesOrder',
 *     creates: 'workOrder',
 *     feature: 'manufacturing',
 *     label: 'manufacturing.createFromOrder',
 *     dialog: lazy(() => import('../pages/manufacturing/from-order/dialogs.js').then((m) => ({ default: m.OrderMakeDialog }))),
 *   });
 */

/** What an entry's dialog receives: the record it was opened from, and how to close. */
export interface CreateMenuDialogProps {
  /** The id of the record the menu belongs to (for a sales order: the order). */
  readonly orderId: string;
  /** The same id, for entries of other types. */
  readonly recordId: string;
  /** The record as the drawer holds it. */
  readonly record: Readonly<Record<string, unknown>>;
  readonly onClose: () => void;
}
export interface CreateMenuEntry {
  /** Unique among the entries of one `from` type. */
  readonly key: string;
  /** The type of the record whose drawer shows the entry. */
  readonly from: string;
  /** The document type the link makes; the person needs the right to create it. */
  readonly creates: string;
  /** The module's switch: the entry is gone while it is off. Left out, the entry is always on. */
  readonly feature?: FeatureKey;
  /** Translation key of the entry's name. */
  readonly label: string;
  /** Whether the entry suits this record (its status, its lines…). Left out: always. */
  readonly visible?: (record: Readonly<Record<string, unknown>>) => boolean;
  /** Where the entry goes. Left out when `dialog` is given. */
  readonly to?: (record: Readonly<Record<string, unknown>>) => string;
  /** A lazy component drawn over the record's drawer instead of a link; it needs a drawer that uses `useCreateMenuState`. */
  readonly dialog?: LazyExoticComponent<ComponentType<CreateMenuDialogProps>>;
}

const entries: CreateMenuEntry[] = [];

/** Adds an entry; returns the function that takes it away again (tests, hot reload). */
export function registerCreateMenuEntry(entry: CreateMenuEntry): () => void {
  const at = entries.findIndex(
    (held) => held.from === entry.from && held.key === entry.key,
  );
  if (at >= 0) entries.splice(at, 1, entry);
  else entries.push(entry);
  return () => {
    const found = entries.indexOf(entry);
    if (found >= 0) entries.splice(found, 1);
  };
}

/** The entries registered for a type. */
export const createMenuEntries = (from: string): readonly CreateMenuEntry[] =>
  entries.filter((entry) => entry.from === from);

/**
 * The entries of `from` the person may use now, as the items `DocumentRecordDrawer` takes in `createItems`, and the element
 * of the dialog an entry opened (draw it once in the drawer's tree):
 *
 *   const { createItems, dialog } = useCreateMenuState('salesOrder', t);
 */
export function useCreateMenuState(
  from: string,
  translate: (key: string) => string,
): {
  readonly createItems: (bundle: {
    readonly record: Readonly<Record<string, unknown>>;
  }) => readonly RecordCreateItem[];
  readonly dialog: ReactElement | null;
} {
  const api = useApiClient();
  const client = useAuthorizationClient();
  const disabled = useFeatures().answer.disabled;
  const wanted = useMemo(
    () => [...new Set(createMenuEntries(from).map((entry) => entry.creates))],
    [from],
  );
  const [allowed, setAllowed] = useState<ReadonlySet<string>>(() => new Set());
  const [opened, setOpened] = useState<{
    readonly entry: CreateMenuEntry;
    readonly record: Readonly<Record<string, unknown>>;
  } | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all(
      wanted.map(async (type) =>
        (await canAccess(api, client, {
          resource: { type: 'composite', id: `doc.${type}` },
          action: 'create',
        }).catch(() => false))
          ? type
          : null,
      ),
    ).then((types) => {
      if (live) setAllowed(new Set(types.filter((type) => type !== null)));
    });
    return () => {
      live = false;
    };
  }, [api, client, wanted]);
  const createItems = (bundle: {
    readonly record: Readonly<Record<string, unknown>>;
  }): readonly RecordCreateItem[] =>
    createMenuEntries(from)
      .filter(
        (entry) =>
          allowed.has(entry.creates) &&
          !(entry.feature && disabled.includes(entry.feature)) &&
          (entry.visible?.(bundle.record) ?? true),
      )
      .map((entry) => ({
        key: entry.key,
        label: translate(entry.label),
        ...(entry.dialog
          ? { onSelect: () => setOpened({ entry, record: bundle.record }) }
          : { to: entry.to?.(bundle.record) ?? '' }),
      }));
  const Dialog = opened?.entry.dialog;
  const rawId = opened?.record.id;
  const id = typeof rawId === 'string' || typeof rawId === 'number' ? String(rawId) : '';
  return {
    createItems,
    dialog:
      Dialog && opened
        ? createElement(
            Suspense,
            { fallback: null },
            createElement(Dialog, {
              orderId: id,
              recordId: id,
              record: opened.record,
              onClose: () => setOpened(null),
            }),
          )
        : null,
  };
}

/** The links of `from` only (a drawer that cannot draw a dialog); entries with a dialog are left out. */
export function useCreateMenu(
  from: string,
  translate: (key: string) => string,
): (bundle: {
  readonly record: Readonly<Record<string, unknown>>;
}) => readonly RecordCreateItem[] {
  const { createItems } = useCreateMenuState(from, translate);
  return (bundle) => createItems(bundle).filter((item) => item.to !== undefined);
}
