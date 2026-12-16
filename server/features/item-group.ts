/** The group an item goes to while Nhóm hàng is off. */
import type { DatabaseConnection } from '@nocobase/db';

/**
 * The oldest group whose items keep their stock in the company's ordinary stock account (goods, 156), or has no account
 * of its own; else the oldest group. A chart's groups name accounts of their own (materials 152, finished goods 155), and
 * an item nobody grouped is neither.
 */
async function ordinaryGroup(
  connection: DatabaseConnection,
): Promise<{ id: string } | undefined> {
  const groups = await connection.query
    .selectFrom('itemGroups')
    .select(['id'])
    .where('isGroup', '=', false)
    .where('active', '=', true)
    .orderBy('createdAt')
    .orderBy('name')
    .limit(200)
    .execute<{ id: string }>();
  if (!groups.length) return undefined;
  const company = await connection.query
    .selectFrom('companies')
    .select(['defaultInventoryAccount'])
    .where('id', '=', 'main')
    .executeTakeFirst<{ defaultInventoryAccount: string | null }>();
  const named = await connection.query
    .selectFrom('itemGroupDefaultRows')
    .select(['documentId', 'defaultInventoryAccount'])
    .where(
      'documentId',
      'in',
      groups.map((group) => group.id),
    )
    .execute<{
      documentId: string;
      defaultInventoryAccount: string | null;
    }>();
  const other = new Set(
    named
      .filter(
        (row) =>
          row.defaultInventoryAccount &&
          row.defaultInventoryAccount !== company?.defaultInventoryAccount,
      )
      .map((row) => row.documentId),
  );
  return groups.find((group) => !other.has(group.id)) ?? groups[0];
}

/**
 * The default group of Stock Settings. Unset (the project switched Nhóm hàng off, so nobody was asked), an ordinary group
 * is taken and written there, so later items go to the same one and its accounts stay theirs.
 */
export async function defaultItemGroup(
  connection: DatabaseConnection,
): Promise<string | undefined> {
  const settings = await connection.query
    .selectFrom('stockSettings')
    .select(['itemGroup'])
    .where('id', '=', 'main')
    .executeTakeFirst<{ itemGroup: string | null }>();
  if (settings?.itemGroup) return settings.itemGroup;
  const group = await ordinaryGroup(connection);
  if (!group) return undefined;
  await connection.query
    .updateTable('stockSettings')
    .set({ itemGroup: group.id })
    .where('id', '=', 'main')
    .where('itemGroup', 'is', null)
    .execute();
  return group.id;
}
