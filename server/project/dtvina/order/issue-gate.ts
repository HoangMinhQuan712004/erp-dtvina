import type { DatabaseConnection } from '@nocobase/db';

import { AccountingError } from '../../../accounting/errors.js';
import { flag, text } from '../../../accounting/records.js';
import type {
  DocumentCaller,
  DocumentService,
} from '../../../documents/service.js';
import {
  roundTo,
  stockQtyOf,
  type Row,
} from '../../../manufacturing/material-common.js';
import { balanceOf } from './balance.js';
import { daysPast } from './next.js';

const EPSILON = 1e-6;
const figure = (value: number): string =>
  roundTo(value, 6).toLocaleString('vi-VN', { maximumFractionDigits: 6 });
const dayOf = (date: string): string => date.split('-').reverse().join('/');

/**
 * An issue of material that asks for more than the warehouse holds, while a purchase order is bringing the rest: the core only
 * says "128 / 134", when the order had just said that nothing has to be bought. This names the purchase and its day, and that
 * what is there can go ahead. With nothing on its way, or nothing the person may see, the core's own refusal stands.
 */
export async function checkIssue(
  tx: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  transferId: string,
): Promise<void> {
  const head = await tx.query
    .selectFrom('manufactureTransfers')
    .select(['isReturn'])
    .where('id', '=', transferId)
    .executeTakeFirst<Row>();
  if (!head || flag(head.isReturn)) return;
  const rows = await tx.query
    .selectFrom('manufactureTransferItems')
    .select([
      'itemId',
      'qty',
      'stockQty',
      'conversionFactor',
      'sourceWarehouseId',
    ])
    .where('documentId', '=', transferId)
    .execute<Row>();
  const wanted = new Map<
    string,
    { itemId: string; warehouse: string; qty: number }
  >();
  for (const row of rows) {
    const itemId = text(row.itemId);
    const warehouse = text(row.sourceWarehouseId);
    if (!itemId || !warehouse) continue;
    const key = `${itemId}|${warehouse}`;
    wanted.set(key, {
      itemId,
      warehouse,
      qty: (wanted.get(key)?.qty ?? 0) + stockQtyOf(row),
    });
  }
  if (!wanted.size) return;
  const settings = await tx.query
    .selectFrom('stockSettings')
    .select(['allowNegativeStock'])
    .executeTakeFirst<Row>();
  if (flag(settings?.allowNegativeStock)) return;
  const items = new Map(
    (
      await tx.query
        .selectFrom('items')
        .select(['id', 'name', 'allowNegativeStock'])
        .where('id', 'in', [
          ...new Set([...wanted.values()].map(({ itemId }) => itemId)),
        ])
        .execute<Row>()
    ).map((row) => [String(row.id), row]),
  );
  const { supplies } = await balanceOf(tx);
  const short = [...wanted.values()].flatMap(({ itemId, warehouse, qty }) => {
    const all = supplies.get(itemId) ?? [];
    const have = all.reduce(
      (sum, one) =>
        one.kind === 'stock' && one.warehouse === warehouse
          ? sum + one.qty
          : sum,
      0,
    );
    return qty > have + EPSILON && !flag(items.get(itemId)?.allowNegativeStock)
      ? [
          {
            name: text(items.get(itemId)?.name) ?? '',
            have,
            qty,
            coming: all.flatMap(({ paper, date }) =>
              paper?.type === 'purchaseOrder' ? [{ ...paper, date }] : [],
            ),
          },
        ]
      : [];
  });
  const papers = new Map(
    short.flatMap(({ coming }) => coming.map((paper) => [paper.id, paper])),
  );
  if (!papers.size) return;
  const seen = await documents.viewable(caller, 'purchaseOrder', [
    ...papers.keys(),
  ]);
  const named = [...papers.values()].filter(({ id }) => seen.has(id));
  if (!named.length) return;
  const late = Math.max(
    ...named.map(({ date }) => (date ? daysPast(date) : 0)),
  );
  throw new AccountingError(
    late > 0 ? 'ACCOUNTING_DTV_ISSUE_LATE' : 'ACCOUNTING_DTV_ISSUE_WAITS',
    'The warehouse does not hold all of this yet: the rest is on its way.',
    undefined,
    {
      items: short
        .map(
          ({ name, have, qty }) => `${name} ${figure(have)} / ${figure(qty)}`,
        )
        .join('; '),
      papers: named
        .map(({ number, date }) =>
          [number ?? '', date ? `(${dayOf(date)})` : ''].join(' ').trim(),
        )
        .join(', '),
      days: late,
    },
  );
}
