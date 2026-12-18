import type { DatabaseConnection } from '@nocobase/db';

import { readCompany } from '../accounting/company.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import type { PostingLine } from '../accounting/posting-types.js';
import type { NumberingService } from '../numbering/service.js';
import { CASH_LIMIT } from './cash-rule.js';
import { cashOverLimit, paidFrom } from './landed-compute.js';
import { chargeMatrix, splitByBasis } from './landed-split.js';
import { assignChargeDueDates } from './charge-due.js';
import { assignSlipNumbers } from './payment-slips.js';
import { parseList } from './returns.js';
import { inOneUnit } from './same-unit.js';
import { refuse, today, type Row } from './shared.js';

/**
 * Chi phí gõ thẳng trên phiếu nhận (dot-4 mục 2.5): charges paid at once or still owed, shared into the accepted goods of
 * the receipt before they enter the stock. No new document. The person who types them needs no price right; what the goods
 * then cost is in the price group.
 */

/** Against what the debt of a charge still owed stands in the payment ledger: not the goods' provisional payable. */
export const RECEIPT_CHARGE_DEBT = 'buyingCharge';

interface Share {
  /** The charge line. */
  readonly charge: string;
  readonly account: string;
  readonly amount: number;
}

export async function storedReceiptCharges(
  tx: DatabaseConnection,
  id: string,
): Promise<Row[]> {
  return tx.query
    .selectFrom('purchaseReceiptCharges')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
}

/** Stock units a line puts in the warehouse. */
const stockQtyOf = (row: Row): number =>
  (numberOf(row.qty) -
    (row.surplusHandling === 'hold' ? numberOf(row.surplusQty) : 0)) *
  (numberOf(row.conversionFactor) || 1);

/** The weight of each line: its value, or its quantity in one unit; `units` names those that cannot be added. */
async function basisOf(
  tx: DatabaseConnection,
  by: string,
  rows: readonly Row[],
): Promise<{ readonly basis: number[]; readonly units: string | null }> {
  if (by !== 'qty')
    return {
      basis: rows.map((row) =>
        Math.max(
          (numberOf(row.netRate) * stockQtyOf(row)) /
            (numberOf(row.conversionFactor) || 1),
          0,
        ),
      ),
      units: null,
    };
  const { quantities, odd } = await inOneUnit(
    tx,
    rows.map((row) => ({
      item: String(row.itemCode),
      unit: text(row.stockUom),
      qty: Math.max(stockQtyOf(row), 0),
    })),
  );
  return { basis: quantities, units: odd };
}

async function split(
  tx: DatabaseConnection,
  by: string,
  rows: readonly Row[],
  charges: readonly Row[],
): Promise<{
  readonly parts: number[];
  readonly matrix: number[][];
  readonly total: number;
  readonly units: string | null;
  readonly basisZero: boolean;
  readonly places: number;
}> {
  const places = precisionOf((await readCompany(tx)).defaultCurrency);
  const amounts = charges.map((row) =>
    Math.max(roundTo(numberOf(row.amount), places), 0),
  );
  const total = roundTo(
    amounts.reduce((sum, one) => sum + one, 0),
    places,
  );
  const { basis, units } = await basisOf(tx, by, rows);
  const parts = splitByBasis(total, basis, places);
  return {
    parts,
    matrix: chargeMatrix(parts, amounts, places),
    total,
    units,
    basisZero: !(basis.reduce((sum, one) => sum + one, 0) > 0),
    places,
  };
}

/**
 * At a save: the charge lines cleaned, and each goods line's estimated share. Changes `rows` in place and returns the
 * charge rows to store.
 */
export async function buildReceiptCharges(
  tx: DatabaseConnection,
  header: Row,
  rows: Row[],
  charges: readonly Row[],
): Promise<Row[]> {
  const kept: Row[] = [];
  if (!flag(header.isReturn))
    charges.forEach((row, index) => {
      const supplier = text(row.supplier);
      const paymentSource = text(row.paymentSource);
      const amount = numberOf(row.amount);
      if (amount < 0)
        refuse(
          'PURCHASING_LC_NO_CHARGE',
          'Every charge is more than 0.',
          `lines.charges.${index}.amount`,
        );
      if (!paymentSource && !supplier && amount > 0)
        refuse(
          'PURCHASING_LC_PAYEE',
          'Choose the supplier to be paid when the money is still owed.',
          `lines.charges.${index}.supplier`,
        );
      kept.push({
        chargeType: text(row.chargeType),
        description: text(row.description),
        supplier,
        payeeName: text(row.payeeName),
        paymentSource,
        amount: row.amount ?? null,
        creditAccount: null,
        paymentNumber: null,
      });
    });
  const { parts } = await split(
    tx,
    text(header.chargeDistributeBy) ?? 'amount',
    rows,
    kept,
  );
  rows.forEach((row, index) => {
    row.landedCharge = parts[index] ?? 0;
    row.chargeShares = null;
  });
  return kept;
}

/**
 * At the confirmation: fixes what each line carries and which account pays it, asks about cash, and numbers the payment
 * slips. Returns the share of each line, in the order of `rows`.
 */
