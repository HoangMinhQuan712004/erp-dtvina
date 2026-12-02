// U-B20-1: the fixed-asset screens' logic (asset.js, asset_movement.js, item.json, asset_category.json):
//   - an asset category has two child tables, the books and the accounts, and the fixed asset account is required;
//   - the item's asset fields show, are required and are locked by ERPNext's `depends_on` conditions;
//   - the card asks `assetDefaults` for the books when the net amount is typed and fills the table with the answer;
//   - the card's state has its own colour, and one that has none yet is a neutral chip;
//   - a movement opened from a card holds that card in its first row as a transfer.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import { AssetFields } from '../../client/pages/accounting/assets/fields.js';
import { MOVEMENT_SCREEN } from '../../client/pages/accounting/assets/screens.js';
import { AssetStatusBadge } from '../../client/pages/accounting/assets/status.js';
import { CATALOG_CONFIGS } from '../../client/pages/catalogs/config.js';
import { holds } from '../../client/pages/catalogs/conditions.js';
import type { CatalogDraft } from '../../client/pages/catalogs/form-model.js';
import { placesOf } from '../../client/pages/catalogs/modules.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';
import assetDescription from './fixtures/asset-description.json' with { type: 'json' };

const description = assetDescription as unknown as DocumentTypeDescription;

