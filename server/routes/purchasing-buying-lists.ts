import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono } from 'hono';
import type { Knex } from 'knex';
import { z } from 'zod';

import { numberOf } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import { documentRegistryToken } from '../documents/registry.js';
import {
  documentServiceToken,
  type DocumentCaller,
} from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import {
  BUYING_LIST,
  buyingListWarningDetail,
} from '../purchasing/buying-list.js';
import {
  vouchersClaiming,
  vouchersOfSource,
} from '../purchasing/landed-links.js';
import type { Row } from '../purchasing/shared.js';
import { callerOf, translate } from './documents.js';

const tags = ['Purchasing'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
const anyData = z.record(z.string(), z.unknown());
const id = z.string().min(1).max(64);
const SellerQuery = z
  .object({
    search: z.string().max(140).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();
const ListQuery = z
  .object({
    search: z.string().max(140).optional(),
    place: z.string().max(64).optional(),
    cursor: z.string().max(300).optional(),
    limit: z.coerce.number().int().min(1).max(200).optional(),
  })
  .strict();
const likeOf = (words: string): string =>
  `%${words.toLocaleLowerCase('vi').replace(/[\\%_]/gu, '\\$&')}%`;

/**
 * Bảng kê thu mua: what the screens read (dot-4 3). A sheet is a purchase invoice of kind `buyingList`, so it is created, saved,
 * confirmed and cancelled through the document routes of `purchaseInvoice`; here are the sellers to pick from, the list, and a
 * view with the buttons the person may press and why one cannot be. The identity number is of the information group
 * `identity`: without it the field is absent from every answer.
 */
export const purchasingBuyingListRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);
    const typeOf = (key: string) =>
      app.container.resolve(documentRegistryToken).get(key);

    router.use('/purchasing/buyingLists', auth.required(), authz.middleware());
    router.use(
      '/purchasing/buyingLists/*',
      auth.required(),
      authz.middleware(),
    );

    /** Whether the person reads the identity number, and which sheets they may see. */
    async function access(caller: DocumentCaller) {
      const type = typeOf('purchaseInvoice');
      const supplier = typeOf('supplier');
      if (!type || !supplier)
        throw new DocumentError('ACTION_DENIED', 'Not available.');
      const scope = await documents().roleScope(caller, type, 'view');
      if (scope === false)
        throw new DocumentError('ACTION_DENIED', 'You may not view invoices.');
      const visible: ReadonlySet<string> | true =
        scope === true
          ? true
          : new Set(
              (
                await documents().list(
                  caller,
                  'purchaseInvoice',
                  {},
                  { idsOnly: true },
                )
              ).items.map((item) => String(item.id)),
            );
      const levels = await documents().groupLevels(caller, type);
      const supplierLevels = await documents().groupLevels(caller, supplier);
      return {
        visible,
        prices: (levels.get('price') ?? 'edit') !== 'hidden',
        identity:
          (levels.get('identity') ?? 'edit') !== 'hidden' &&
          (supplierLevels.get('identity') ?? 'edit') !== 'hidden',
      };
    }

    /** What opening the form of a new sheet needs: the right to see and type the identity number (Luật mua hàng §7). */
    async function composing(caller: DocumentCaller) {
      const { identity } = await access(caller);
      return identity
        ? { canCreate: true, reason: null, message: null }
        : {
            canCreate: false,
            reason: 'PURCHASING_BL_IDENTITY',
            message:
              'You need the right to see identity numbers to make a buying list.',
          };
    }

    router.get(
      '/purchasing/buyingLists/new',
      describeRoute({
        tags,
        summary: 'Whether the person may make a buying list',
        description:
          'Answers `canCreate`; when it is false `reason` is `PURCHASING_BL_IDENTITY` and `message` says why: a sheet must carry the identity number of the seller, so only a person who holds the `identity` group of purchase invoices and suppliers makes one. Saving a new sheet without it is refused with the same reason (403). Needs view on purchase invoices.',
        operationId: 'getBuyingListComposing',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      async (context) => {
        const data = await translate(() => composing(callerOf(context)));
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/buyingLists/sellers',
      describeRoute({
        tags,
        summary: 'Sellers to pick for a buying list',
        description:
          'Known individual suppliers matching `search` (name, phone, address; the identity number only for people who hold the `identity` group) with how many sheets were made for each and the date of the last one. A name not in the list creates an individual supplier when the sheet is saved. Needs view on purchase invoices.',
        operationId: 'listBuyingListSellers',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', SellerQuery),
      async (context) => {
        const caller = callerOf(context);
        const query = context.req.valid('query');
        const data = await translate(async () => {
          const { identity } = await access(caller);
          const knex = await connection().client<Knex>();
          const found = knex('suppliers as s')
            .where('s.active', true)
            .orderBy('s.name')
            .limit(query.limit ?? 20)
            .select(
              's.id',
              's.name',
              's.address',
              's.phone',
              's.contact_person',
              's.buying_place',
              's.id_number',
            );
          const words = query.search?.trim();
          if (words)
            void found.where((inner) => {
              for (const column of ['s.name', 's.phone', 's.address'])
                void inner.orWhereRaw(`lower(${column}) like ? escape '\\'`, [
                  likeOf(words),
                ]);
              if (identity)
                void inner.orWhereRaw(`lower(s.id_number) like ? escape '\\'`, [
                  likeOf(words),
                ]);
            });
          const sellers = (await found) as Row[];
          const ids = sellers.map((seller) => String(seller.id));
          const history = new Map<
            string,
            { times: number; last: string | null }
          >();
          if (ids.length) {
            const counted: Row[] = await knex('purchase_invoices')
              .whereIn('supplier', ids)
              .where('purchase_kind', BUYING_LIST)
              .where('status', 'approved')
              .groupBy('supplier')
              .select('supplier')
              .count({ times: '*' })
              .max({ last: 'posting_date' });
            for (const row of counted)
              history.set(String(row.supplier), {
                times: numberOf(row.times),
                last: dateText(row.last),
              });
          }
          return {
            items: sellers.map((seller) => ({
              id: String(seller.id),
              name: text(seller.name),
              address: text(seller.address),
              phone: text(seller.phone),
              buyingPlace: text(seller.buying_place),
              ...(identity ? { idNumber: text(seller.id_number) } : {}),
              timesBought: history.get(String(seller.id))?.times ?? 0,
              lastBought: history.get(String(seller.id))?.last ?? null,
            })),
            canSeeIdentity: identity,
            ...(identity
              ? { canCreate: true }
              : {
                  canCreate: false,
                  reason: 'PURCHASING_BL_IDENTITY',
                  message:
                    'You need the right to see identity numbers to make a buying list.',
                }),
          };
        });
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/buyingLists',
      describeRoute({
        tags,
        summary: 'Buying lists, newest first',
        description:
          'Sheets the person may view, by cursor (pass `nextCursor` as `cursor`). The identity number is in a row only for people who hold the `identity` group; the amount only with the price group. Needs view on purchase invoices.',
        operationId: 'listBuyingLists',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', ListQuery),
      async (context) => {
        const caller = callerOf(context);
        const query = context.req.valid('query');
        const data = await translate(async () => {
          const { visible, prices, identity } = await access(caller);
          const knex = await connection().client<Knex>();
          const limit = query.limit ?? 50;
          const found = knex('purchase_invoices')
            .where('purchase_kind', BUYING_LIST)
            .orderBy('posting_date', 'desc')
            .orderBy('id', 'desc')
            .limit(limit + 1);
          if (visible !== true) void found.whereIn('id', [...visible]);
          if (query.place) void found.where('buying_place', query.place);
          const words = query.search?.trim();
          if (words)
            void found.where((inner) => {
              for (const column of ['number', 'seller_name', 'seller_address'])
                void inner.orWhereRaw(`lower(${column}) like ? escape '\\'`, [
                  likeOf(words),
                ]);
              if (identity)
                void inner.orWhereRaw(
                  `lower(seller_id_number) like ? escape '\\'`,
                  [likeOf(words)],
                );
            });
          if (query.cursor) {
            const [day, last] = JSON.parse(
              Buffer.from(query.cursor, 'base64url').toString('utf8'),
            ) as [string, string];
            void found.where((inner) => {
              void inner.where('posting_date', '<', day).orWhere((same) => {
                void same.where('posting_date', day).andWhere('id', '<', last);
              });
            });
          }
          const rows = (await found) as Row[];
          const more = rows.length > limit;
          const page = more ? rows.slice(0, limit) : rows;
          const tail = page[page.length - 1];
          return {
            items: page.map((row) => ({
              id: String(row.id),
              number: text(row.number),
              status: text(row.status),
              date: dateText(row.posting_date),
              sellerName: text(row.seller_name),
              sellerAddress: text(row.seller_address),
              buyingPlace: text(row.buying_place),
              cashWarning: Boolean(row.cash_warning),
              ...(identity
                ? { sellerIdNumber: text(row.seller_id_number) }
                : {}),
              ...(prices ? { amount: numberOf(row.grand_total) } : {}),
            })),
            nextCursor:
              more && tail
                ? Buffer.from(
                    JSON.stringify([
                      dateText(tail.posting_date),
                      String(tail.id),
                    ]),
                  ).toString('base64url')
                : null,
          };
        });
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/buyingLists/:id',
      describeRoute({
        tags,
        summary: 'A buying list with its buttons',
        description:
          'The sheet as the person may read it (no identity number without the `identity` group, no money without the price group) and `buttons` { shown, enabled, reason, list }: `confirm`, `cancel`, `print`, with `reason` a refusal key when a button cannot be pressed (a buying cost shared into the goods, a return made on them). `cashWarning` says the seller was bought from for 5,000,000 or more that day (a reminder about corporate income tax only). Needs view on the invoice.',
        operationId: 'getBuyingList',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', z.object({ id })),
      async (context) => {
        const caller = callerOf(context);
        const { id: recordId } = context.req.valid('param');
        const data = await translate(async () => {
          const record = await documents().get(
            caller,
            'purchaseInvoice',
            recordId,
          );
          if (record.purchaseKind !== BUYING_LIST)
            throw new DocumentError('DOC_NOT_FOUND', 'Not a buying list.');
          const type = typeOf('purchaseInvoice');
          const may = async (action: string) =>
            Boolean(
              type &&
              (await documents().canAct(caller, type, recordId, action)),
            );
          const status = String(record.status);
          const approved = status === 'approved';
          let reason: string | null = null;
          let list: string | null = null;
          if (approved) {
            const knex = await connection().client<Knex>();
            const costs = [
              ...new Set([
                ...(await vouchersOfSource(
                  connection(),
                  'purchaseInvoice',
                  recordId,
                )),
                ...(await vouchersClaiming(connection(), recordId)),
              ]),
            ].sort();
            if (costs.length) {
              reason = 'PURCHASING_PI_COST_ALLOCATED';
              list = costs.join(', ');
            }
            const answered: unknown = await knex('purchase_invoices')
              .where('return_against', recordId)
              .whereNot('status', 'cancelled')
              .limit(1)
              .select('number');
            const returned = Array.isArray(answered)
              ? (answered[0] as Row | undefined)
              : undefined;
            if (returned && !reason) {
              reason = 'PURCHASING_BL_RETURN';
              list = text(returned.number);
            }
          }
          // The names and sums behind the reminder, only to a person who may read money (the price group).
          const priced = record.baseGrandTotal !== undefined;
          const cashDetail =
            record.cashWarning && priced
              ? await buyingListWarningDetail(connection(), {
                  id: recordId,
                  seller:
                    text(record.sellerName) ?? text(record.supplierName) ?? '',
                  supplier: text(record.supplier),
                  idNumber: text(record.sellerIdNumber),
                  date: dateText(record.postingDate) ?? '',
                  amount: numberOf(
                    record.baseRoundedTotal || record.baseGrandTotal,
                  ),
                })
              : null;
          return {
            record,
            cashDetail,
            buttons: {
              confirm: {
                shown: status === 'draft',
                enabled: status === 'draft' && (await may('submit')),
                reason: null,
                list: null,
              },
              cancel: {
                shown: approved,
                enabled: approved && !reason && (await may('cancel')),
                reason,
                list,
              },
              print: { shown: approved },
            },
            cashWarning: Boolean(record.cashWarning),
          };
        });
        return context.json({ data });
      },
    );

    return router;
  });
