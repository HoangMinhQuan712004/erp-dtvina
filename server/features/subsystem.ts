import type { Closed } from './closed.js';
import type { FeatureKey } from './manifest.js';

/** The modules a document that belongs to none of the books' own is shown under, in the order they are tried (as the home page does). */
const SHARED_HOMES: readonly FeatureKey[] = ['purchasing', 'stock', 'sales'];

/** Where a type of the books that stays open is shown when Kế toán is off: with the module that uses it. */
const OWN_MODULE: Readonly<Record<string, FeatureKey>> = {
  salesInvoice: 'sales',
  paymentRequest: 'sales',
  purchaseInvoice: 'purchasing',
  location: 'fixedAssets',
};

/**
 * The group a type is listed under on the settings pages that group by subsystem (Đánh số chứng từ, Quy trình duyệt). With Kế toán off
 * nobody may open it, so a type that stays open for the others (a sales invoice, a payment, an asset card) is listed under the
 * module that uses it, never under a group named after a part the person cannot see (docs/design/tat-phan-he.md).
 */
export function shownSubsystem(
  type: string,
  subsystem: string,
  closed: Pick<Closed, 'has'>,
): string {
  if (subsystem !== 'accounting' || !closed.has('accounting')) return subsystem;
  const own = type.startsWith('asset') ? 'fixedAssets' : OWN_MODULE[type];
  if (own && !closed.has(own)) return own;
  return SHARED_HOMES.find((key) => !closed.has(key)) ?? subsystem;
}

/**
 * Objects of the books' own that stay registered with Kế toán off (a payment still names a bank account for the money it takes) but
 * have no page anyone may open: the role table does not list them, so a role is not offered a right that opens nothing. The currency
 * list is the same while foreign currency is off (every amount asks for the company's own, nobody edits the list).
 */
const BOOKS_OBJECTS = [
  'bank',
  'bankAccount',
  'bankAccountType',
  'bankAccountSubtype',
] as const;

export function hiddenFromRoleTable(
  type: string,
  closed: Pick<Closed, 'has'>,
): boolean {
  if (type === 'currency') return closed.has('foreignCurrency');
  return (
    closed.has('accounting') && (BOOKS_OBJECTS as readonly string[]).includes(type)
  );
}
