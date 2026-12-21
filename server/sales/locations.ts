import type { DatabaseConnection } from '@nocobase/db';

import { flag } from '../accounting/records.js';
import type { DocumentRules } from '../documents/rules.js';
import { DocumentError } from '../documents/values.js';

/**
 * The rules of `businessLocation` (docs/design/ban-hang-fields/dot-6-nganh-thue-dia-diem.md, 1.3 and 2): exactly one location is the
 * head office. Marking another place moves the mark (the old one loses it in the same transaction); taking the head away (delete, turn
 * off, clear the box on the only one) is refused with 409 `SALES_LOCATION_ONE_HEAD`. The partial unique
 * index of the migration (`uq_business_locations_head`) is the same rule for a write that skips the service.
 */

/** Marking a place as the head office moves the mark: it is taken off the old one in the same transaction, before the new row is written. */
const moveHead = async (
  tx: DatabaseConnection,
  except: string | null,
): Promise<void> => {
  const rows = await tx.query
    .selectFrom('businessLocations')
    .select(['id'])
    .where('isHead', '=', true)
    .execute<{ id: string }>();
  for (const row of rows.filter((item) => item.id !== except))
    await tx.query
      .updateTable('businessLocations')
      .set({ isHead: false })
      .where('id', '=', row.id)
      .execute();
};

const oneHead = (message: string, field?: string): DocumentError =>
  new DocumentError('SALES_LOCATION_ONE_HEAD', message, field);

const checkDays = (openedOn: unknown, closedOn: unknown): void => {
  const opened = typeof openedOn === 'string' ? openedOn.slice(0, 10) : '';
  const closed = typeof closedOn === 'string' ? closedOn.slice(0, 10) : '';
  if (opened && closed && closed < opened)
    throw new DocumentError(
      'INVALID_VALUE',
      'closedOn: the closing day is before the opening day.',
      'closedOn',
    );
};

export function businessLocationRules(): DocumentRules {
  return {
    beforeCreate: async ({ tx }, values) => {
      if (flag(values.isHead)) await moveHead(tx, null);
      checkDays(values.openedOn, values.closedOn);
    },
    beforeUpdate: async ({ tx }, { id, before, values }) => {
      const merged = { ...before, ...values };
      if ('isHead' in values) {
        if (flag(before.isHead) && !flag(values.isHead))
          throw oneHead('The only head office cannot stop being one.', 'isHead');
        if (flag(values.isHead)) await moveHead(tx, id);
      }
      checkDays(merged.openedOn, merged.closedOn);
    },
    beforeRemove: async (_context, { before }) => {
      if (flag(before.isHead)) throw oneHead('The head office cannot be deleted.');
    },
    beforeActive: async (_context, { before, active }) => {
      if (!active && flag(before.isHead))
        throw oneHead('The head office cannot be turned off.');
    },
  };
}

/** The head office: the default of a new invoice's location. Null when no location is made yet. */
export async function headLocation(
  connection: DatabaseConnection,
): Promise<string | null> {
  const row = await connection.query
    .selectFrom('businessLocations')
    .select(['id'])
    .where('isHead', '=', true)
    .where('active', '=', true)
    .limit(1)
    .executeTakeFirst<{ id: string }>();
  return row?.id ?? null;
}
