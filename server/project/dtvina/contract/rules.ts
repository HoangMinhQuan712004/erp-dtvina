import type { DatabaseConnection } from '@nocobase/db';

import { AccountingError } from '../../../accounting/errors.js';
import { numberOf } from '../../../accounting/posting-math.js';
import { dateText, flag, text } from '../../../accounting/records.js';
import type { DocumentRules } from '../../../documents/rules.js';
import { DocumentError } from '../../../documents/values.js';
import { amountOf, figuresOf, isReady, termsOfQuotation } from './quotation.js';
import { CONTRACTS, FIGURES } from './types.js';

type Row = Record<string, unknown>;

/** The last day is not before the first. */
function checkDays(record: Row): void {
  const start = dateText(record.startDate) ?? dateText(record.signDate);
  const end = dateText(record.endDate);
  if (start && end && end < start)
    throw new DocumentError(
      'INVALID_VALUE',
      'The contract ends before it starts.',
      'endDate',
    );
}

/** A line that names no unit takes the stock unit of its item. */
async function fillUnits(
  tx: DatabaseConnection,
  rows: readonly Row[],
): Promise<void> {
  const bare = rows.filter((row) => !text(row.uom) && text(row.itemId));
  if (!bare.length) return;
  const items = await tx.query
    .selectFrom('items')
    .select(['id', 'uom'])
    .where('id', 'in', [...new Set(bare.map((row) => String(row.itemId)))])
    .execute<Row>();
  const units = new Map(items.map((item) => [String(item.id), item.uom]));
  for (const row of bare) row.uom = units.get(String(row.itemId)) ?? null;
}

/** Before a contract is signed: its quotation may have been lost or replaced since the draft was made. */
export async function checkQuotation(
  tx: DatabaseConnection,
  id: string,
): Promise<void> {
  const contract = await tx.query
    .selectFrom(CONTRACTS)
    .select(['quotation'])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  const quotation = text(contract?.quotation);
  if (!quotation) return;
  const head = await tx.query
    .selectFrom('quotations')
    .select(['number', 'status', 'isLost', 'isSuperseded'])
    .where('id', '=', quotation)
    .executeTakeFirst<Row>();
  if (head && isReady(head) && !flag(head.isSuperseded)) return;
  const number = text(head?.number) ?? '';
  throw new AccountingError(
    'ACCOUNTING_DTV_CONTRACT_QUOTATION',
    `The quotation ${number} is lost, replaced or no longer in force.`,
    'quotation',
    { number },
  );
}

/** What a save fills in: the lines and the figures of the quotation, or the figures of the lines written by hand. */
export const contractRules = (): DocumentRules => ({
  async beforeUpdate(_context, { before, values }) {
    if (
      'quotation' in values &&
      text(values.quotation) !== text(before.quotation)
    )
      throw new DocumentError(
        'LINE_NOT_ALLOWED',
        'A contract keeps the quotation it was made from.',
        'quotation',
      );
    // The customer is the quotation's.
    if (text(before.quotation)) delete values.customerId;
    for (const name of FIGURES) delete values[name];
  },
  async lines({ tx }, { before, values, lines, replaceLines }) {
    checkDays({ ...before, ...values });
    // An edit of the head alone changes no line and no figure.
    if (before && !lines?.items) return;
    const quotation = text(values.quotation) ?? text(before?.quotation);
    if (quotation) {
      const made = await termsOfQuotation(tx, quotation);
      if (!before) values.customerId = made.customerId;
      Object.assign(values, made.figures);
      replaceLines('items', made.lines);
      return;
    }
    const rows = lines?.items ?? [];
    for (const [index, row] of rows.entries()) {
      if (!(numberOf(row.qty) > 0))
        throw new DocumentError(
          'INVALID_VALUE',
          'The quantity must be above 0.',
          `lines.items.${index}.qty`,
        );
      row.amount = amountOf(row.qty, row.rate);
    }
    await fillUnits(tx, rows);
    Object.assign(values, figuresOf(rows));
  },
});
