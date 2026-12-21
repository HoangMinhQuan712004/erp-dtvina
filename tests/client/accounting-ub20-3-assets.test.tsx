// U-B20-3: the value adjustment, the repair and the capitalisation of an asset (asset_value_adjustment.js, asset_repair.json/.js,
// asset_capitalization.js, asset.js `refresh`):
//   - the difference of an adjustment is the new value less the value now, empty until the new value is typed;
//   - a repair shows the completion date, the cost capitalising and the months it adds by ERPNext's `depends_on`, and completing it takes "now";
//   - the downtime is the hours between the failure and the completion of a completed repair;
//   - a capitalisation adds the value of its cards and the quantity times the rate of its services;
//   - the card's menu offers the adjustment and the repair by its state, and a draft composite card asks to be capitalised;
//   - the two new states of a card have colours of their own, and each document opens from a card with `?fromAsset`.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { describe, expect, it, vi } from 'vitest';

import {
  adjustButtons,
  capitalizationTotals,
  completeRepair,
  differenceOf,
  downtimeOf,
  needsCapitalization,
  repairRules,
  serviceAmount,
} from '../../client/pages/accounting/assets/adjust-model.js';
import {
  CAPITALIZATION_SCREEN,
  REPAIR_SCREEN,
  VALUE_ADJUSTMENT_SCREEN,
} from '../../client/pages/accounting/assets/adjust-screens.js';
import { AssetStatusBadge } from '../../client/pages/accounting/assets/status.js';
import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';
import zhCN from '../../client/locales/zh-CN.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const row = (values: Record<string, string>) => ({ values });

describe('the value adjustment', () => {
  it('works the difference out from the value now and the new value, and leaves it empty until the new value is typed', () => {
    expect(differenceOf('5000000', '4000000')).toBe('-1000000');
    expect(differenceOf('5000000', '5500000.5')).toBe('500000.5');
    expect(differenceOf('5000000', '5000000')).toBe('0');
    expect(differenceOf('5000000', '')).toBe('');
  });

  it('opens from a card with the card, its category and its value now', async () => {
    const request = vi.fn(async ({ path }: { path: string }) =>
      path.includes('valueAdjustmentDefaults')
        ? {
            data: {
              currentAssetValue: 4800000,
              costCenter: 'cc-1',
              assetCategory: 'cat-1',
              financeBooks: [null],
            },
          }
        : { data: { id: 'asset-1' } },
    );
    const loaded = await VALUE_ADJUSTMENT_SCREEN.from!.load(
      { request } as never,
      'asset-1',
      new URLSearchParams(),
    );
    expect(loaded.values).toEqual({
      asset: 'asset-1',
      assetCategory: 'cat-1',
      currentAssetValue: '4800000',
      costCenter: 'cc-1',
    });
  });
});

describe('the repair', () => {
  const card = { saved: true, fullyDepreciated: false };

  it('shows the completion date only for a completed repair, and asks for it there', () => {
    expect(repairRules({ repairStatus: 'pending' }, card, 0)).toMatchObject({
      completionShown: false,
      completionRequired: false,
    });
    expect(repairRules({ repairStatus: 'completed' }, card, 0)).toMatchObject({
      completionShown: true,
      completionRequired: true,
    });
  });

  it('offers to capitalise the cost only once the repair is saved, and the months only when it is on', () => {
    expect(
      repairRules({}, { saved: false, fullyDepreciated: false }, 0)
        .capitalizeShown,
    ).toBe(false);
    expect(repairRules({}, card, 0)).toMatchObject({
      capitalizeShown: true,
      lifeShown: false,
    });
    expect(
      repairRules({ capitalizeRepairCost: 'true' }, card, 0).lifeShown,
    ).toBe(true);
    // asset_repair.js `refresh`: a fully depreciated card cannot take the cost.
    expect(
      repairRules({}, { saved: true, fullyDepreciated: true }, 0)
        .capitalizeLocked,
    ).toBe(true);
  });

  it('asks for the purchase invoices of a completed repair that has a cost', () => {
    expect(
      repairRules({ repairStatus: 'completed' }, card, 100).invoicesRequired,
    ).toBe(true);
    expect(
      repairRules({ repairStatus: 'completed' }, card, 0).invoicesRequired,
    ).toBe(false);
    expect(
      repairRules({ repairStatus: 'pending' }, card, 100).invoicesRequired,
    ).toBe(false);
  });

  it('completes with "now" when there is no completion date, and keeps the one that is there', () => {
    expect(completeRepair({}, '2026-11-30T09:00')).toEqual({
      repairStatus: 'completed',
      completionDate: '2026-11-30T09:00',
    });
    expect(
      completeRepair({ completionDate: '2026-11-29T08:00' }, '2026-11-30T09:00'),
    ).toEqual({
      repairStatus: 'completed',
      completionDate: '2026-11-29T08:00',
    });
  });

  it('counts the downtime in hours of a completed repair only', () => {
    const times = {
      failureDate: '2026-11-29T08:00',
      completionDate: '2026-11-29T20:30',
    };
    expect(downtimeOf({ ...times, repairStatus: 'completed' })).toBe('12.50');
    expect(downtimeOf({ ...times, repairStatus: 'pending' })).toBe('');
    expect(downtimeOf({ repairStatus: 'completed', failureDate: '' })).toBe('');
  });

  it('opens from a card with the card only', async () => {
    const request = vi.fn(async () => ({ data: { id: 'asset-1' } }));
    const loaded = await REPAIR_SCREEN.from!.load(
      { request } as never,
      'asset-1',
      new URLSearchParams(),
    );
    expect(loaded.values).toEqual({ asset: 'asset-1' });
  });
});

