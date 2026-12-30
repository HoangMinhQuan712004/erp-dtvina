import { describe, expect, it } from 'vitest';

import {
  machineState,
  mayBreak,
} from '../../client/project/dtvina/machines/model.js';
import { MACHINE_PAGES } from '../../client/project/dtvina/machines/pages.js';
import {
  onCompanyClock,
  repairBody,
  untouchedTimes,
} from '../../client/project/dtvina/machines/repair.js';
import { BLOCKS } from '../../client/pages/settings/permissions/role-page/model.js';
import { LEVEL_TABLE } from '../../server/permissions/levels.js';

describe('the state of a machine', () => {
  it('is one of three, and the core’s own where the machine is not in use', () => {
    expect(machineState('submitted', false)).toBe('running');
    expect(machineState('submitted', true)).toBe('due');
    expect(machineState('inMaintenance', false)).toBe('due');
    // Broken goes before due.
    expect(machineState('outOfOrder', true)).toBe('repairing');
    for (const status of ['draft', 'sold', 'scrapped', 'cancelled', '']) {
      expect(machineState(status, true)).toBeUndefined();
      expect(mayBreak(status)).toBe(false);
    }
  });
});

describe('a repair', () => {
  it('sends the parts it used, without the rate and the value of the ledger', () => {
    expect(
      repairBody({
        values: {
          asset: 'a',
          repairStatus: 'completed',
          completionDate: '2026-12-30T09:15',
          totalRepairCost: '5',
        },
        lines: {
          invoices: [],
          stockItems: [
            {
              values: {
                itemCode: 'i',
                warehouse: 'k',
                consumedQuantity: 2,
                valuationRate: 9,
                totalValue: 18,
              },
            },
          ],
        },
      }),
    ).toEqual({
      values: {
        asset: 'a',
        repairStatus: 'completed',
        completionDate: '2026-12-30T09:15:00+07:00',
      },
      lines: {
        stockItems: [
          { values: { itemCode: 'i', warehouse: 'k', consumedQuantity: 2 } },
        ],
      },
    });
    expect(repairBody({ values: { totalRepairCost: '5' } })).toBeUndefined();
    expect(repairBody(undefined)).toBeUndefined();
    // Every part taken off again is a change too.
    expect(repairBody({ lines: { stockItems: [] } })).toEqual({
      lines: { stockItems: [] },
    });
  });

  it('shows its times on the clock of the company, and leaves alone those nobody touched', () => {
    const saved = {
      values: { failureDate: '2026-12-30T02:15:00.000Z', description: '' },
      lines: {},
    };
    const shown = onCompanyClock(saved);
    expect(shown.values.failureDate).toBe('2026-12-30T09:15');
    const typed = {
      ...shown,
      values: { ...shown.values, description: 'Kêu to' },
    };
    expect(untouchedTimes(saved, shown, typed).values).toEqual({
      failureDate: saved.values.failureDate,
      description: 'Kêu to',
    });
    const moved = {
      ...shown,
      values: { ...shown.values, failureDate: '2026-12-30T08:00' },
    };
    expect(untouchedTimes(saved, shown, moved).values.failureDate).toBe(
      '2026-12-30T08:00',
    );
  });
});

it('the pages of machines and repairs are ours', () => {
  expect(Object.keys(MACHINE_PAGES).sort()).toEqual([
    'accountingAssetRepairs',
    'accountingAssetRepairsNew',
    'accountingAssetRepairsRecord',
    'accountingAssets',
    'accountingAssetsRecord',
  ]);
});

it('a level of Tài sản gives the repair and the maintenance, and the page of a role has a row for each', () => {
  const { work, addEdit, viewOnly } = LEVEL_TABLE.assets;
  expect(work).toEqual(
    expect.arrayContaining(['assetRepair', 'assetMaintenanceLog']),
  );
  expect(BLOCKS.assets.documents.flatMap((row) => row.types)).toEqual(work);
  expect(BLOCKS.assets.lists.flatMap((row) => row.types).sort()).toEqual(
    [...Object.keys(addEdit), ...viewOnly].sort(),
  );
});
