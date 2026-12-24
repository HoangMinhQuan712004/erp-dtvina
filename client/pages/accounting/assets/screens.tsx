import type { RecordPageContextValue } from '#components/record-page/context';

import { changesOf, createBody } from '../../catalogs/form-model.js';
import { knownDimensionFieldnames } from '../dimensions/use-dimensions.js';
import type { ScreenConfig } from '../doc-screen/types.js';
import { ASSET_CARD, MOVEMENT_CARD, MOVEMENT_EXTRAS } from './list-cards.js';
import { ASSET_COLUMNS_FOR_LIST } from './list-cells.js';
import { AssetActions } from './asset-actions.js';
import { ASSET_STATIC, MOVEMENT_STATIC, SHIFT_STATIC } from './config.js';
import { AssetStatusBadge } from './status.js';
import { AssetFields } from './fields.js';
import { MovementFields, companyNow } from './movement-fields.js';
import { ShiftFields } from './shift-fields.js';
import {
  ASSET_SHIFT_COLUMNS_FOR_LIST,
  MOVEMENT_COLUMNS_FOR_LIST,
} from './list-cells.js';
import { MovementsTab } from './movements.js';
import { AssetViewLeft, MovementViewLeft, MovementViewMain } from './view.js';
import { ScheduleTab } from './schedule-tab.js';
import {
  ASSET_BOOKS,
  ASSET_WRITTEN,
  BOOK_WRITTEN,
  MOVEMENT_LINES,
  MOVEMENT_LINE_WRITTEN,
  MOVEMENT_WRITTEN,
  SHIFT_LINES,
  SHIFT_LINE_WRITTEN,
  SHIFT_WRITTEN,
} from './model.js';
import {
  MachineActions,
  MachineWork,
} from '../../manufacturing/short/machine.js';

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
  return Object.keys(values).length || Object.keys(lines).length
    ? out
    : undefined;
};

/**
 * The cells a person writes on a card, plus the accounting dimensions in use (their field names are the company's, not ours): a
 * list of fixed names alone dropped a dimension typed on the form, the body came out empty and "Lưu nháp" sent nothing while it
 * said "Đã lưu" (P5 flow).
 */
const writtenCells = (): readonly string[] => [
  ...ASSET_WRITTEN,
  ...knownDimensionFieldnames(),
];

const ASSET_TABLES = { [ASSET_BOOKS]: BOOK_WRITTEN } as const;
const MOVEMENT_TABLES = { [MOVEMENT_LINES]: MOVEMENT_LINE_WRITTEN } as const;
const SHIFT_TABLES = { [SHIFT_LINES]: SHIFT_LINE_WRITTEN } as const;

/**
 * Thẻ tài sản (Asset): a document that is approved and cancelled. The depreciation books are the card's table; the next tabs are the
 * schedule of each book (B20-2, "Lịch khấu hao") and the movements of the card. The buttons of the card by its state (Split, Scrap,
 * Sell, Restore: asset.js `refresh`) sit beside its state in the header.
 */
