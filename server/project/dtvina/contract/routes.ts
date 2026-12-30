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
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import { Hono } from 'hono';
import { z } from 'zod';

import { numberOf } from '../../../accounting/posting-math.js';
import { dateText, readCompanyRow, text } from '../../../accounting/records.js';
import {
  documentServiceToken,
  type DocumentCaller,
  type DocumentService,
} from '../../../documents/service.js';
import { callerOf, translate } from '../../../routes/documents.js';
import { QUOTATION } from '../../../sales/documents.js';
import { amountOf, termsOfQuotation } from './quotation.js';
import { CONTRACTS, DTV_CONTRACT, FIGURES } from './types.js';
import { amountInWords } from './words.js';

type Row = Record<string, unknown>;

const Nullable = z.string().nullable();
const FiguresSchema = z.object({
  goodsAmount: z.number(),
  discountAmount: z.number(),
  chargesAmount: z.number(),
  vatAmount: z.number(),
  totalAmount: z.number(),
});

const StartSchema = z.object({
  sellerRep: Nullable,
  quotation: z
    .object({
      number: z.string(),
      date: Nullable,
      customerId: Nullable,
      customerName: z.string(),
      buyerRep: Nullable,
      deliveryAddress: Nullable,
      terms: Nullable,
      lines: z.array(z.record(z.string(), z.unknown())),
      figures: FiguresSchema.nullable(),
    })
    .nullable(),
});

const PartySchema = z.object({
  name: z.string(),
  address: Nullable,
  taxId: Nullable,
  phone: Nullable,
  rep: Nullable,
});
const PrintSchema = z.object({
  number: z.string(),
  title: z.string(),
  signDate: Nullable,
  startDate: Nullable,
  endDate: Nullable,
  deliveryAddress: Nullable,
  terms: Nullable,
  depositPercent: z.number(),
  quotation: z.object({ number: z.string(), date: Nullable }).nullable(),
  seller: PartySchema,
  buyer: PartySchema,
  lines: z.array(
    z.object({
      name: z.string(),
      uom: z.string(),
      qty: z.number(),
      rate: z.number().nullable(),
      amount: z.number().nullable(),
    }),
  ),
  /** Null for who may not see the price. */
  money: FiguresSchema.extend({
    deposit: z.number(),
    rest: z.number(),
    words: z.object({ vi: z.string(), en: z.string() }),
  }).nullable(),
});
export type ContractPrint = z.infer<typeof PrintSchema>;

async function namesOf(
  connection: DatabaseConnection,
  table: string,
  ids: readonly unknown[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.map(text).filter((id) => id !== null))];
  if (!wanted.length) return new Map();
  const rows = await connection.query
    .selectFrom(table)
    .select(['id', 'name'])
    .where('id', 'in', wanted)
    .execute<Row>();
  return new Map(rows.map((row) => [String(row.id), text(row.name) ?? '']));
}

const seesPrice = async (
  documents: DocumentService,
  caller: DocumentCaller,
  type: string,
): Promise<boolean> =>
  (await documents.groupLevels(caller, documents.type(type))).get('price') !==
  'hidden';

/**
 * What the paper says. The contract is read as the person, so who may not see the price gets none; the address and the tax number
 * of the customer are words of the contract, for whoever may open it.
 */
