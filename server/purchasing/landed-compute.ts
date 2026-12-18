import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { readCompany } from '../accounting/company.js';
import { importCostOfRow } from '../accounting/import-purchase.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { CASH_LIMIT, cashWeightOf, sellerDays } from './cash-rule.js';
import type { PurchasingErrorReason } from './errors.js';
import {
  goodsOf,
  readHead,
  type GoodsLine,
  type Source,
} from './landed-goods.js';
import { splitByBasis, chargeMatrix } from './landed-split.js';
import { inOneUnit } from './same-unit.js';
import { PAID_CASH, type DistributeBy } from './landed-types.js';
import { payableAccount } from './receipt.js';
import {
  APPROVED_STATUSES,
  lostVatOfRow,
  parseList,
  returnRowsOf,
} from './returns.js';
import { readItems, type Row } from './shared.js';

/**
 * Works out a buying cost voucher (dot-4 mục 2 and 8) from the database as it is now: the goods, what each charge is paid
 * from, and each line's share. Writes nothing; the save, the preview and the confirmation all read this.
 */

export interface Problem {
  readonly code: PurchasingErrorReason;
  readonly message: string;
  readonly field?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

const problem = (
  code: PurchasingErrorReason,
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): Problem => ({ code, message, field, metadata });

export interface Charge {
  readonly row: Row;
  readonly amount: number;
  /** The account credited: the one the invoice line debited, the payable of who is owed, or the cash or bank paid from. */
  readonly creditAccount: string | null;
  readonly costCenter: string | null;
  readonly supplier: string | null;
  readonly payeeName: string | null;
  /** Empty: still owed, or taken from an invoice. */
  readonly paymentSource: string | null;
  readonly invoiceId: string | null;
  readonly invoiceNumber: string | null;
}

export interface LandedLine extends GoodsLine {
  readonly basis: number;
  readonly manual: number;
  readonly total: number;
  /** By charge, in the order of the charges. */
  readonly shares: readonly number[];
  readonly rateBefore: number;
  readonly rateAfter: number;
}

export interface Computed {
  readonly heads: readonly GoodsLine['head'][];
  readonly charges: readonly Charge[];
  readonly lines: readonly LandedLine[];
  readonly totalCharges: number;
  readonly places: number;
  /** What keeps the voucher from being confirmed, the first first. */
  readonly problems: readonly Problem[];
  /** The units that cannot be added (the "Số lượng" split is refused), whatever way the voucher splits now; null when they can. */
  readonly qtyBlocked: string | null;
}

// ---- charges from invoices ---------------------------------------------------------------------------------------------

export interface Claimable {
  readonly invoiceItemId: string;
  readonly invoiceId: string;
  readonly number: string;
  readonly date: string;
  readonly supplier: string | null;
  readonly supplierName: string;
  readonly itemName: string;
  readonly account: string | null;
  readonly costCenter: string | null;
  /** The cost of the line, company currency, after its returns. */
  readonly cost: number;
  /** What approved vouchers have not taken of it yet. */
  readonly available: number;
}

/** What approved vouchers, other than `except`, have taken from these invoice lines. */
export async function claimedOfLines(
  tx: DatabaseConnection,
  itemIds: readonly string[],
  except: string | null,
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!itemIds.length) return out;
  const knex = await tx.client<Knex>();
  const query = knex('landed_cost_charges as c')
    .join('landed_cost_vouchers as v', 'v.id', 'c.document_id')
    .whereIn('c.purchase_invoice_item', [...itemIds])
    .where('v.status', 'approved')
    .select('c.purchase_invoice_item as line', 'c.amount as amount');
  if (except) void query.whereNot('v.id', except);
  for (const row of (await query) as Row[]) {
    const key = String(row.line);
    out.set(key, (out.get(key) ?? 0) + numberOf(row.amount));
  }
  return out;
}

/**
 * The lines of approved invoices that are a cost and no goods (dot-4 mục 2.4): what each is still worth to a voucher.
 * Rows that are stock, an asset or spread over months are left out.
 */
