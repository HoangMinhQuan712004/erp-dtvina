import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { AccountingError } from '../../../accounting/errors.js';
import { text } from '../../../accounting/records.js';
import type {
  DocumentCaller,
  DocumentService,
} from '../../../documents/service.js';
import { assertOrderOpen } from '../../../manufacturing/work-order-sales.js';
import { MATERIAL_REQUEST } from '../../../purchasing/request-types.js';
import {
  balanceOf,
  ORDER_NOTE,
  orderTag,
  WORK_NOTE,
  workTag,
  type Balance,
} from './balance.js';
import { materialsOf, type MaterialNeed } from './next.js';

const today = (): string =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });

export interface OrderMaterials {
  /** The lines no work order makes in full yet, with what is left to make. */
  readonly lines: readonly {
    readonly lineId: string;
    readonly itemName: string;
    readonly qty: number;
    readonly uom: string;
  }[];
  readonly materials: readonly MaterialNeed[];
  /** The requests this order already has for any of these materials. */
  readonly requests: readonly {
    readonly type: typeof MATERIAL_REQUEST;
    readonly id: string | null;
    readonly number: string | null;
    readonly status: string;
  }[];
}

const requestsOf = (
  balance: Balance,
  tag: string,
  items: ReadonlySet<string>,
): OrderMaterials['requests'] =>
  balance.requests
    .filter(
      (one) =>
        one.tags.has(tag) && [...one.items].some((item) => items.has(item)),
    )
    .map(({ id, number, status }) => ({
      type: MATERIAL_REQUEST,
      id,
      number,
      status,
    }));

/** The whole sum behind "Đề xuất mua nguyên liệu", for the lines named or for all of them. */
export async function orderMaterials(
  tx: DatabaseConnection,
  orderId: string,
  lineIds: readonly string[] | null,
): Promise<OrderMaterials> {
  await assertOrderOpen(tx, orderId);
  const balance = await balanceOf(
    tx,
    lineIds ? { orderId, lineIds } : undefined,
  );
  const materials = materialsOf(balance, orderTag(orderId));
  return {
    lines: balance.lines.flatMap((line) => {
      const qty = balance.toMake.get(line.id);
      return line.orderId === orderId && qty
        ? [
            {
              lineId: line.id,
              itemName: line.itemName,
              qty,
              uom: balance.items.get(line.itemId)?.uom ?? '',
            },
          ]
        : [];
    }),
    materials,
    requests: requestsOf(
      balance,
      orderTag(orderId),
      new Set(materials.map(({ itemId }) => itemId)),
    ),
  };
}

export interface MadeRequest {
  /** Null when nothing is missing and nothing was asked for before. */
  readonly id: string | null;
  readonly number: string | null;
  /** False: the draft already there, not a new one. */
  readonly made: boolean;
}

export type Asked =
  | { readonly kind: 'goods'; readonly orderId: string }
  | {
      readonly kind: 'materials';
      readonly orderId: string;
      readonly lines: readonly string[];
    }
  | { readonly kind: 'work'; readonly workOrderIds: readonly string[] };

interface Wanted {
  readonly itemId: string;
  readonly qty: number;
  readonly warehouse: string | null;
  readonly due: string | null;
  readonly workOrderId: string | null;
}

/** Where a material is kept: on its card, else where most of it lies. */
const homeOf = (balance: Balance, itemId: string): string | null =>
  balance.items.get(itemId)?.home ??
  [...(balance.supplies.get(itemId) ?? [])]
    .filter(({ kind }) => kind === 'stock')
    .sort((a, b) => b.qty - a.qty)[0]?.warehouse ??
  null;

/**
 * A draft request to buy what is missing, to the figure the screens say: the goods an order sells as they are bought, the
 * materials of what it still needs made, or those of one work order or of several planned together. One lock for all of them, on
 * the row of the settings, because they share one stock: two people pressing at once, on one order or on two, do not ask for the
 * same thing twice.
 */
export async function requestFor(
  tx: DatabaseConnection,
  documents: () => DocumentService,
  caller: DocumentCaller,
  asked: Asked,
): Promise<MadeRequest> {
  const knex = await tx.client<Knex>();
  await knex('manufacturing_settings')
    .where({ id: 'main' })
    .forUpdate()
    .first('id');
  if (asked.kind !== 'work') await assertOrderOpen(tx, asked.orderId);
  const balance = await balanceOf(
    tx,
    asked.kind === 'materials'
      ? { orderId: asked.orderId, lineIds: asked.lines }
      : undefined,
  );
  const works =
    asked.kind === 'work'
      ? asked.workOrderIds.flatMap((id) => balance.work.get(id) ?? [])
      : [];
  if (asked.kind === 'work' && works.length !== asked.workOrderIds.length)
    throw new AccountingError(
      'ACCOUNTING_MFG_WO_PICK_NOTHING',
      'This work order is over: nothing is bought for it.',
    );
  const tags = new Set(
    asked.kind === 'work'
      ? works.map(({ id }) => workTag(id))
      : [orderTag(asked.orderId)],
  );
  const number =
    asked.kind === 'work'
      ? works.map((one) => one.number ?? one.id).join(', ')
      : (balance.lines.find((line) => line.orderId === asked.orderId)
          ?.orderNumber ?? asked.orderId);
  const lineIds = new Set(
    balance.lines
      .filter(
        (line) =>
          asked.kind === 'goods' &&
          line.orderId === asked.orderId &&
          !line.hasBom,
      )
      .map((line) => line.id),
  );
  const wanted = [...balance.shares].flatMap(([itemId, shares]) =>
    shares
      .filter(({ demand }) =>
        asked.kind === 'goods'
          ? demand.lineId && lineIds.has(demand.lineId)
          : tags.has(demand.key),
      )
      .map(({ demand, missing }): Wanted => ({
        itemId,
        qty: balance.items.get(itemId)?.whole
          ? Math.ceil(Math.round(missing * 1000) / 1000)
          : missing,
        warehouse: demand.warehouse ?? homeOf(balance, itemId),
        due: demand.due,
        workOrderId: demand.type === 'workOrder' ? demand.id : null,
      })),
  );
  const rows = wanted.filter(({ qty }) => qty > 0);
  if (!rows.length) {
    const about = new Set(wanted.map(({ itemId }) => itemId));
    const had = [...tags]
      .flatMap((tag) => requestsOf(balance, tag, about))
      .find(({ status }) => ['draft', 'returned'].includes(status));
    return { id: had?.id ?? null, number: had?.number ?? null, made: false };
  }
  const now = today();
  const dayOf = ({ due }: Wanted): string => (due && due > now ? due : now);
  const created = await documents().join(tx, () =>
    documents().create(caller, MATERIAL_REQUEST, {
      values: {
        purpose: 'purchase',
        scheduleDate: rows.map(dayOf).sort()[0],
        remarks: `${asked.kind === 'work' ? WORK_NOTE : ORDER_NOTE}${number}`,
      },
      lines: {
        items: rows.map((row) => {
          const item = balance.items.get(row.itemId);
          return {
            values: {
              itemCode: row.itemId,
              itemName: item?.name ?? '',
              qty: row.qty,
              uom: item?.uomId ?? '',
              conversionFactor: 1,
              stockUom: item?.uomId ?? '',
              stockQty: row.qty,
              scheduleDate: dayOf(row),
              ...(row.workOrderId ? { workOrder: row.workOrderId } : {}),
              ...(row.warehouse ? { warehouse: row.warehouse } : {}),
            },
          };
        }),
      },
    }),
  );
  return { id: String(created.id), number: text(created.number), made: true };
}