export async function settleReceiptCharges(
  tx: DatabaseConnection,
  record: Row,
  rows: readonly Row[],
  numbering: () => NumberingService,
  payable: (supplier: string) => Promise<string>,
): Promise<number[]> {
  const id = String(record.id);
  const charges = await storedReceiptCharges(tx, id);
  const none = rows.map(() => 0);
  if (!charges.length) return none;
  const date = dateText(record.postingDate) ?? today();
  const accounts: string[] = [];
  for (const [index, row] of charges.entries()) {
    if (!(numberOf(row.amount) > 0))
      refuse(
        'PURCHASING_LC_NO_CHARGE',
        'Every charge is more than 0.',
        `lines.charges.${index}.amount`,
      );
    const source = text(row.paymentSource);
    const account = source
      ? await paidFrom(tx, source)
      : await payable(String(row.supplier));
    if (!account)
      refuse(
        'PURCHASING_PAY_SOURCE',
        'Choose a cash or bank account in the company currency.',
        `lines.charges.${index}.paymentSource`,
      );
    accounts.push(account);
    await tx.query
      .updateTable('purchaseReceiptCharges')
      .set({ creditAccount: account })
      .where('id', '=', String(row.id))
      .execute();
  }
  const over = await cashOverLimit(
    tx,
    charges.map((row) => ({
      supplier: text(row.supplier),
      payeeName: text(row.payeeName),
      paymentSource: text(row.paymentSource),
      amount: numberOf(row.amount),
    })),
    date,
    id,
  );
  if (over > 0 && !flag(record.cashConfirmed))
    refuse(
      'PURCHASING_PAY_CASH_CONFIRM',
      `Cash of ${CASH_LIMIT} or more in one day to one seller.`,
      'cashConfirmed',
      { lostVat: 0, disallowed: over },
    );
  const shared = await split(
    tx,
    text(record.chargeDistributeBy) ?? 'amount',
    rows,
    charges,
  );
  if (shared.units)
    refuse(
      'PURCHASING_LC_UNITS',
      `${shared.units} cannot be added together: choose another way to split.`,
      'chargeDistributeBy',
      { units: shared.units },
    );
  if (shared.basisZero)
    refuse(
      'PURCHASING_LC_BASIS_ZERO',
      'The value (quantity) of the goods is 0: choose another way to split.',
      'chargeDistributeBy',
    );
  for (const [index, row] of rows.entries()) {
    const shares: Share[] = charges.flatMap((charge, at) =>
      shared.matrix[index][at]
        ? [
            {
              charge: String(charge.id),
              account: accounts[at],
              amount: shared.matrix[index][at],
            },
          ]
        : [],
    );
    await tx.query
      .updateTable('purchaseReceiptItems')
      .set({
        landedCharge: shared.parts[index],
        chargeShares: shares.length ? JSON.stringify(shares) : null,
      })
      .where('id', '=', String(row.id))
      .execute();
  }
  await assignChargeDueDates(
    tx,
    'purchaseReceiptCharges',
    await storedReceiptCharges(tx, id),
    date,
  );
  await assignSlipNumbers(
    tx,
    numbering(),
    'purchaseReceiptCharges',
    await storedReceiptCharges(tx, id),
    date,
    text(record.unitId),
  );
  return shared.parts;
}

export const sharesOfRow = (row: Row | undefined): Share[] =>
  parseList<Share>(row?.chargeShares);

/**
 * The stock entries credit each charge's account together with the goods: here the charge's part gets a line of its own,
 * with who is owed or the payment slip. Account, line and amount stay as the stock entries have them.
 */
export async function receiptChargeLines(
  tx: DatabaseConnection,
  id: string,
  rows: readonly Row[],
  lines: PostingLine[],
): Promise<PostingLine[]> {
  if (!rows.some((row) => text(row.chargeShares))) return lines;
  const charges = new Map(
    (await storedReceiptCharges(tx, id)).map((row) => [String(row.id), row]),
  );
  const out = lines.map((line) => ({ ...line }));
  const added: PostingLine[] = [];
  const places = precisionOf((await readCompany(tx)).defaultCurrency);
  for (const row of rows)
    for (const share of sharesOfRow(row)) {
      const charge = charges.get(share.charge);
      if (!charge) continue;
      let left = share.amount;
      let costCenter: string | null = null;
      for (const line of out) {
        if (
          !left ||
          line.account !== share.account ||
          line.voucherDetailNo !== String(row.id) ||
          !line.credit
        )
          continue;
        const take = Math.min(line.credit, left);
        line.credit = roundTo(line.credit - take, places);
        left = roundTo(left - take, places);
        costCenter = line.costCenter ?? null;
      }
      const source = text(charge.paymentSource);
      const supplier = text(charge.supplier);
      added.push({
        account: share.account,
        credit: share.amount,
        voucherDetailNo: String(row.id),
        costCenter,
        remarks: text(charge.description) ?? text(charge.payeeName),
        ...(!source && supplier
          ? {
              partyType: 'supplier' as const,
              party: supplier,
              againstVoucherType: RECEIPT_CHARGE_DEBT,
              againstVoucher: id,
              dueDate: dateText(charge.dueDate),
            }
          : {}),
        ...(source && source !== 'cash' ? { bankAccount: source } : {}),
        ...(source ? { voucherNumber: text(charge.paymentNumber) } : {}),
      });
    }
  return [...out.filter((line) => line.debit || line.credit), ...added];
}