export async function claimableLines(
  tx: DatabaseConnection,
  where: {
    readonly itemIds?: readonly string[];
    readonly invoiceIds?: readonly string[];
  },
  except: string | null,
): Promise<Claimable[]> {
  const ids = [...new Set(where.itemIds ?? where.invoiceIds ?? [])].filter(
    Boolean,
  );
  if (!ids.length) return [];
  const rows = await tx.query
    .selectFrom('purchaseInvoiceItems')
    .selectAll()
    .where(where.itemIds ? 'id' : 'documentId', 'in', ids)
    .orderBy('documentId')
    .orderBy('sort')
    .execute<Row>();
  if (!rows.length) return [];
  const invoices = new Map(
    (
      await tx.query
        .selectFrom('purchaseInvoices')
        .selectAll()
        .where('id', 'in', [
          ...new Set(rows.map((row) => String(row.documentId))),
        ])
        .execute<Row>()
    ).map((row) => [String(row.id), row]),
  );
  const items = await readItems(
    tx,
    rows.flatMap((row) => text(row.itemCode) ?? []),
  );
  const company = await readCompany(tx);
  const places = precisionOf(company.defaultCurrency);
  const itemIds = rows.map((row) => String(row.id));
  const claimed = await claimedOfLines(tx, itemIds, except);
  const returns = await returnRowsOf(tx, 'purchaseInvoice', itemIds, null);
  const out: Claimable[] = [];
  for (const row of rows) {
    const invoice = invoices.get(String(row.documentId));
    if (
      !invoice ||
      !APPROVED_STATUSES.includes(String(invoice.status)) ||
      flag(invoice.isReturn) ||
      items.get(String(row.itemCode))?.isStockItem ||
      flag(row.isFixedAsset) ||
      flag(row.enableDeferredExpense)
    )
      continue;
    const vatDirect = flag(invoice.vatDirect);
    const vatOf = (one: Row): number =>
      vatDirect
        ? parseList<{ amount: number; vat: boolean }>(one.taxShares)
            .filter((share) => share.vat)
            .reduce((sum, share) => sum + numberOf(share.amount), 0)
        : 0;
    const returned = returns
      .filter((one) => String(one.returnAgainstItem) === String(row.id))
      .reduce((sum, one) => sum - numberOf(one.baseNetAmount) - vatOf(one), 0);
    const cost = roundTo(
      numberOf(row.baseNetAmount) +
        vatOf(row) +
        (flag(invoice.isImport) ? importCostOfRow(row) : 0) +
        (await lostVatOfRow(tx, row)) -
        returned,
      places,
    );
    out.push({
      invoiceItemId: String(row.id),
      invoiceId: String(row.documentId),
      number: text(invoice.number) ?? '',
      date: dateText(invoice.postingDate) ?? '',
      supplier: text(invoice.supplier),
      supplierName: text(invoice.supplierName) ?? '',
      itemName: text(row.itemName) ?? '',
      account: text(row.expenseAccount),
      costCenter: text(row.costCenter),
      cost,
      available: Math.max(
        roundTo(cost - (claimed.get(String(row.id)) ?? 0), places),
        0,
      ),
    });
  }
  return out;
}

// ---- money paid at once ------------------------------------------------------------------------------------------------

/** The cash or bank ledger account a source of payment is kept on. */
export async function paidFrom(
  tx: DatabaseConnection,
  source: string,
): Promise<string | null> {
  const company = await readCompany(tx);
  if (source === PAID_CASH) return company.defaultCashAccount;
  const bank = await tx.query
    .selectFrom('bankAccounts')
    .select(['companyAccount', 'currency', 'isCompanyAccount'])
    .where('id', '=', source)
    .executeTakeFirst<Row>();
  if (!bank || !flag(bank.isCompanyAccount)) return null;
  // The charge is in the company's money; an account kept in another currency needs a payment entry.
  const currency = text(bank.currency);
  if (currency && currency !== company.defaultCurrency) return null;
  return text(bank.companyAccount) ?? company.defaultBankAccount;
}

/**
 * The sellers this document would pay cash to up to the limit or beyond, with what was already paid that day, and how much
 * of this document's money that concerns.
 */
