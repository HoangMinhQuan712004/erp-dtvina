import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { accountingMailerToken } from '../accounting/accounting-mail.js';
import { accountingServiceToken } from '../accounting/service.js';
import {
  bookByHand,
  type DepreciationDeps,
} from '../accounting/asset-depreciation.js';
import {
  loadScheduleEnv,
  planRows,
  readAsset,
  readBooks,
  readSchedule,
  readSchedules,
  validateManualRows,
  writeRows,
  type StoredSchedule,
} from '../accounting/asset-schedule.js';
import type { ScheduleRow } from '../accounting/asset-schedule-math.js';
import { ASSET } from '../accounting/asset-types.js';
import { AccountingError } from '../accounting/errors.js';
import { readCompany } from '../accounting/company.js';
import { precisionOf } from '../accounting/posting-math.js';
import { auditServiceToken } from '../audit/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import {
  claimReceipt,
  finishReceipt,
  markReplayed,
  operationReceipt,
  receiptCall,
  releaseReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { callerOf, translate } from './documents.js';

const tags = ['Accounting'];
const id = z.string().min(1).max(64);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};

const Row = z.object({
  id: z.string().nullable(),
  scheduleDate: z.string(),
  depreciationAmount: z.number(),
  accumulatedDepreciationAmount: z.number(),
  journalEntry: z.string().nullable(),
  shift: z.string().nullable(),
  booked: z.boolean(),
});
const ScheduleView = z.object({
  id: z.string().nullable(),
  financeBook: z.string().nullable(),
  financeBookId: z.number(),
  status: z.enum(['draft', 'active', 'cancelled']),
  depreciationMethod: z.string().nullable(),
  rateOfDepreciation: z.number(),
  totalNumberOfDepreciations: z.number(),
  frequencyOfDepreciation: z.number(),
  expectedValueAfterUsefulLife: z.number(),
  valueAfterDepreciation: z.number(),
  dailyProrataBased: z.boolean(),
  shiftBased: z.boolean(),
  notes: z.string().nullable(),
  /** True when the schedule is worked out now and not stored yet (a new card that was not saved after it was made). */
  preview: z.boolean(),
  rows: z.array(Row),
});
const AssetQuery = z
  .object({
    asset: id,
    history: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
  })
  .strict();
const Id = z.object({ id }).strict();
const RowsBody = z
  .object({
    rows: z
      .array(
        z
          .object({
            scheduleDate: date,
            depreciationAmount: z.number().min(0).max(1e15),
          })
          .strict(),
      )
      .min(1)
      .max(1000),
  })
  .strict();
const BookBody = z
  .object({
    rowId: id.optional(),
    financeBook: id.nullable().optional(),
    date: date.optional(),
  })
  .strict();
const Booked = z.object({
  booked: z.array(
    z.object({
      rowId: z.string(),
      journalEntry: z.string(),
      scheduleDate: z.string(),
    }),
  ),
  skipped: z.number(),
});
const rowView = (row: ScheduleRow) => ({
  id: row.id ?? null,
  scheduleDate: row.scheduleDate,
  depreciationAmount: row.depreciationAmount,
  accumulatedDepreciationAmount: row.accumulatedDepreciationAmount,
  journalEntry: row.journalEntry,
  shift: row.shift,
  booked: Boolean(row.journalEntry),
});

const scheduleView = (schedule: StoredSchedule, preview = false) => ({
  id: preview ? null : schedule.id,
  financeBook: schedule.financeBook,
  financeBookId: schedule.financeBookId,
  status: schedule.status,
  depreciationMethod: schedule.depreciationMethod,
  rateOfDepreciation: schedule.rateOfDepreciation,
  totalNumberOfDepreciations: schedule.totalNumberOfDepreciations,
  frequencyOfDepreciation: schedule.frequencyOfDepreciation,
  expectedValueAfterUsefulLife: schedule.expectedValueAfterUsefulLife,
  valueAfterDepreciation: schedule.valueAfterDepreciation,
  dailyProrataBased: schedule.dailyProrataBased,
  shiftBased: schedule.shiftBased,
  notes: schedule.notes,
  preview,
  rows: schedule.rows.map(rowView),
});

/**
 * The depreciation of a card beyond `/api/documents` (B20-2, gd3-tai-san.md 3.2, 4.2, 4.3 and 11): the schedule of each book (the live
 * one, the one being made for a draft card, or the one a draft would get now), the typed rows of a Manual book, booking depreciation by
 * hand from the card. The card, the shift allocation and the entries themselves go
 * through `/api/documents`. Mounting authenticates nothing: each route installs `auth.required()` and asks for its own permission
 * (the card's `view` or `update`; the entries are made in the caller's name, so the journal entry's own permissions apply too).
 */
