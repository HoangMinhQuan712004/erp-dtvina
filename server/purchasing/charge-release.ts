import type { DatabaseConnection } from '@nocobase/db';

import { debtKey } from '../accounting/charge-debts.js';
import { readCompany } from '../accounting/company.js';
import {
  PAYMENT_LINE_TABLES,
  PAYMENT_COLLECTION,
  type ChargeDebtType,
} from '../accounting/payment-types.js';
import { releaseReference } from '../accounting/payments.js';
import { precisionOf } from '../accounting/posting-math.js';
import type { PostingService } from '../accounting/posting.js';
import { text } from '../accounting/records.js';
import { readSettings } from '../accounting/settings.js';
import { lockEntries } from '../process/progress.js';
import { refuse, type Row } from './shared.js';

/**
 * The voucher that owes charges is cancelled: the payments of that debt let go, or the cancel is refused while one names
 * it. The same setting as a paid invoice (`unlinkPaymentOnCancellationOfInvoice`).
 */
export async function releaseChargePayments(
  tx: DatabaseConnection,
  posting: PostingService,
  type: ChargeDebtType,
  id: string,
): Promise<void> {
  // A payment being approved against this debt waits on the same key.
  await lockEntries(tx, [debtKey(type, id)]);
  const named = await tx.query
    .selectFrom(PAYMENT_LINE_TABLES.references)
    .select(['documentId'])
    .where('referenceDoctype', '=', type)
    .where('referenceName', '=', id)
    .execute<Row>();
  if (!named.length) return;
  if (!(await readSettings(tx)).unlinkPaymentOnCancellationOfInvoice) {
    const owners = await tx.query
      .selectFrom(PAYMENT_COLLECTION)
      .select(['number'])
      .where(
        'id',
        'in',
        named.map((row) => String(row.documentId)),
      )
      .where('status', '=', 'approved')
      .execute<Row>();
    const list = owners
      .flatMap((row) => text(row.number) ?? [])
      .sort()
      .join(', ');
    if (owners.length)
      refuse(
        'PURCHASING_LC_PAID',
        `The charge is paid by ${list}: cancel the payment first.`,
        undefined,
        { list },
      );
    return;
  }
  await releaseReference(tx, posting, {
    referenceType: type,
    referenceName: id,
    precision: precisionOf((await readCompany(tx)).defaultCurrency),
  });
}
