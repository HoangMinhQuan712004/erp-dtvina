import type { DatabaseConnection } from '@nocobase/db';

/** A job card being worked: a run is open or some were written, and it is not confirmed. */
const UNDER_WAY = ['inProgress', 'onHold'];

/** The work orders with a job card under way: an approved one of them reads as "Đang làm". */
export async function runningOrders(
  connection: DatabaseConnection,
): Promise<string[]> {
  const rows = await connection.query
    .selectFrom('jobCards')
    .select(['workOrderId'])
    .where('workStatus', 'in', UNDER_WAY)
    .execute<{ workOrderId: string | null }>();
  return [...new Set(rows.map((row) => String(row.workOrderId ?? '')))].filter(
    Boolean,
  );
}

/** A page of work orders with the state the list shows and the first run of each (the column "Bắt đầu"). */
export async function workOrderRows(
  connection: DatabaseConnection,
  orders: readonly Readonly<Record<string, unknown>>[],
): Promise<Record<string, unknown>[]> {
  const ids = orders.map((order) => String(order.id));
  if (!ids.length) return [];
  const cards = await connection.query
    .selectFrom('jobCards')
    .select(['workOrderId', 'workStatus', 'actualStartDate'])
    .where('workOrderId', 'in', ids)
    .execute<{
      workOrderId: string;
      workStatus: string | null;
      actualStartDate: unknown;
    }>();
  const running = new Set<string>();
  const started = new Map<string, number>();
  for (const card of cards) {
    const id = String(card.workOrderId);
    if (UNDER_WAY.includes(String(card.workStatus))) running.add(id);
    if (card.workStatus === 'cancelled' || !card.actualStartDate) continue;
    const at = new Date(card.actualStartDate as string).getTime();
    if (Number.isFinite(at) && at < (started.get(id) ?? Infinity))
      started.set(id, at);
  }
  return orders.map((order) => {
    const id = String(order.id);
    const first = started.get(id);
    return {
      ...order,
      shownStatus:
        order.status === 'approved' && running.has(id)
          ? 'active'
          : order.status,
      ...(first === undefined
        ? {}
        : { startedAt: new Date(first).toISOString() }),
    };
  });
}
