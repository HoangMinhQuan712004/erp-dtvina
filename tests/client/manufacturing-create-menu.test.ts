/**
 * Sản xuất adds "Lệnh sản xuất" and "Yêu cầu nguyên liệu" to the "Tạo ▾" of a sales order (client/pages/manufacturing/routes.ts,
 * through client/lib/create-menu.ts): behind the manufacturing switch, on a confirmed order that is delivered by a delivery note.
 */
import { describe, expect, it } from 'vitest';

import { createMenuEntries } from '../../client/lib/create-menu.js';
import '../../client/pages/manufacturing/routes.js';

const entry = (key: string) =>
  createMenuEntries('salesOrder').find((held) => held.key === key);

describe('Tạo ▾ of the sales order, Sản xuất entries', () => {
  it('registers both entries behind the manufacturing switch, each needing the right to create what it makes', () => {
    const work = entry('workOrder');
    const raw = entry('rawMaterial');
    expect(work?.feature).toBe('manufacturing');
    expect(raw?.feature).toBe('manufacturing');
    expect(work?.creates).toBe('workOrder');
    expect(raw?.creates).toBe('materialRequest');
    expect(work?.label).toBe('manufacturingScreens.fromOrder.workOrder.title');
    expect(raw?.label).toBe('manufacturingScreens.fromOrder.rawMaterial.title');
  });

  it('shows them on a confirmed order delivered by a note, not on a draft or a closed one', () => {
    for (const key of ['workOrder', 'rawMaterial']) {
      const held = entry(key);
      expect(held?.visible?.({ id: 'o1', status: 'approved' })).toBe(true);
      expect(held?.visible?.({ id: 'o1', status: 'active' })).toBe(true);
      expect(held?.visible?.({ id: 'o1', status: 'draft' })).toBe(false);
      expect(held?.visible?.({ id: 'o1', status: 'closed' })).toBe(false);
      expect(
        held?.visible?.({
          id: 'o1',
          status: 'approved',
          skipDeliveryNote: true,
        }),
      ).toBe(false);
    }
  });

  it('opens a dialog over the order instead of a link', () => {
    for (const key of ['workOrder', 'rawMaterial']) {
      expect(entry(key)?.dialog).toBeDefined();
      expect(entry(key)?.to).toBeUndefined();
    }
  });
});