export const ASSET_SCREEN: ScreenConfig = {
  ...ASSET_STATIC,
  approvable: true,
  ledger: true,
  // The card's own state (sold, scrapped, being built, broken) is a second chip of the header beside the document's.
  stateBadge: (record) => {
    const status =
      typeof record.assetStatus === 'string' ? record.assetStatus : '';
    return status && !['draft', 'submitted', 'cancelled'].includes(status) ? (
      <AssetStatusBadge status={status} size='sm' />
    ) : null;
  },
  Fields: AssetFields,
  view: {
    booksOffOnly: true,
    left: (page) => <AssetViewLeft page={page} />,
    tab: {
      labelKey: 'accounting.assetScreen.movementsTab',
      main: (page) => (
        <div data-slot='view-main'>
          <MovementsTab page={page} />
        </div>
      ),
      hides: ['movements'],
    },
    title: (record) =>
      typeof record.assetName === 'string' ? record.assetName : '',
    typeLabel: (record) =>
      typeof record.number === 'string' ? record.number : '',
  },
  initial: () => ({ assetQuantity: '1' }),
  listCells: ASSET_COLUMNS_FOR_LIST,
  cardParts: ASSET_CARD,
  body: (description, draft) =>
    written(
      createBody(description, draft),
      writtenCells(),
      ASSET_TABLES,
    ) as ReturnType<NonNullable<ScreenConfig['body']>>,
  changes: (description, base, draft) =>
    written(changesOf(description, base, draft), writtenCells(), ASSET_TABLES),
  stateActions: (page) => (
    <>
      {page.bundle.record.status === 'draft' ? null : (
        <MachineActions page={page} />
      )}
      <AssetActions page={page} />
    </>
  ),
  extraTabs: (context) => [
    // What runs on the machine of this card (a project of short forms with stations).
    ...(context.machines
      ? [
          {
            value: 'machineWork',
            first: true,
            label: context.t('manufacturingShort.machine.tab'),
            count: context.workCount,
            content: (page: RecordPageContextValue) => (
              <MachineWork by='asset' id={String(page.bundle.record.id)} />
            ),
          },
        ]
      : []),
    // The depreciation schedule is the books' (docs/design/tai-san-khong-ke-toan.md, 4.2): no tab while Kế toán is off.
    ...(context.booksOff
      ? []
      : [
          {
            value: 'schedule',
            label: context.t('accounting.assetScreen.scheduleTab'),
            content: (page: RecordPageContextValue) => (
              <ScheduleTab page={page} canEdit={context.mayEdit(page)} />
            ),
          },
        ]),
    {
      value: 'movements',
      label: context.t('accounting.assetScreen.movementsTab'),
      count: context.movementCount,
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
  mainCount: (draft) => (draft.lines[MOVEMENT_LINES] ?? []).length,
  Fields: MovementFields,
  shortFrame: true,
  confirmsOnly: true,
  cardParts: MOVEMENT_CARD,
  listExtras: MOVEMENT_EXTRAS,
  listCells: MOVEMENT_COLUMNS_FOR_LIST,
  view: {
    left: (page, description) => (
      <MovementViewLeft page={page} description={description} />
    ),
    tab: {
      labelKey: 'stockShort.view.assets',
      main: (page, description) => (
        <MovementViewMain page={page} description={description} />
      ),
    },
    typeLabel: () => 'stockShort.view.movement',
  },
  initial: () => ({ transactionDate: companyNow() }),
  // The short form asks no purpose: it is worked out from the rows (`derived`), and with no row it is a transfer.
  shortInitial: { purpose: 'transfer' },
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
    written(
      createBody(description, draft),
      MOVEMENT_WRITTEN,
      MOVEMENT_TABLES,
    ) as ReturnType<NonNullable<ScreenConfig['body']>>,
  changes: (description, base, draft) =>
    written(
      changesOf(description, base, draft),
      MOVEMENT_WRITTEN,
      MOVEMENT_TABLES,
    ),
};

/**
 * Phân bổ ca (Asset Shift Allocation): a document that is approved and cancelled. The first save fills the schedule of the card's book;
 * the next saves change the shift of each period; approving it replaces the schedule, cancelling it puts the old one back.
 */
export const SHIFT_SCREEN: ScreenConfig = {
  ...SHIFT_STATIC,
  approvable: true,
  mainCount: (draft) => (draft.lines[SHIFT_LINES] ?? []).length,
  Fields: ShiftFields,
  listCells: ASSET_SHIFT_COLUMNS_FOR_LIST,
  body: (description, draft) =>
    written(
      createBody(description, draft),
      SHIFT_WRITTEN,
      SHIFT_TABLES,
    ) as ReturnType<NonNullable<ScreenConfig['body']>>,
  changes: (description, base, draft) =>
    written(changesOf(description, base, draft), SHIFT_WRITTEN, SHIFT_TABLES),
};