export async function cashOverLimit(
  tx: DatabaseConnection,
  charges: readonly {
    readonly supplier: string | null;
    readonly payeeName: string | null;
    readonly paymentSource: string | null;
    readonly amount: number;
  }[],
  date: string,
  except: string | null,
): Promise<number> {
  const mine = new Map<
    string,
    { supplier: string | null; payeeName: string | null; amount: number }
  >();
  for (const charge of charges) {
    if (charge.paymentSource !== PAID_CASH) continue;
    const key = charge.supplier ?? `name:${charge.payeeName ?? ''}`;
    const at = mine.get(key) ?? {
      supplier: charge.supplier,
      payeeName: charge.payeeName,
      amount: 0,
    };
    at.amount += charge.amount;
    mine.set(key, at);
  }
  let over = 0;
  for (const one of mine.values()) {
    const day = (await sellerDays(tx, one, { date, except })).get(date);
    if (one.amount + (day ? cashWeightOf(day) : 0) >= CASH_LIMIT)
      over += one.amount;
  }
  return over;
}

// ---- the whole voucher -------------------------------------------------------------------------------------------------

export interface LandedInput {
  /** Left out of what others have taken. */
  readonly id: string | null;
  readonly postingDate: string;
  readonly distributeBy: DistributeBy;
  readonly sources: readonly Source[];
  readonly charges: readonly Row[];
  /** Typed shares by receiving line, when the voucher is shared by hand. */
  readonly manual: ReadonlyMap<string, number>;
}

async function resolveCharges(
  tx: DatabaseConnection,
  input: LandedInput,
  places: number,
  problems: Problem[],
): Promise<Charge[]> {
  const claim = new Map(
    (
      await claimableLines(
        tx,
        {
          itemIds: input.charges.flatMap((row) =>
            row.sourceKind === 'invoice'
              ? (text(row.purchaseInvoiceItem) ?? [])
              : [],
          ),
        },
        input.id,
      )
    ).map((one) => [one.invoiceItemId, one]),
  );
  const taken = new Map<string, number>();
  const out: Charge[] = [];
  for (const [index, row] of input.charges.entries()) {
    const field = (name: string) => `lines.charges.${index}.${name}`;
    const amount = roundTo(numberOf(row.amount), places);
    if (amount < 0 || (row.amount != null && !(amount > 0)))
      problems.push(
        problem(
          'PURCHASING_LC_NO_CHARGE',
          'Every charge is more than 0.',
          field('amount'),
        ),
      );
    if (row.sourceKind === 'invoice') {
      const itemId = text(row.purchaseInvoiceItem);
      const line = itemId ? claim.get(itemId) : undefined;
      if (!line)
        problems.push(
          problem(
            'PURCHASING_LC_CHARGE_SOURCE',
            'Choose a cost line of a confirmed invoice.',
            field('purchaseInvoiceItem'),
          ),
        );
      else {
        const used = (taken.get(line.invoiceItemId) ?? 0) + amount;
        taken.set(line.invoiceItemId, used);
        if (used > line.available + 10 ** -places / 2)
          problems.push(
            problem(
              'PURCHASING_LC_CLAIMED',
              `Invoice ${line.number} has only ${line.available} not yet shared.`,
              field('amount'),
              { number: line.number, amount: line.available },
            ),
          );
      }
      out.push({
        row,
        amount,
        creditAccount: line?.account ?? null,
        costCenter: line?.costCenter ?? null,
        supplier: line?.supplier ?? null,
        payeeName: null,
        paymentSource: null,
        invoiceId: line?.invoiceId ?? null,
        invoiceNumber: line?.number ?? null,
      });
      continue;
    }
    const supplier = text(row.supplier);
    const paymentSource = text(row.paymentSource);
    let creditAccount: string | null = null;
    if (paymentSource) {
      creditAccount = await paidFrom(tx, paymentSource);
      if (!creditAccount)
        problems.push(
          problem(
            'PURCHASING_PAY_SOURCE',
            'Choose a cash or bank account in the company currency.',
            field('paymentSource'),
          ),
        );
    } else if (supplier) creditAccount = await payableAccount(tx, supplier);
    else
      problems.push(
        problem(
          'PURCHASING_LC_PAYEE',
          'Choose the supplier to be paid when the money is still owed.',
          field('supplier'),
        ),
      );
    out.push({
      row,
      amount,
      creditAccount,
      costCenter: null,
      supplier,
      payeeName: text(row.payeeName),
      paymentSource,
      invoiceId: null,
      invoiceNumber: null,
    });
  }
  return out;
}

