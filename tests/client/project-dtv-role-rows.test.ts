import { describe, expect, it } from 'vitest';

import {
  actionsNow,
  BLOCKS,
  bodyOf,
  EMPTY,
  expectedActions,
  type Column,
  type Levels,
} from '../../client/pages/settings/permissions/role-page/model.js';
import { LEVEL_TABLE } from '../../server/permissions/levels.js';

/**
 * The table "Từng loại" of the role page mirrors the server's levels (`server/permissions/levels.ts`): a slip the server gives with a
 * level and the page does not list is granted unseen, and lost when the column is saved again.
 */
const SLIPS = ['dtvGoodsReceipt', 'dtvGoodsIssue'];
const ACTIONS = [
  'view',
  'create',
  'update',
  'delete',
  'submit',
  'cancel',
  'duplicate',
  'export',
];
const NONE: Levels = {
  prices: { sell: false, buy: false },
  subsystems: {},
  types: {},
  items: {},
};
const rowsOf = (column: Column) =>
  BLOCKS[column].documents.filter((row) =>
    row.types.some((type) => SLIPS.includes(type)),
  );

describe('the slips on the page of a role', () => {
  it('have a row each, wherever the server gives them with the level', () => {
    for (const column of ['sales', 'purchasing', 'stock'] as const) {
      const given = LEVEL_TABLE[column].work.filter((type) =>
        SLIPS.includes(type),
      );
      expect(given.length).toBeGreaterThan(0);
      expect([column, rowsOf(column)]).toEqual([
        column,
        given.map((type) => ({ key: type, types: [type], kind: 'work' })),
      ]);
    }
    expect(rowsOf('manufacturing')).toEqual([]);
  });

  it('stand beside every paper of the CRM the level of Bán hàng gives', () => {
    const ours = (types: readonly string[]) =>
      types.filter((type) => type.startsWith('dtv'));
    const given = ours(LEVEL_TABLE.sales.work);
    expect(given).toEqual(
      expect.arrayContaining(['dtvCosting', 'dtvContract']),
    );
    expect(ours(BLOCKS.sales.documents.flatMap((row) => row.types))).toEqual(
      given,
    );
  });

  it.each([
    ['none', []],
    ['view', ['view']],
    ['work', ['view', 'create', 'update', 'submit', 'duplicate']],
    ['manage', ACTIONS],
  ] as const)('show what the level %s gives', (level, actions) => {
    const draft = { ...EMPTY, levels: { stock: level } };
    for (const type of SLIPS)
      expect(expectedActions(type, ACTIONS, NONE, draft, ['stock'])).toEqual(
        actions,
      );
  });

  it('are kept and sent apart: one changed alone leaves the other as its level gives it', () => {
    const draft = {
      ...EMPTY,
      levels: { stock: 'work' as const },
      types: { dtvGoodsReceipt: ['view'] },
    };
    const columns: Column[] = ['stock'];
    expect(
      actionsNow('dtvGoodsReceipt', ACTIONS, NONE, draft, columns),
    ).toEqual(['view']);
    expect(
      actionsNow('dtvGoodsIssue', ACTIONS, NONE, draft, columns),
    ).toContain('submit');
    expect(
      Object.keys(
        bodyOf(NONE, draft, columns, (type) =>
          SLIPS.includes(type) ? ACTIONS : undefined,
        ).types ?? {},
      ),
    ).toEqual(['dtvGoodsReceipt']);
  });
});
