// The overview closes up the steps a person does not see, and a page to make a record asks for the right to make it.
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { describe, expect, it } from 'vitest';

import { flowOf } from '../../client/components/module-board/flow.js';
import { withCreateAccess } from '../../client/routing/create-access.js';

const places = {
  orders: { column: '1' },
  receipts: { column: '3' },
  invoices: { column: '5' },
  returns: { column: '3 / 6', side: true },
};

describe('flowOf', () => {
  it('keeps every place when all the steps are there', () => {
    const flow = flowOf(places, Object.keys(places), [3], false);
    expect(flow.column('returns')).toBe('3 / 6');
    expect(flow.joins).toEqual([2, 4]);
    expect(flow.drops).toEqual([{ column: 3, under: 'returns' }]);
  });

  it('closes up a hidden step, with its arrow and the room the wide card held for it', () => {
    const flow = flowOf(places, ['orders', 'receipts', 'returns'], [3], false);
    expect(flow.column('receipts')).toBe('3');
    // What is left fits one row (#303): the lower card follows, with no arrow leading to it.
    expect(flow.column('returns')).toBe('5');
    expect(flow.joins).toEqual([2]);
    expect(flow.drops).toEqual([]);
    expect(flow.template.match(/172px/g)).toHaveLength(3);
  });
});

describe('withCreateAccess', () => {
  const route = (
    path: string,
    more: Partial<AppClientRegisteredRoute> = {},
  ): AppClientRegisteredRoute =>
    ({ name: path, path, ...more }) as AppClientRegisteredRoute;

  it('closes the new page under a list with the create of its type', () => {
    const [list] = withCreateAccess([
      route('orders', {
        authz: {
          resource: { type: 'composite', id: 'doc.salesOrder' },
          action: 'view',
        },
        children: [route('new'), route(':id')],
      }),
    ]);
    const children = list!.children as ReturnType<typeof withCreateAccess>;
    expect(children[0]!.createOf).toEqual(['salesOrder']);
    expect(children[1]!.createOf).toBeUndefined();
  });
});