async function printOf(
  connection: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  id: string,
): Promise<ContractPrint> {
  const record: Row = await documents.get(caller, DTV_CONTRACT, id);
  const lines = (record.lines as { items?: readonly Row[] } | undefined)?.items;
  const rows = lines ?? [];
  const company = await readCompanyRow(connection);
  const customer = await connection.query
    .selectFrom('customers')
    .selectAll()
    .where('id', '=', String(record.customerId))
    .executeTakeFirst<Row>();
  const quotationId = text(record.quotation);
  const quoted =
    quotationId &&
    (await documents.viewable(caller, QUOTATION, [quotationId])).has(
      quotationId,
    )
      ? await connection.query
          .selectFrom('quotations')
          .select(['number', 'transactionDate'])
          .where('id', '=', quotationId)
          .executeTakeFirst<Row>()
      : undefined;
  const items = await namesOf(
    connection,
    'items',
    rows.map((row) => row.itemId),
  );
  const uoms = await namesOf(
    connection,
    'uoms',
    rows.map((row) => row.uom),
  );
  const priced = record.totalAmount !== undefined;
  const depositPercent = numberOf(record.depositPercent);
  const figure = (name: (typeof FIGURES)[number]): number =>
    numberOf(record[name]);
  const total = figure('totalAmount');
  const deposit = amountOf(total, depositPercent / 100);
  return {
    number: text(record.number) ?? '',
    title: text(record.title) ?? '',
    signDate: dateText(record.signDate),
    startDate: dateText(record.startDate),
    endDate: dateText(record.endDate),
    deliveryAddress: text(record.deliveryAddress) ?? text(customer?.address),
    terms: text(record.terms),
    depositPercent,
    quotation: quoted
      ? {
          number: text(quoted.number) ?? '',
          date: dateText(quoted.transactionDate),
        }
      : null,
    seller: {
      name: text(company.companyName) ?? '',
      address: text(company.address),
      taxId: text(company.taxId),
      phone: text(company.phoneNo),
      rep: text(record.sellerRep),
    },
    buyer: {
      name: text(customer?.name) ?? '',
      address: text(customer?.address),
      taxId: text(customer?.taxId),
      phone: text(customer?.phone),
      rep: text(record.buyerRep),
    },
    lines: rows.map((row) => ({
      name: items.get(String(row.itemId)) ?? '',
      uom: uoms.get(String(row.uom)) ?? '',
      qty: numberOf(row.qty),
      rate: priced ? numberOf(row.rate) : null,
      amount: priced ? numberOf(row.amount) : null,
    })),
    money: priced
      ? {
          goodsAmount: figure('goodsAmount'),
          discountAmount: figure('discountAmount'),
          chargesAmount: figure('chargesAmount'),
          vatAmount: figure('vatAmount'),
          totalAmount: total,
          deposit,
          rest: total - deposit,
          words: amountInWords(total),
        }
      : null,
  };
}

export const contractRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const documents = () => app.container.resolve(documentServiceToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    const START = '/dtv/contracts/start';
    const PRINT = '/dtv/contracts/:id/print';
    for (const path of [START, PRINT])
      router.use(path, auth.required(), authz.middleware());
    const errors = {
      '400': apiErrorResponse(400),
      '401': apiErrorResponse(401),
      '403': apiErrorResponse(403),
      '404': apiErrorResponse(404),
    };

    router.get(
      START,
      describeRoute({
        tags: ['Sales'],
        summary: 'What a new contract starts with',
        description:
          'Who signed for the company last time and, with `quotation`, what the contract takes from it: the customer, the terms, the lines and the figures. Nothing is saved. Needs create on the contract and view on the quotation; no money is answered to who may not see the price of either.',
        operationId: 'startDtvContract',
        responses: { '200': dataResponse(StartSchema), ...errors },
      }),
      apiValidator(
        'query',
        z.object({ quotation: z.string().min(1).max(64).optional() }).strict(),
      ),
      async (context) => {
        const { quotation } = context.req.valid('query');
        const caller = callerOf(context);
        const service = documents();
        const type = service.type(DTV_CONTRACT);
        if ((await service.roleScope(caller, type, 'create')) === false)
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: 'documents',
            message: `You may not create ${DTV_CONTRACT}.`,
          });
        const last = await connection()
          .query.selectFrom(CONTRACTS)
          .select(['sellerRep'])
          .where('sellerRep', 'is not', null)
          .orderBy('createdAt', 'desc')
          .limit(1)
          .executeTakeFirst<Row>();
        const made = quotation
          ? await translate(async () => {
              // Refuses who may not open it.
              await service.get(caller, QUOTATION, quotation);
              return termsOfQuotation(connection(), quotation);
            })
          : null;
        const priced =
          (await seesPrice(service, caller, DTV_CONTRACT)) &&
          (await seesPrice(service, caller, QUOTATION));
        return context.json({
          data: {
            sellerRep: text(last?.sellerRep),
            quotation: made && {
              ...made,
              lines: made.lines.map(({ itemId, uom, qty, ...money }) => ({
                itemId,
                uom,
                qty,
                ...(priced ? money : {}),
              })),
              figures: priced ? made.figures : null,
            },
          },
        });
      },
    );

    router.get(
      PRINT,
      describeRoute({
        tags: ['Sales'],
        summary: 'What the printed contract says',
        description:
          'The two sides, the goods, the figures and the amount in Vietnamese and in English words. Needs view on the contract; `money`, and the price of each line, are null for who may not see the price.',
        operationId: 'printDtvContract',
        responses: { '200': dataResponse(PrintSchema), ...errors },
      }),
      apiValidator('param', z.object({ id: z.string().min(1).max(64) })),
      async (context) => {
        const { id } = context.req.valid('param');
        return context.json({
          data: await translate(() =>
            printOf(connection(), documents(), callerOf(context), id),
          ),
        });
      },
    );
    return router;
  });
