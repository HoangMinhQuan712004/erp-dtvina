import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';

/**
 * "Có mua bán bằng ngoại tệ" starts off (docs/design/loai-cong-ty-plan.md, đợt 1). A test of foreign money switches it on the way
 * an administrator does: the key goes into `featureToggles.enabled`. A new installation had it on before, so this restores
 * what such a test always assumed.
 */
export async function foreignCurrencyOn(
  app: Application,
  also: readonly string[] = [],
): Promise<void> {
  const query = app.container.resolve(databaseManagerToken).connection().query;
  const values = {
    disabled: '[]',
    enabled: JSON.stringify(['foreignCurrency', ...also]),
    version: 1,
    updatedAt: new Date(),
  };
  const row = await query
    .selectFrom('featureToggles')
    .select(['id'])
    .where('id', '=', 'main')
    .execute();
  if (row.length)
    await query
      .updateTable('featureToggles')
      .set(values)
      .where('id', '=', 'main')
      .execute();
  else
    await query
      .insertInto('featureToggles')
      .values({ id: 'main', ...values })
      .execute();
}
