import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * A purchase order of services only, billed in full before #277, stayed "Đã duyệt / Đang thực hiện": its invoices carry no
 * chain link, so nothing told the order it was done. From #277 the engine completes it as the invoice is confirmed; this
 * finishes the ones left behind. Only orders whose every line is a service are touched, and running it again changes
 * nothing. Self-contained: table names and statuses are written out.
 */
const OPEN_ORDER = ['approved', 'active'];

const migration: MigrationDefinition = defineMigration({
  name: '202612302310_service_purchase_orders_completed',

  async up({ query }) {
    const orders = await query
      .selectFrom('purchaseOrders')
      .select(['id'])
      .where('status', 'in', OPEN_ORDER)
      .where('progressReceived', '>=', 100)
      .where('progressInvoiced', '>=', 100)
      .execute<{ id: string }>();
    for (const { id } of orders) {
      const lines = await query
        .selectFrom('purchaseOrderItems')
        .select(['itemCode'])
        .where('documentId', '=', id)
        .execute<{ itemCode: string | null }>();
      if (!lines.length || lines.some((line) => !line.itemCode)) continue;
      const items = await query
        .selectFrom('items')
        .select(['id', 'isStockItem'])
        .where('id', 'in', [...new Set(lines.map((line) => line.itemCode!))])
        .execute<{ id: string; isStockItem: unknown }>();
      const services = new Set(
        items.filter((item) => !Number(item.isStockItem)).map((item) => item.id),
      );
      if (!lines.every((line) => services.has(line.itemCode!))) continue;

      await query
        .updateTable('purchaseOrders')
        .set({ status: 'completed' })
        .where('id', '=', id)
        .execute();
      await query
        .updateTable('docRegistry')
        .set({ status: 'completed' })
        .where('key', '=', `purchaseOrder:${id}`)
        .execute();
      // A receipt still waiting on somebody for an order with nothing to receive.
      await query
        .updateTable('workItems')
        .set({
          status: 'cancelled',
          queueKind: null,
          dueAt: null,
          escalateAt: null,
          cancelledAt: new Date().toISOString(),
        })
        .where('sourceType', '=', 'purchaseOrder')
        .where('sourceId', '=', id)
        .where('stepId', '=', 'purchaseOrder.receive')
        .where('status', 'in', ['queued', 'assigned'])
        .execute();
    }
  },

  async down() {
    // Nothing to undo: whether each order stood at "approved" or "active" before is not recorded, and both would be
    // wrong for an order billed in full.
  },
});

export default migration;
