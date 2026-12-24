import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * "Số công đoạn" of a routing was never written, so every routing said 0. From now on a save counts its rows
 * (server/manufacturing/routing.ts); this counts the rows of the routings that are already there.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612301400_routing_operation_count',
  async up({ query }) {
    const rows = await query
      .selectFrom('routingOperations')
      .select(['documentId'])
      .execute<{ documentId: string }>();
    const counts = new Map<string, number>();
    for (const row of rows)
      counts.set(row.documentId, (counts.get(row.documentId) ?? 0) + 1);
    for (const [id, operationCount] of counts)
      await query
        .updateTable('routings')
        .set({ operationCount })
        .where('id', '=', id)
        .execute();
  },
  async down({ query }) {
    await query
      .updateTable('routings')
      .set({ operationCount: 0 })
      .allowAllRows()
      .execute();
  },
});

export default migration;
