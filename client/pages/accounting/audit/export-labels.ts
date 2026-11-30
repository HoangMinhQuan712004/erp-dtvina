import { VOUCHER_TYPE_NAMES } from './audit-model.js';

/**
 * The screen's words for the voucher types, sent with an export (`labels` of the request) so a file names a voucher type as the
 * screen does, in the person's language, never by its key.
 */
export function voucherTypeLabels(
  typeName: (type: string) => string,
): Record<string, string> {
  return Object.fromEntries(
    VOUCHER_TYPE_NAMES.map((type) => [`voucherType:${type}`, typeName(type)]),
  );
}
