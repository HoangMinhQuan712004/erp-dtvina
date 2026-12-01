import type { DatabaseConnection } from '@nocobase/db';

import { companyToday } from './company-today.js';

/**
 * What the card asks of its maintenance logs (asset.py `has_due_maintenance`, :1225): a draft log, planned or overdue, whose due date is
 * today or earlier. Kept apart from the maintenance rules so the card's status (`asset-schedule.ts`) needs nothing of them.
 */
export async function hasDueMaintenance(
  tx: DatabaseConnection,
  assetId: string,
  today: string = companyToday(),
): Promise<boolean> {
  const found = await tx.query
    .selectFrom('assetMaintenanceLogs')
    .select(['id'])
    .where('asset', '=', assetId)
    .where('status', '=', 'draft')
    .where('maintenanceStatus', 'in', ['planned', 'overdue'])
    .where('dueDate', '<=', today)
    .executeTakeFirst<{ id: string }>();
  return Boolean(found);
}