/** The weight of each line in the split; `null` when the units cannot be added. */
async function basisOf(
  tx: DatabaseConnection,
  by: DistributeBy,
  lines: readonly GoodsLine[],
  problems: Problem[],
): Promise<{ basis: number[]; odd: string | null }> {
  const { quantities, odd } = await inOneUnit(
    tx,
    lines.map((line) => ({
      item: line.itemCode,
      unit: line.stockUom,
      qty: line.received,
    })),
  );
  if (by !== 'qty')
    return { basis: lines.map((line) => Math.max(line.goods, 0)), odd };
  if (odd)
    problems.push(
      problem(
        'PURCHASING_LC_UNITS',
        `${odd} cannot be added together: choose another way to split.`,
        'distributeBy',
        { units: odd },
      ),
    );
  return { basis: quantities, odd };
}

export async function computeLanded(
  tx: DatabaseConnection,
  input: LandedInput,
): Promise<Computed> {
  const company = await readCompany(tx);
  const places = precisionOf(company.defaultCurrency);
  const problems: Problem[] = [];
  if (!input.sources.length)
    problems.push(
      problem('PURCHASING_LC_NO_RECEIPT', 'Choose a receipt.', 'lines'),
    );

  const heads: GoodsLine['head'][] = [];
  const goods: GoodsLine[] = [];
  for (const source of input.sources) {
    const head = await readHead(tx, source);
    if (!head?.usable) {
      problems.push(
        problem(
          'PURCHASING_LC_RECEIPT_STATE',
          `${head?.number ?? ''} is not confirmed, was cancelled, or brought nothing into stock.`,
          'lines',
          { number: head?.number ?? '' },
        ),
      );
      continue;
    }
    heads.push(head);
    goods.push(...(await goodsOf(tx, head, input.id)));
  }
  if (heads.some((head) => head.date > input.postingDate))
    problems.push(
      problem(
        'PURCHASING_LC_DATE',
        'The date is before the goods were received.',
        'postingDate',
      ),
    );
  for (const line of goods)
    if (!(line.received > 0))
      problems.push(
        problem(
          'PURCHASING_LC_ALL_RETURNED',
          `${line.itemName} was all returned: nothing to share.`,
          'lines',
          { item: line.itemName },
        ),
      );
  const held = goods.filter((line) => line.received > 0);

  const charges = await resolveCharges(tx, input, places, problems);
  const totalCharges = roundTo(
    charges.reduce((sum, one) => sum + one.amount, 0),
    places,
  );
  if (!(totalCharges > 0))
    problems.push(
      problem(
        'PURCHASING_LC_NO_CHARGE',
        'Add a charge of more than 0.',
        'lines',
      ),
    );

  const { basis, odd: qtyBlocked } = await basisOf(
    tx,
    input.distributeBy,
    held,
    problems,
  );
  let parts: number[];
  if (input.distributeBy === 'manual') {
    parts = held.map((line) =>
      roundTo(input.manual.get(line.itemId) ?? 0, places),
    );
    const off = roundTo(
      parts.reduce((sum, one) => sum + one, 0) - totalCharges,
      places,
    );
    if (off || parts.some((one) => one < 0))
      problems.push(
        problem(
          'PURCHASING_LC_MANUAL_TOTAL',
          `The typed shares differ from the charges by ${off}.`,
          'lines',
          { amount: off },
        ),
      );
  } else {
    if (held.length && !(basis.reduce((sum, one) => sum + one, 0) > 0))
      problems.push(
        problem(
          'PURCHASING_LC_BASIS_ZERO',
          'The value (quantity) of the goods is 0: choose another way to split.',
          'distributeBy',
        ),
      );
    parts = splitByBasis(totalCharges, basis, places);
  }
  const matrix = chargeMatrix(
    parts.map((part) => Math.max(part, 0)),
    charges.map((one) => Math.max(one.amount, 0)),
    places,
  );
  const lines = held.map((line, index): LandedLine => {
    const before = line.lineQty
      ? (line.goods + line.priorCharges) / line.lineQty
      : 0;
    return {
      ...line,
      basis: basis[index],
      manual: input.manual.get(line.itemId) ?? 0,
      total: parts[index],
      shares: matrix[index],
      rateBefore: roundTo(before, 9),
      rateAfter: roundTo(
        before + (line.lineQty ? parts[index] / line.lineQty : 0),
        9,
      ),
    };
  });
  return { heads, charges, lines, totalCharges, places, problems, qtyBlocked };
}
