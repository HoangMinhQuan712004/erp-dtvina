/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access --
   The stock core reads the ledger with raw knex (FOR UPDATE, ON CONFLICT, keyset paging, which the typed query builder cannot say); knex rows are
   untyped, so each value is narrowed where it is read (`numberOf`, `dateText`, `String`). */
import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { companyToday } from '../accounting/company-today.js';
import { dateText } from '../accounting/records.js';
import { stockError } from './errors.js';

/**
 * The closing voucher of stock (`Stock Closing Entry`, docs/design/kho-fields/k1-loi.md 7). Once one is `Completed`, no stock row is
 * written, or cancelled, on or before its `toDate` (`StockLedgerService.assertOpen` reads the latest completed one). A voucher:
 *
 * - is made `Draft` for a day that is not in the future, after the `toDate` of the one before it that is still in force, and while no
 *   repost order of a date up to then waits or runs (the figures it closes are the settled ones);
 * - `Completed` closes the days; `Cancelled` opens them again (a later completed voucher still closes the days up to its own date);
 * - `Outdated` is a completed voucher that a stock row broke into after all (`markOutdated`): it no longer closes anything.
 *
 * The number is the id's short form until the numbering service takes the type (a decision left to the owner; it is a unique key).
 */

export const CLOSING_STATUSES = [
  'Draft',
  'Queued',
  'In Progress',
  'Completed',
  'Outdated',
  'Failed',
  'Cancelled',
] as const;
export type ClosingStatus = (typeof CLOSING_STATUSES)[number];

const TABLE = 'stock_closing_entries';

export interface ClosingView {
  readonly id: string;
  readonly number: string | null;
  readonly status: ClosingStatus;
  readonly fromDate: string | null;
  readonly toDate: string;
}

const viewOf = (row: Record<string, unknown>): ClosingView => ({
  id: String(row.id),
  number: (row.number as string | null) ?? null,
  status: String(row.status) as ClosingStatus,
  fromDate: dateText(row.from_date),
  toDate: dateText(row.to_date) ?? '',
});

export class StockClosingService {
  constructor(private readonly now: () => Date = () => new Date()) {}

  /** Makes a draft closing the days up to `toDate`. */
  async create(
    tx: DatabaseConnection,
    input: { readonly toDate: string; readonly actorId?: string | null },
  ): Promise<ClosingView> {
    const knex = await tx.client<Knex>();
    if (input.toDate > companyToday(this.now()))
      throw stockError('ACCOUNTING_STOCK_CLOSING_DATE', 'A stock closing date is not in the future.', 'toDate');
    const last = (await knex(TABLE)
      .where('status', 'Completed')
      .orderBy('to_date', 'desc')
      .first('to_date'));
    const lastTo = dateText(last?.to_date);
    if (lastTo && input.toDate <= lastTo)
      throw stockError(
        'ACCOUNTING_STOCK_CLOSING_DATE',
        `A stock closing date is after the one before it (${lastTo}).`,
        'toDate',
        { lastTo },
      );
    const id = randomUUID();
    const now = this.now();
    await knex(TABLE).insert({
      id,
      number: `SCE-${id.slice(0, 8).toUpperCase()}`,
      status: 'Draft',
      from_date: lastTo,
      to_date: input.toDate,
      created_by_id: input.actorId ?? null,
      created_at: now,
      updated_at: now,
    });
    return viewOf((await knex(TABLE).where({ id }).first()) as Record<string, unknown>);
  }

  /** Completes a draft: closes the days. Refused while an order to value the ledger again, of a day up to then, still waits or runs. */
  async complete(tx: DatabaseConnection, id: string): Promise<ClosingView> {
    const knex = await tx.client<Knex>();
    const row = (await knex(TABLE).where({ id }).forUpdate().first()) as Record<string, unknown> | undefined;
    if (!row) throw stockError('ACCOUNTING_STOCK_CLOSING_STATE', 'The stock closing voucher does not exist.');
    if (row.status !== 'Draft' && row.status !== 'Failed' && row.status !== 'Queued')
      throw stockError(
        'ACCOUNTING_STOCK_CLOSING_STATE',
        `A stock closing voucher that is ${String(row.status)} is not completed.`,
        undefined,
        { status: row.status },
      );
    const toDate = dateText(row.to_date) as string;
    const waiting = await knex('repost_item_valuations')
      .whereIn('status', ['Queued', 'In Progress'])
      .where('posting_date', '<=', toDate)
      .first('id');
    if (waiting)
      throw stockError(
        'ACCOUNTING_STOCK_REPOST_PENDING',
        'Stock is being valued again for days up to the closing date; try again when it is done.',
      );
    await knex(TABLE).where({ id }).update({ status: 'Completed', updated_at: this.now() });
    return viewOf((await knex(TABLE).where({ id }).first()) as Record<string, unknown>);
  }

  /** Cancels a voucher; the days it closed are open again (unless a later completed voucher closes them). */
  async cancel(tx: DatabaseConnection, id: string): Promise<ClosingView> {
    const knex = await tx.client<Knex>();
    const row = (await knex(TABLE).where({ id }).forUpdate().first()) as Record<string, unknown> | undefined;
    if (!row) throw stockError('ACCOUNTING_STOCK_CLOSING_STATE', 'The stock closing voucher does not exist.');
    if (row.status === 'Cancelled')
      throw stockError('ACCOUNTING_STOCK_CLOSING_STATE', 'The stock closing voucher is already cancelled.');
    await knex(TABLE).where({ id }).update({ status: 'Cancelled', updated_at: this.now() });
    return viewOf((await knex(TABLE).where({ id }).first()) as Record<string, unknown>);
  }

  /** Marks the completed vouchers that close a day on or after `date` as outdated: a row was written into them. */
  async markOutdated(tx: DatabaseConnection, date: string): Promise<number> {
    const knex = await tx.client<Knex>();
    return knex(TABLE)
      .where('status', 'Completed')
      .where('to_date', '>=', date)
      .update({ status: 'Outdated', updated_at: this.now() });
  }
}
