import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../../../accounting/posting-math.js';
import { asString, text } from '../../../accounting/records.js';
import { docKey, parseDocKey } from '../../../documents/registry.js';
import { SALES_ORDER } from '../../../sales/documents.js';
import type { Money } from '../cash/owed.js';
import { CONTRACTS } from './types.js';

type Row = Record<string, unknown>;

export const CONTRACT_ORDERS = 'dtvContractOrders';
/** The state of a contract both sides signed. */
const SIGNED = 'approved';
/** As many values as one statement takes on either database without a thought. */
const MOST = 500;

const chunks = (ids: readonly string[]): string[][] =>
  Array.from({ length: Math.ceil(ids.length / MOST) }, (_, at) =>
    ids.slice(at * MOST, (at + 1) * MOST),
  );

/** `rows` of `table` whose `column` is one of `ids`. */
async function rowsIn(
  tx: DatabaseConnection,
  table: string,
  columns: readonly string[],
  column: string,
  ids: readonly string[],
): Promise<Row[]> {
  const found: Row[] = [];
  for (const part of chunks(ids))
    found.push(
      ...(await tx.query
        .selectFrom(table)
        .select([...columns])
        .where(column, 'in', part)
        .execute<Row>()),
    );
  return found;
}

/** Which order each of these amends ("Sửa đổi"), and the other way round. The core keeps it in its register, not on the order. */
async function amendments(
  tx: DatabaseConnection,
  column: 'key' | 'amendedFrom',
  orderIds: readonly string[],
): Promise<{ readonly id: string; readonly of: string }[]> {
  const rows = await rowsIn(
    tx,
    'docRegistry',
    ['key', 'amendedFrom'],
    column,
    orderIds.map((id) => docKey(SALES_ORDER, id)),
  );
  return rows.flatMap((row) => {
    const of = text(row.amendedFrom);
    return of
      ? [{ id: parseDocKey(asString(row.key)).id, of: parseDocKey(of).id }]
      : [];
  });
}

/** What somebody said of these orders, or of the order each amends: an amended order stays in the contract chosen for it. */
async function saidOf(
  tx: DatabaseConnection,
  orderIds: readonly string[],
): Promise<Map<string, string | null>> {
  const said = new Map<string, string | null>();
  // The order asked about, by the order of its past that is looked up.
  let past = new Map(orderIds.map((id) => [id, id]));
  while (past.size) {
    const ids = [...past.keys()];
    for (const row of await rowsIn(
      tx,
      CONTRACT_ORDERS,
      ['id', 'contractId'],
      'id',
      ids,
    ))
      said.set(past.get(asString(row.id)) ?? '', text(row.contractId));
    const open = ids.filter((id) => !said.has(past.get(id) ?? ''));
    const before = past;
    past = new Map(
      (await amendments(tx, 'key', open)).map(({ id, of }) => [
        of,
        before.get(id) ?? '',
      ]),
    );
  }
  return said;
}

const time = (value: unknown): number =>
  value instanceof Date ? value.getTime() : Date.parse(asString(value));

/**
 * The contract of each of these orders, by order. What somebody said wins (`dtvContractOrders`). Else it is the contract made from
 * the quotation the order takes its lines from: a signed one before a draft; of several, the last one written before the order, for a
 * contract that replaces another is written after it.
 */
export async function contractOfOrders(
  tx: DatabaseConnection,
  orderIds: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const said = await saidOf(tx, orderIds);
  const found = new Map<string, string>();
  for (const [order, contract] of said)
    if (contract) found.set(order, contract);
  const rest = orderIds.filter((id) => !said.has(id));
  if (!rest.length) return found;
  const quotationOf = new Map<string, string>();
  for (const line of await rowsIn(
    tx,
    'salesOrderItems',
    ['documentId', 'quotation'],
    'documentId',
    rest,
  )) {
    const quotation = text(line.quotation);
    const order = asString(line.documentId);
    if (quotation && !quotationOf.has(order)) quotationOf.set(order, quotation);
  }
  const contracts = (
    await rowsIn(
      tx,
      CONTRACTS,
      ['id', 'quotation', 'status', 'createdAt'],
      'quotation',
      [...new Set(quotationOf.values())],
    )
  )
    .filter((row) => row.status !== 'cancelled')
    .sort((a, b) => time(a.createdAt) - time(b.createdAt));
  if (!contracts.length) return found;
  const madeAt = new Map(
    (
      await rowsIn(tx, 'salesOrders', ['id', 'createdAt'], 'id', [
        ...quotationOf.keys(),
      ])
    ).map((row) => [asString(row.id), time(row.createdAt)]),
  );
  for (const [order, quotation] of quotationOf) {
    const all = contracts.filter((row) => row.quotation === quotation);
    const signed = all.filter((row) => row.status === SIGNED);
    const own = signed.length ? signed : all;
    const before = own.filter(
      (row) => time(row.createdAt) <= (madeAt.get(order) ?? 0),
    );
    const contract = before.at(-1) ?? own[0];
    if (contract) found.set(order, asString(contract.id));
  }
  return found;
}

/** The orders of each of these contracts, the cancelled ones left out. */
export async function ordersOfContracts(
  tx: DatabaseConnection,
  contracts: readonly {
    readonly id: string;
    readonly quotation: string | null;
  }[],
): Promise<ReadonlyMap<string, readonly string[]>> {
  const ids = contracts.map(({ id }) => id);
  const quotations = [
    ...new Set(contracts.flatMap(({ quotation }) => quotation ?? [])),
  ];
  const chosen = (
    await rowsIn(tx, CONTRACT_ORDERS, ['id'], 'contractId', ids)
  ).map((row) => asString(row.id));
  // Those that amend a chosen one, and those that amend them.
  for (let last = chosen; last.length;) {
    last = (await amendments(tx, 'amendedFrom', last)).map(({ id }) => id);
    chosen.push(...last);
  }
  const maybe = new Set([
    ...chosen,
    ...(
      await rowsIn(
        tx,
        'salesOrderItems',
        ['documentId'],
        'quotation',
        quotations,
      )
    ).map((row) => asString(row.documentId)),
  ]);
  const live = (
    await rowsIn(tx, 'salesOrders', ['id', 'status'], 'id', [...maybe])
  )
    .filter((row) => row.status !== 'cancelled')
    .map((row) => asString(row.id));
  const contractOf = await contractOfOrders(tx, live);
  const found = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const order of live) found.get(contractOf.get(order) ?? '')?.push(order);
  return found;
}

/** An order counts once it is confirmed; money may stand on it only then. */
export const COUNTED: readonly unknown[] = [
  'approved',
  'active',
  'paused',
  'completed',
  'closed',
];

/**
 * What a contract is worth, what came in on its orders, deposits included, and what is still to come in: null while it is not signed
 * or once it is cancelled, for then nobody owes it. Worked out from the money on the orders each time, never kept.
 */
export function contractMoney(
  contract: { readonly status: unknown; readonly totalAmount?: unknown },
  orders: readonly Money[],
): Omit<Money, 'owed'> & { readonly owed: number | null } {
  const value = numberOf(contract.totalAmount);
  const paid = orders.reduce((sum, order) => sum + order.paid, 0);
  return {
    total: roundTo(value, 2),
    paid: roundTo(paid, 2),
    owed:
      contract.status === SIGNED ? roundTo(Math.max(value - paid, 0), 2) : null,
  };
}