describe('the capitalisation', () => {
  it('adds the value of the cards and the quantity times the rate of the services', () => {
    expect(serviceAmount({ qty: '2', rate: '1500000' })).toBe(3000000);
    expect(
      capitalizationTotals(
        [
          row({ assetValue: '4000000' }),
          row({ assetValue: '2500000.5' }),
        ],
        [row({ qty: '2', rate: '1500000' }), row({ qty: '1', rate: '250000' })],
      ),
    ).toEqual({ assets: 6500000.5, services: 3250000, total: 9750000.5 });
    expect(capitalizationTotals([], [])).toEqual({
      assets: 0,
      services: 0,
      total: 0,
    });
  });

  it('opens from a composite card with that card as the target', async () => {
    const request = vi.fn(async () => ({ data: { id: 'asset-9' } }));
    const loaded = await CAPITALIZATION_SCREEN.from!.load(
      { request } as never,
      'asset-9',
      new URLSearchParams(),
    );
    expect(loaded.values).toEqual({ targetAsset: 'asset-9' });
  });
});

describe('the buttons of a card', () => {
  const base = {
    approved: true,
    canAdjust: true,
    canRepair: true,
  };

  it('offers both on an approved or partly depreciated card, the repair alone on a fully depreciated one, none on the rest', () => {
    expect(adjustButtons({ ...base, assetStatus: 'submitted' })).toEqual({
      adjust: true,
      repair: true,
    });
    expect(
      adjustButtons({ ...base, assetStatus: 'partiallyDepreciated' }),
    ).toEqual({ adjust: true, repair: true });
    expect(adjustButtons({ ...base, assetStatus: 'fullyDepreciated' })).toEqual(
      { adjust: false, repair: true },
    );
    for (const state of ['outOfOrder', 'sold', 'scrapped', 'capitalized'])
      expect(adjustButtons({ ...base, assetStatus: state })).toEqual({
        adjust: false,
        repair: false,
      });
    expect(
      adjustButtons({ ...base, approved: false, assetStatus: 'submitted' }),
    ).toEqual({ adjust: false, repair: false });
  });

  it('leaves out what the person may not make', () => {
    expect(
      adjustButtons({ ...base, canRepair: false, assetStatus: 'submitted' })
        .repair,
    ).toBe(false);
    expect(
      adjustButtons({ ...base, canAdjust: false, assetStatus: 'submitted' })
        .adjust,
    ).toBe(false);
  });

  it('asks a draft composite card with no approved capitalisation to be capitalised', () => {
    const draft = { approved: false, draft: true, assetType: 'compositeAsset' };
    expect(needsCapitalization(draft, false)).toBe(true);
    expect(needsCapitalization(draft, true)).toBe(false);
    expect(needsCapitalization(draft, undefined)).toBe(false);
    expect(
      needsCapitalization({ ...draft, assetType: 'existingAsset' }, false),
    ).toBe(false);
    expect(needsCapitalization({ ...draft, approved: true, draft: false }, false)).toBe(
      false,
    );
  });
});

describe('the new states of a card', () => {
  it('has a colour of its own for a card out of order and a capitalised card', async () => {
    await renderWithApp(
      <>
        <AssetStatusBadge status='outOfOrder' />
        <AssetStatusBadge status='capitalized' />
      </>,
      {
        route: '/',
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: enUS },
        fetch: answerApi(() => new Response(null, { status: 404 })),
        services: authorizationServices,
      },
    );
    const colourOf = (state: string) =>
      document
        .querySelector<HTMLElement>(`[data-asset-status="${state}"]`)
        ?.style.getPropertyValue('--badge-status');
    expect(colourOf('outOfOrder')).toBe('var(--status-asset-broken)');
    expect(colourOf('capitalized')).toBe('var(--status-asset-capitalized)');
  });
});

describe('the words', () => {
  const keys = (value: unknown, prefix = ''): string[] =>
    Object.entries(value as Record<string, unknown>).flatMap(([name, item]) =>
      item && typeof item === 'object'
        ? keys(item, `${prefix}${name}.`)
        : [`${prefix}${name}`],
    );
  const scope = (locale: typeof enUS) => ({
    assetAdjust: locale.accounting.assetAdjust,
    assetAdjustScreen: locale.accounting.assetAdjustScreen,
    assetValueAdjustmentScreen: locale.accounting.assetValueAdjustmentScreen,
    assetRepairScreen: locale.accounting.assetRepairScreen,
    assetCapitalizationScreen: locale.accounting.assetCapitalizationScreen,
    assetAdjustActions: locale.accounting.assetAdjustActions,
    assetStockLines: locale.accounting.assetStockLines,
  });

  it('are in the three languages with the same keys', () => {
    expect(keys(scope(viVN as never)).sort()).toEqual(
      keys(scope(enUS)).sort(),
    );
    expect(keys(scope(zhCN as never)).sort()).toEqual(
      keys(scope(enUS)).sort(),
    );
  });

  it('name the two states in Vietnamese as the owner reads them', () => {
    expect(viVN.accounting.asset.options.assetStatus.outOfOrder).toBe(
      'Đang hỏng',
    );
  });
});
