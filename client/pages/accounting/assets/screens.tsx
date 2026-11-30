import { changesOf, createBody } from '../../catalogs/form-model.js';
import type { ScreenConfig } from '../doc-screen/types.js';
import { ASSET_COLUMNS_FOR_LIST } from './list-cells.js';
import { ASSET_STATIC, MOVEMENT_STATIC } from './config.js';
import { AssetFields } from './fields.js';
import { MovementFields, companyNow } from './movement-fields.js';
import { MovementsTab } from './movements.js';
import {
  ASSET_BOOKS,
  ASSET_WRITTEN,
  BOOK_WRITTEN,
  MOVEMENT_LINES,
  MOVEMENT_LINE_WRITTEN,
  MOVEMENT_WRITTEN,
} from './model.js';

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

/** The body without the cells the server keeps itself (the status, the cost, the figures of the books). */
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
  return Object.keys(values).length || Object.keys(lines).length ? out : undefined;
};

const ASSET_TABLES = { [ASSET_BOOKS]: BOOK_WRITTEN } as const;
const MOVEMENT_TABLES = { [MOVEMENT_LINES]: MOVEMENT_LINE_WRITTEN } as const;

/**
 * Thẻ tài sản (Asset): a document that is approved and cancelled. The depreciation books are the card's table; the next tab is the
 * movements of the card. The Lịch khấu hao tab (the schedule, B20-2) goes between the two: add it to `extraTabs` before "movements".
 */
export const ASSET_SCREEN: ScreenConfig = {
  ...ASSET_STATIC,
  approvable: true,
  Fields: AssetFields,
  initial: () => ({ assetQuantity: '1' }),
  listCells: ASSET_COLUMNS_FOR_LIST,
  body: (description, draft) =>
    written(createBody(description, draft), ASSET_WRITTEN, ASSET_TABLES) as ReturnType<
      NonNullable<ScreenConfig['body']>
    >,
  changes: (description, base, draft) =>
    written(changesOf(description, base, draft), ASSET_WRITTEN, ASSET_TABLES),
  extraTabs: (context) => [
    {
      value: 'movements',
      label: context.t('accounting.assetScreen.movementsTab'),
      content: (page) => <MovementsTab page={page} />,
    },
  ],
};

/**
 * Điều chuyển tài sản (Asset Movement): approving moves the cards, cancelling moves them back. `?fromAsset=<id>` (the card's "Tạo điều
 * chuyển") opens the form with that card in its first row as a transfer (asset.js `transfer_asset`).
 */
export const MOVEMENT_SCREEN: ScreenConfig = {
  ...MOVEMENT_STATIC,
  approvable: true,
  Fields: MovementFields,
  initial: () => ({ transactionDate: companyNow() }),
  from: {
    param: 'fromAsset',
    load: async (api, id) => {
      const { data } = await api.request<{
        data: Record<string, unknown>;
      }>({ path: `documents/asset/records/${encodeURIComponent(id)}` });
      return {
        values: { purpose: 'transfer' },
        lines: {
          [MOVEMENT_LINES]: [
            {
              asset: data.id,
              assetName: data.assetName,
              sourceLocation: data.location,
              fromEmployee: data.custodian,
            },
          ],
        },
      };
    },
  },
  body: (description, draft) =>
    written(createBody(description, draft), MOVEMENT_WRITTEN, MOVEMENT_TABLES) as ReturnType<
      NonNullable<ScreenConfig['body']>
    >,
  changes: (description, base, draft) =>
    written(changesOf(description, base, draft), MOVEMENT_WRITTEN, MOVEMENT_TABLES),
};