export const accountingDepreciationRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);

    const need = async (context: Context, action: 'update'): Promise<void> => {
      const caller = callerOf(context);
      const found = app.container.resolve(documentRegistryToken).get(ASSET);
      if (
        !found ||
        (await documents().roleScope(caller, found, action)) === false
      )
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: 'accounting',
          message: `You may not ${action} ${ASSET}.`,
        });
    };
    /** The card, read as the caller: its data scope applies (a card they cannot see is a 404). */
    const readable = async (context: Context, assetId: string) => {
      const caller = callerOf(context);
      await translate(() => documents().assertCanView(caller, ASSET));
      await translate(() => documents().get(caller, ASSET, assetId));
    };
    const deps = (context: Context): DepreciationDeps & {
      readonly asCaller: ReturnType<typeof callerOf>;
    } => {
      const caller = callerOf(context);
      return {
        database: connection,
        documents,
        callerFor: () => caller,
        asCaller: caller,
        mailer: () =>
          app.container.has(accountingMailerToken)
            ? app.container.resolve(accountingMailerToken)
            : undefined,
        holdersOf: (role) =>
          app.container.resolve(accountingServiceToken).holdersOf(role),
      };
    };

    router.get(
      '/accounting/assetSchedule',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The depreciation schedule of an asset',
        description:
          'For each depreciation book of the card: the live schedule (`active` once the card is approved, `draft` while it is being made), with its rows (date, amount, accumulated depreciation, the journal entry that booked it, the shift). A draft card that has not been saved since it was made has no stored schedule: the answer then holds the schedule it would get now, with `preview: true` and no id (nothing is written). `history=true` adds the cancelled schedules (a replaced schedule keeps its rows). 404 for a card the caller may not see. Needs view of the asset (and its data scope).',
        operationId: 'getAssetSchedule',
        responses: {
          '200': dataResponse(z.object({ schedules: z.array(ScheduleView) })),
          ...errors,
        },
      }),
      apiValidator('query', AssetQuery),
      async (context) => {
        const query = context.req.valid('query');
        await readable(context, query.asset);
        const db = connection();
        const stored = await readSchedules(
          db,
          query.asset,
          query.history ? undefined : ['draft', 'active'],
        );
        const views = stored.map((schedule) => scheduleView(schedule));
        const card = await readAsset(db, query.asset);
        if (card && card.status === 'draft' && card.calculateDepreciation) {
          const have = new Set(stored.map((item) => item.financeBookId));
          const env = await loadScheduleEnv(db);
          for (const book of await readBooks(db, query.asset)) {
            if (have.has(book.idx)) continue;
            try {
              const rows = planRows(card, book, env);
              views.push(
                scheduleView(
                  {
                    id: '',
                    asset: card.id,
                    financeBook: book.financeBook,
                    financeBookId: book.idx,
                    status: 'draft',
                    depreciationMethod: book.book.depreciationMethod,
                    rateOfDepreciation: book.book.rateOfDepreciation,
                    totalNumberOfDepreciations:
                      book.book.totalNumberOfDepreciations,
                    frequencyOfDepreciation: book.book.frequencyOfDepreciation,
                    expectedValueAfterUsefulLife:
                      book.book.expectedValueAfterUsefulLife,
                    openingAccumulatedDepreciation:
                      card.openingAccumulatedDepreciation,
                    openingNumberOfBookedDepreciations:
                      card.openingNumberOfBookedDepreciations,
                    dailyProrataBased: book.book.dailyProrataBased,
                    shiftBased: book.book.shiftBased,
                    valueAfterDepreciation: book.book.valueAfterDepreciation,
                    netPurchaseAmount: card.netPurchaseAmount,
                    notes: null,
                    rows,
                  },
                  true,
                ),
              );
            } catch (error) {
              // A card that cannot be scheduled yet (a missing date, a start before the available date): the form shows its own errors.
              if (!(error instanceof AccountingError)) throw error;
            }
          }
        }
        return context.json({ data: { schedules: views } });
      },
    );

    router.put(
      '/accounting/assetSchedule/:id/rows',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Type the rows of a Manual depreciation schedule',
        description:
          "Replaces the rows of a `draft` schedule whose book uses the Manual method (`validate_manual_schedule`): each amount above zero, no date before the card's available-for-use date, the rows that are not booked add up to the depreciable value. Answers the schedule with the running totals. 400 `ACCOUNTING_ASSET_SCHEDULE_NOT_DRAFT` for an active schedule, `ACCOUNTING_ASSET_SCHEDULE_NOT_MANUAL` for another method, `ACCOUNTING_ASSET_SCHEDULE_MANUAL_*` for the rules above. Needs update of the asset." +
          RECEIPT_NOTE,
        operationId: 'putAssetScheduleRows',
        responses: {
          '200': dataResponse(ScheduleView),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      apiValidator('param', Id),
      apiValidator('json', RowsBody),
      async (context) => {
        const { id: scheduleId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        await need(context, 'update');
        const db = connection();
        const found = await readSchedule(db, scheduleId);
        if (!found)
          throw new ApiError({
            status: 'NOT_FOUND',
            reason: 'NOT_FOUND',
            domain: 'accounting',
            message: 'The schedule does not exist.',
          });
        await readable(context, found.asset);
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const call = receiptCall(receipt, {
          operation: 'accounting.assetScheduleRows',
          input: { id: scheduleId, ...body },
          authorize: () => need(context, 'update'),
        })!;
        const claim = await claimReceipt<z.infer<typeof ScheduleView>>(db, call);
        if (!claim.owned) {
          markReplayed(context, receipt);
          return context.json({ data: claim.value });
        }
        try {
          const done = await translate(() =>
            db.transaction(async (tx) => {
              const schedule = await readSchedule(tx, scheduleId);
              if (!schedule || schedule.status !== 'draft')
                throw new AccountingError(
                  'ACCOUNTING_ASSET_SCHEDULE_NOT_DRAFT',
                  'Only the schedule of a draft asset can be typed.',
                  'id',
                );
              if (schedule.depreciationMethod !== 'manual')
                throw new AccountingError(
                  'ACCOUNTING_ASSET_SCHEDULE_NOT_MANUAL',
                  'Only a schedule of the Manual method takes typed rows.',
                  'id',
                );
              const card = await readAsset(tx, schedule.asset);
              if (!card || card.status !== 'draft' || !card.availableForUseDate)
                throw new AccountingError(
                  'ACCOUNTING_ASSET_SCHEDULE_NOT_DRAFT',
                  'Only the schedule of a draft asset can be typed.',
                  'id',
                );
              const company = await readCompany(tx);
              const rows = validateManualRows(
                [...body.rows]
                  .sort((a, b) => a.scheduleDate.localeCompare(b.scheduleDate))
                  .map((row) => ({
                    scheduleDate: row.scheduleDate,
                    depreciationAmount: row.depreciationAmount,
                    accumulatedDepreciationAmount: 0,
                    journalEntry: null,
                    shift: null,
                  })),
                {
                  availableForUseDate: card.availableForUseDate,
                  valueAfterDepreciation: schedule.valueAfterDepreciation,
                  expectedValueAfterUsefulLife:
                    schedule.expectedValueAfterUsefulLife,
                  openingAccumulatedDepreciation:
                    schedule.openingAccumulatedDepreciation,
                  precision: precisionOf(company.defaultCurrency),
                },
              );
              await writeRows(tx, scheduleId, rows);
              await app.container.resolve(auditServiceToken).record(tx, {
                category: 'data',
                action: 'asset.scheduleRows',
                objectType: ASSET,
                objectId: schedule.asset,
                objectLabel: card.number ?? undefined,
                changes: { details: { schedule: scheduleId, rows: rows.length } },
              });
              const after = await readSchedule(tx, scheduleId);
              return scheduleView(after!);
            }),
          );
          await finishReceipt(db, call, done);
          return context.json({ data: done });
        } catch (error) {
          await releaseReceipt(db, call).catch(() => undefined);
          throw error;
        }
      },
    );

    router.post(
      '/accounting/assets/:id/bookDepreciation',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Book the depreciation of an asset now',
        description:
          'The "Ghi khấu hao" button of the card (`make_depreciation_entry`): a journal entry of the type Depreciation Entry, approved at once, in the name of the caller, for each row of the live schedules that is due on `date` (today by default) and has no entry, or for the one `rowId` (and `financeBook`). Debit the depreciation expense account, credit the accumulated depreciation account, on the cost center of the card, carrying its dimensions. The frozen date and the closed periods stop it as they stop any entry of the caller (an error, nothing booked). Booking a row that already has an entry books nothing (the row is counted in `skipped` when another process holds it). 400 `ACCOUNTING_ASSET_SCHEDULE_*` for a card that does not calculate depreciation or is not approved. Needs update of the asset and what the journal entry itself needs (create and submit).' +
          RECEIPT_NOTE,
        operationId: 'bookAssetDepreciation',
        responses: {
          '200': dataResponse(Booked),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      apiValidator('param', Id),
      apiValidator('json', BookBody),
      async (context) => {
        const { id: assetId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        await need(context, 'update');
        await readable(context, assetId);
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const call = receiptCall(receipt, {
          operation: 'accounting.assetBookDepreciation',
          input: { id: assetId, ...body },
          authorize: () => need(context, 'update'),
        })!;
        const db = connection();
        const claim = await claimReceipt<z.infer<typeof Booked>>(db, call);
        if (!claim.owned) {
          markReplayed(context, receipt);
          return context.json({ data: claim.value });
        }
        try {
          const done = await translate(() =>
            bookByHand(deps(context), { asset: assetId, ...body }),
          );
          await finishReceipt(db, call, done);
          return context.json({ data: done });
        } catch (error) {
          await releaseReceipt(db, call).catch(() => undefined);
          throw error;
        }
      },
    );

    return router;
  });
