import { changesOf, createBody } from '../../catalogs/form-model.js';
import type { DocumentCellRenderers } from '#components/document-list';
import type { ScreenConfig } from '../doc-screen/types.js';
import {
  CAPITALIZATION_ASSET_WRITTEN,
  CAPITALIZATION_ASSETS,
  CAPITALIZATION_SERVICE_WRITTEN,
  CAPITALIZATION_SERVICES,
  CAPITALIZATION_WRITTEN,
  REPAIR_INVOICE_WRITTEN,
  REPAIR_INVOICES,
  REPAIR_WRITTEN,
  VALUE_ADJUSTMENT_WRITTEN,
} from './adjust-model.js';
import {
  CAPITALIZATION_STATIC,
  REPAIR_STATIC,
  VALUE_ADJUSTMENT_STATIC,
} from './adjust-config.js';
import { AssetLink } from './asset-link.js';
import { CapitalizationFields } from './capitalization-fields.js';
import { RepairFields } from './repair-fields.js';
import { ValueAdjustmentFields } from './value-adjustment-fields.js';

type Body = {
  values?: Record<string, unknown>;
  lines?: Record<string, { values: Record<string, unknown> }[]>;
};

const pickFrom = (
  from: Record<string, unknown> | undefined,
  allowed: readonly string[],
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(from ?? {}).filter(([name]) => allowed.includes(name)),
  );

/** The body without the cells the server works out itself (the difference, the totals, the names, the saved value of a consumed card). */
const written = (
  body: Body | undefined,
  head: readonly string[],
  tables: Readonly<Record<string, readonly string[]>>,
): Body | undefined => {
  if (!body) return undefined;
  const lines = Object.fromEntries(
    Object.entries(body.lines ?? {})
      .filter(([key]) => key in tables)
      .map(([key, rows]) => [
        key,
        rows.map((row) => ({ values: pickFrom(row.values, tables[key]) })),
      ]),
  );
  const values = pickFrom(body.values, head);
  const out: Body = {
    ...(body.values ? { values } : {}),
    ...(Object.keys(lines).length ? { lines } : {}),
  };
  return Object.keys(values).length || Object.keys(lines).length
    ? out
    : undefined;
};

/** The card a document is for, in the list (a column that holds the card's id reads as its number). */
const cardCell =
  (field: string): NonNullable<DocumentCellRenderers[string]> =>
  (record) =>
    typeof record[field] === 'string' && record[field] ? (
      <AssetLink id={String(record[field])} />
    ) : null;

interface Reader {
  readonly request: <T>(options: { path: string }) => Promise<T>;
}

const cardOf = async (api: Reader, id: string): Promise<Record<string, unknown>> =>
  (
    await api.request<{ data: Record<string, unknown> }>({
      path: `documents/asset/records/${encodeURIComponent(id)}`,
    })
  ).data;

/**
 * Đánh giá lại tài sản (Asset Value Adjustment): `?fromAsset=<id>` (the card's "Đánh giá lại", asset.js `create_asset_value_adjustment`)
 * opens the form with the card, its category and its value now.
 */
export const VALUE_ADJUSTMENT_SCREEN: ScreenConfig = {
  ...VALUE_ADJUSTMENT_STATIC,
  approvable: true,
  Fields: ValueAdjustmentFields,
  listCells: { asset: cardCell('asset') },
  from: {
    param: 'fromAsset',
    load: async (api, id) => {
      const [{ data }, card] = await Promise.all([
        api.request<{
          data: {
            currentAssetValue: number;
            costCenter: string | null;
            assetCategory: string | null;
          };
        }>({
          path: `accounting/assets/${encodeURIComponent(id)}/valueAdjustmentDefaults`,
        }),
        cardOf(api, id),
      ]);
      return {
        values: {
          asset: card.id,
          assetCategory: data.assetCategory ?? '',
          currentAssetValue: String(data.currentAssetValue),
          costCenter: data.costCenter ?? '',
        },
        lines: {},
      };
    },
  },
  body: (description, draft) =>
    written(createBody(description, draft), VALUE_ADJUSTMENT_WRITTEN, {}) as ReturnType<
      NonNullable<ScreenConfig['body']>
    >,
  changes: (description, base, draft) =>
    written(changesOf(description, base, draft), VALUE_ADJUSTMENT_WRITTEN, {}),
};

const REPAIR_TABLES = { [REPAIR_INVOICES]: REPAIR_INVOICE_WRITTEN } as const;

/** Sửa chữa tài sản (Asset Repair): `?fromAsset=<id>` opens it with the card (asset.js `create_asset_repair`). */
export const REPAIR_SCREEN: ScreenConfig = {
  ...REPAIR_STATIC,
  approvable: true,
  ledger: true,
  mainCount: (draft) => (draft.lines[REPAIR_INVOICES] ?? []).length,
  Fields: RepairFields,
  listCells: { asset: cardCell('asset') },
  from: {
    param: 'fromAsset',
    load: async (api, id) => {
      const card = await cardOf(api, id);
      return { values: { asset: card.id }, lines: {} };
    },
  },
  body: (description, draft) =>
    written(createBody(description, draft), REPAIR_WRITTEN, REPAIR_TABLES) as ReturnType<
      NonNullable<ScreenConfig['body']>
    >,
  changes: (description, base, draft) =>
    written(changesOf(description, base, draft), REPAIR_WRITTEN, REPAIR_TABLES),
};

const CAPITALIZATION_TABLES = {
  [CAPITALIZATION_ASSETS]: CAPITALIZATION_ASSET_WRITTEN,
  [CAPITALIZATION_SERVICES]: CAPITALIZATION_SERVICE_WRITTEN,
} as const;

/** Vốn hoá tài sản (Asset Capitalization): `?fromAsset=<id>` opens it with the composite card as its target (asset.js `create_asset_capitalization`). */
export const CAPITALIZATION_SCREEN: ScreenConfig = {
  ...CAPITALIZATION_STATIC,
  approvable: true,
  ledger: true,
  mainCount: (draft) =>
    (draft.lines[CAPITALIZATION_ASSETS] ?? []).length +
    (draft.lines[CAPITALIZATION_SERVICES] ?? []).length,
  Fields: CapitalizationFields,
  listCells: { targetAsset: cardCell('targetAsset') },
  from: {
    param: 'fromAsset',
    load: async (api, id) => {
      const card = await cardOf(api, id);
      return { values: { targetAsset: card.id }, lines: {} };
    },
  },
  body: (description, draft) =>
    written(
      createBody(description, draft),
      CAPITALIZATION_WRITTEN,
      CAPITALIZATION_TABLES,
    ) as ReturnType<NonNullable<ScreenConfig['body']>>,
  changes: (description, base, draft) =>
    written(
      changesOf(description, base, draft),
      CAPITALIZATION_WRITTEN,
      CAPITALIZATION_TABLES,
    ),
};
