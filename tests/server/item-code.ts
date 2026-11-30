import { randomUUID } from 'node:crypto';

/**
 * Stock Settings name items by Item Code (the ERPNext default, `item_naming_by`): the code is typed and required. A test that makes
 * an item without caring about its code gets one here; a test that gives its own `code` keeps it.
 */
export const withItemCode = (
  type: string,
  extra: Readonly<Record<string, unknown>> = {},
): Record<string, unknown> => ({
  ...(type === 'item' && !('code' in extra)
    ? { code: `T-${randomUUID().slice(0, 12)}` }
    : {}),
  ...extra,
});