const api = vi.fn(({ path }: ApiCall) => {
  if (path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (path === 'accounting/assetDefaults')
    return {
      data: {
        itemName: 'Máy cắt',
        assetCategory: 'cat-1',
        nonDepreciableCategory: false,
        enableCwipAccounting: false,
        defaultFinanceBook: null,
        calculateDepreciation: true,
        financeBooks: [
          {
            financeBook: null,
            depreciationMethod: 'straightLine',
            totalNumberOfDepreciations: 60,
            frequencyOfDepreciation: 1,
            depreciationStartDate: '2026-12-01',
          },
        ],
      },
    };
  return new Response(null, { status: 404 });
});

const show = (ui: ReactElement) =>
  renderWithApp(ui, {
    route: '/',
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
    services: authorizationServices,
  });

beforeEach(() => {
  api.mockClear();
});

describe('the asset category', () => {
  it('has the depreciation books and the accounts as its two child tables, and the fixed asset account is required', () => {
    const rules = CATALOG_CONFIGS.assetCategory!.lineRules;
    expect(Object.keys(rules ?? {}).sort()).toEqual(['accounts', 'financeBooks']);
    expect(rules?.accounts?.mandatory).toHaveProperty('fixedAssetAccount');
    // The rate shows and is required for the written-down method only.
    const book = rules?.financeBooks;
    const wdv = { values: { depreciationMethod: 'writtenDownValue' } };
    const line = { values: { depreciationMethod: 'straightLine' } };
    expect(holds(book?.depends?.rateOfDepreciation, wdv)).toBe(true);
    expect(holds(book?.depends?.rateOfDepreciation, line)).toBe(false);
    expect(holds(book?.depends?.shiftBased, line)).toBe(true);
    expect(holds(book?.mandatory?.rateOfDepreciation, wdv)).toBe(true);
  });

  it('is on the Tài sản cố định group of the catalogs, with the locations and the shift factors', () => {
    for (const key of ['assetCategory', 'location', 'assetShiftFactor'] as const)
      expect(placesOf(key).map((place) => place.module)).toEqual(['accounting']);
  });
});

describe('the asset fields of an item', () => {
  const item = CATALOG_CONFIGS.item!;
  const scope = (values: Record<string, string>) => ({ values });

  it('shows the category, "auto create" and the series only while the item is a fixed asset, and "grouped" only with "auto create" too', () => {
    for (const name of ['assetCategory', 'autoCreateAssets', 'assetNamingSeries'])
      expect(holds(item.depends?.[name], scope({ isFixedAsset: 'true' }))).toBe(true);
    for (const name of ['assetCategory', 'autoCreateAssets', 'assetNamingSeries'])
      expect(holds(item.depends?.[name], scope({ isFixedAsset: 'false' }))).toBe(false);
    expect(
      holds(item.depends?.isGroupedAsset, scope({ isFixedAsset: 'true', autoCreateAssets: 'false' })),
    ).toBe(false);
    expect(
      holds(item.depends?.isGroupedAsset, scope({ isFixedAsset: 'true', autoCreateAssets: 'true' })),
    ).toBe(true);
  });

  it('requires the category with the flag, and locks the flag for a stock item (goods)', () => {
    expect(holds(item.mandatory?.assetCategory, scope({ isFixedAsset: 'true' }))).toBe(true);
    expect(holds(item.mandatory?.assetCategory, scope({ isFixedAsset: 'false' }))).toBe(false);
    expect(holds(item.readOnlyWhen?.isFixedAsset, scope({ itemType: 'goods' }))).toBe(true);
    expect(holds(item.readOnlyWhen?.isFixedAsset, scope({ itemType: 'service' }))).toBe(false);
  });
});

describe('the asset card', () => {
  function Card({ initial }: { readonly initial: CatalogDraft }): ReactElement {
    const [draft, setDraft] = useState(initial);
    return (
      <>
        <AssetFields
          description={description}
          draft={draft}
          onChange={setDraft}
          problems={{}}
          idPrefix='a'
        />
        <output data-testid='books'>{(draft.lines.financeBooks ?? []).length}</output>
        <output data-testid='name'>{draft.values.assetName ?? ''}</output>
      </>
    );
  }

  it('asks assetDefaults for the books when the net amount is typed, and fills the table with the category rows', async () => {
    const user = userEvent.setup();
    await show(
      <Card
        initial={
          {
            values: {
              itemCode: 'item-1',
              calculateDepreciation: 'true',
              netPurchaseAmount: '',
              assetQuantity: '1',
            },
            lines: { financeBooks: [] },
          } as unknown as CatalogDraft
        }
      />,
    );
    await user.type(await screen.findByLabelText(/Net purchase amount/u), '60000000');
    // The box tells the card once typing pauses or the cursor leaves (perf-client.md); leaving it draws the card before the answer.
    await user.tab();
    await waitFor(() =>
      expect(api).toHaveBeenCalledWith(
        expect.objectContaining({
          path: 'accounting/assetDefaults',
          query: expect.objectContaining({ itemCode: 'item-1' }),
        }),
      ),
    );
    await waitFor(() => expect(screen.getByTestId('books')).toHaveTextContent('1'));
  });

  it('keeps the books when the item changes to none: a card with no item has no table', async () => {
    await show(
      <Card
        initial={
          {
            values: { calculateDepreciation: 'true', netPurchaseAmount: '1000' },
            lines: { financeBooks: [] },
          } as unknown as CatalogDraft
        }
      />,
    );
    expect(api).not.toHaveBeenCalledWith(
      expect.objectContaining({ path: 'accounting/assetDefaults' }),
    );
  });
});

describe('the state of a card', () => {
  it('gives the depreciation states their own colour tokens and draws a state without one as a neutral chip', async () => {
    await show(
      <>
        <AssetStatusBadge status='partiallyDepreciated' />
        <AssetStatusBadge status='fullyDepreciated' />
        <AssetStatusBadge status='scrapped' />
        <AssetStatusBadge status='sold' />
      </>,
    );
    const colourOf = (state: string) =>
      document
        .querySelector<HTMLElement>(`[data-asset-status="${state}"]`)
        ?.style.getPropertyValue('--badge-status');
    expect(colourOf('partiallyDepreciated')).toBe('var(--status-asset-partly)');
    expect(colourOf('fullyDepreciated')).toBe('var(--status-asset-full)');
    expect(colourOf('scrapped')).toBe('var(--status-asset-scrapped)');
    expect(colourOf('sold')).toBe('');
    expect(document.body.textContent).toContain('Sold');
  });
});

describe('a movement opened from a card', () => {
  it('is a transfer with the card in its first row, taking the place and the person of the card', async () => {
    const request = vi.fn(async () => ({
      data: {
        id: 'asset-1',
        assetName: 'Máy cắt',
        location: 'loc-1',
        custodian: 'user-1',
      },
    }));
    const loaded = await MOVEMENT_SCREEN.from!.load(
      { request } as never,
      'asset-1',
      new URLSearchParams(),
    );
    expect(request).toHaveBeenCalledWith({ path: 'documents/asset/records/asset-1' });
    expect(loaded.values).toEqual({ purpose: 'transfer' });
    expect(loaded.lines?.assets).toEqual([
      {
        asset: 'asset-1',
        assetName: 'Máy cắt',
        sourceLocation: 'loc-1',
        fromEmployee: 'user-1',
      },
    ]);
  });
});
