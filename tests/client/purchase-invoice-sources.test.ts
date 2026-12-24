import { describe, expect, it } from 'vitest';

import { addressSources } from '../../client/pages/purchasing/invoice/source-lines.js';

const read = (query: string) => addressSources(new URLSearchParams(query));

describe('what a new purchase invoice starts from', () => {
  it('reads the address a work item and "Tạo ▾" write', () => {
    expect(read('source=purchaseReceipt:r1&workItem=w1')).toEqual({
      receipts: ['r1'],
      order: '',
    });
    expect(read('source=purchaseOrder:o1')).toEqual({
      receipts: [],
      order: 'o1',
    });
  });

  it('still reads the record pages’ own address, and nothing of another source', () => {
    expect(read('receipt=r1,r2')).toEqual({
      receipts: ['r1', 'r2'],
      order: '',
    });
    expect(read('order=o1')).toEqual({ receipts: [], order: 'o1' });
    expect(read('source=salesOrder:s1')).toEqual({ receipts: [], order: '' });
  });
});
