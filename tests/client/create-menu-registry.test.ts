/**
 * The registration point of "Tạo ▾" (client/lib/create-menu.ts): a module adds an entry to the menu of a record type, replaces its own
 * by key, and takes it away again. The sales order already carries the delivery note's entry (client/pages/sales/selling/routes.ts).
 */
import { lazy } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  createMenuEntries,
  registerCreateMenuEntry,
} from '../../client/lib/create-menu.js';
import '../../client/pages/sales/selling/routes.js';

const undo: (() => void)[] = [];
afterEach(() => {
  while (undo.length) undo.pop()?.();
});

describe('Tạo ▾ registry', () => {
  it('holds the delivery note entry of the sales order, shown on a confirmed order that still waits for goods', () => {
    const delivery = createMenuEntries('salesOrder').find(
      (entry) => entry.creates === 'deliveryNote',
    );
    expect(delivery).toBeDefined();
    expect(delivery?.feature).toBe('stock');
    const open = { id: 'o1', status: 'approved', progressDelivered: 40 };
    expect(delivery?.visible?.(open)).toBe(true);
    expect(delivery?.visible?.({ ...open, status: 'draft' })).toBe(false);
    expect(delivery?.visible?.({ ...open, progressDelivered: 100 })).toBe(false);
    expect(delivery?.visible?.({ ...open, skipDeliveryNote: true })).toBe(false);
    expect(delivery?.to?.(open)).toBe(
      '/sales/delivery-notes/new?source=salesOrder:o1',
    );
  });

  it('adds an entry of another module with its own switch and condition, replaces it by key and removes it', () => {
    undo.push(
      registerCreateMenuEntry({
        key: 'workOrder',
        from: 'salesOrder',
        creates: 'workOrder',
        feature: 'manufacturing',
        label: 'manufacturing.createFromOrder',
        visible: (record) => record.status === 'approved',
        to: (record) => `/manufacturing/work-orders/new?source=salesOrder:${String(record.id)}`,
      }),
    );
    const found = () =>
      createMenuEntries('salesOrder').filter((entry) => entry.key === 'workOrder');
    expect(found()).toHaveLength(1);
    expect(found()[0]?.feature).toBe('manufacturing');
    // Registered again under the same key: replaced, not doubled.
    undo.push(
      registerCreateMenuEntry({
        key: 'workOrder',
        from: 'salesOrder',
        creates: 'workOrder',
        label: 'manufacturing.createFromOrder2',
        to: () => '/x',
      }),
    );
    expect(found()).toHaveLength(1);
    expect(found()[0]?.label).toBe('manufacturing.createFromOrder2');
    // Other record types do not see it.
    expect(
      createMenuEntries('quotation').some((entry) => entry.key === 'workOrder'),
    ).toBe(false);
    undo.pop()?.();
    expect(found()).toHaveLength(0);
  });

  it('takes an entry that opens a dialog over the record instead of a link', () => {
    const Dialog = lazy(() => Promise.resolve({ default: () => null }));
    undo.push(
      registerCreateMenuEntry({
        key: 'workOrderDialog',
        from: 'salesOrder',
        creates: 'workOrder',
        feature: 'manufacturing',
        label: 'manufacturing.createFromOrder',
        dialog: Dialog,
      }),
    );
    const found = createMenuEntries('salesOrder').find((entry) => entry.key === 'workOrderDialog');
    expect(found?.dialog).toBe(Dialog);
    expect(found?.to).toBeUndefined();
  });
});
