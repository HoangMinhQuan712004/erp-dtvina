import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import { searchTextOf } from '../documents/search.js';
import type { DocumentType } from '../documents/registry.js';
import { AccountingError } from './errors.js';
import { dateText, flag } from './records.js';

/**
 * Fiscal years (accounts/doctype/fiscal_year/fiscal_year.py): the dates and overlap rules of `validate`, and the schedule that
 * makes the next year (`auto_create_fiscal_year`). Dates are `YYYY-MM-DD` text, so every comparison below is a string
 * comparison and no time zone enters.
 */

const DAY = 24 * 60 * 60 * 1000;
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/u;

const toTime = (iso: string): number => {
  const match = ISO.exec(iso);
  if (!match) throw new Error(`Not a date: ${iso}`);
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
};
const toIso = (time: number): string =>
  new Date(time).toISOString().slice(0, 10);

export const addDays = (iso: string, days: number): string =>
  toIso(toTime(iso) + days * DAY);

/** `relativedelta(years=n)`: the same day n years on, 29 February becoming 28 February in a year that has none. */
export function addYears(iso: string, years: number): string {
  const match = ISO.exec(iso)!;
  const year = Number(match[1]) + years;
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return toIso(Date.UTC(year, month, Math.min(day, last)));
}

/** fiscal_year.py 53: a full year ends one year after it starts, less a day. */
export const fullYearEnd = (start: string): string =>
  addDays(addYears(start, 1), -1);

/**
 * `validate_dates` (fiscal_year.py 48 to 61): the start may not be after the end (frappe's `validate_from_to_dates`), and
 * unless the year is a short or long one the end is exactly one year after the start, less a day.
 */
export function assertFiscalYearDates(input: {
  readonly start: string;
  readonly end: string;
  readonly short: boolean;
}): void {
  if (input.end < input.start)
    throw new AccountingError(
      'ACCOUNTING_FISCAL_YEAR_DATES',
      'The end date cannot be before the start date.',
      'yearEndDate',
    );
  if (input.short) return;
  if (input.end !== fullYearEnd(input.start))
    throw new AccountingError(
      'ACCOUNTING_FISCAL_YEAR_NOT_ONE_YEAR',
      'The end date of a fiscal year is one year after its start date, less a day.',
      'yearEndDate',
    );
}

/**
 * `validate_overlap` (fiscal_year.py 63 to 100): another year whose dates meet these ones. ERPNext checks the companies of
 * each; with one company every pair of years is on the same company, so any overlap is refused. Disabled years count.
 */
export async function assertNoOverlap(
  tx: DatabaseConnection,
  input: {
    readonly start: string;
    readonly end: string;
    readonly exceptId?: string;
  },
): Promise<void> {
  let query = tx.query
    .selectFrom('fiscalYears')
    .select(['id', 'name'])
    .where('yearStartDate', '<=', input.end)
    .where('yearEndDate', '>=', input.start);
  if (input.exceptId) query = query.where('id', '!=', input.exceptId);
  const found = await query.executeTakeFirst<{ id: string; name: string }>();
  if (found)
    throw new AccountingError(
      'ACCOUNTING_FISCAL_YEAR_OVERLAP',
      `The dates overlap the fiscal year ${found.name}.`,
      'yearStartDate',
      { overlapsWith: found.name },
    );
}

/** The year's name when ERPNext makes it: `2027`, or `2027-2028` when it crosses a calendar year (fiscal_year.py 126 to 128). */
export function fiscalYearName(start: string, end: string): string {
  const first = start.slice(0, 4);
  const last = end.slice(0, 4);
  return first === last ? first : `${first}-${last}`;
}

/** What `auto_create_fiscal_year` did, for the schedule's log and the tests. */
export interface AutoCreated {
  readonly created: readonly string[];
}

/**
 * `auto_create_fiscal_year` (fiscal_year.py 103 to 150): for each year that ends within three days (or has ended) and is not
 * a short year, makes the year that follows it: it starts the day after, lasts a full year, takes its name from the years it
 * spans, is disabled the same way and is marked `autoCreated`. A year that already exists by that name is skipped, so the
 * schedule runs again without harm (every process may run it, and it runs daily). Every year of the list is read once;
 * the new rows are written one by one in the caller's transaction, and a name that appears meanwhile (a second process) ends
 * in the unique index `uq_fiscal_years_name`, which the caller's savepoint turns into a skip.
 */
export async function autoCreateFiscalYears(
  connection: DatabaseConnection,
  type: DocumentType,
  today: string,
): Promise<AutoCreated> {
  const followUp = addDays(today, 3);
  const ending = await connection.query
    .selectFrom('fiscalYears')
    .select(['id', 'name', 'yearEndDate', 'active', 'statementBasis'])
    .where('yearEndDate', '<=', followUp)
    .where('isShortYear', '=', false)
    .execute<{
      id: string;
      name: string;
      yearEndDate: unknown;
      active: unknown;
      statementBasis: string | null;
    }>();
  if (!ending.length) return { created: [] };
  const known = new Set(
    (
      await connection.query
        .selectFrom('fiscalYears')
        .select(['name'])
        .execute<{ name: string }>()
    ).map((row) => row.name),
  );
  const created: string[] = [];
  const endOf = (year: { yearEndDate: unknown }) =>
    dateText(year.yearEndDate) ?? '';
  for (const year of ending.sort((a, b) => endOf(a).localeCompare(endOf(b)))) {
    const start = addDays(endOf(year), 1);
    const end = fullYearEnd(start);
    const name = fiscalYearName(start, end);
    if (known.has(name)) continue;
    try {
      await connection.transaction(async (tx) => {
        // The new year may meet another one that is not the name's twin (a hand-made year): left alone, as the name
        // check of ERPNext lets only the same name through (`frappe.NameError`).
        await assertNoOverlap(tx, { start, end });
        const now = new Date();
        const record = {
          id: randomUUID(),
          code: null,
          active: flag(year.active),
          ownerId: null,
          createdById: null,
          updatedById: null,
          createdAt: now,
          updatedAt: now,
          name,
          yearStartDate: start,
          yearEndDate: end,
          isShortYear: false,
          autoCreated: true,
          // The basis of the year before carries on (bctc-bo-sung.md 1.2); the person changes it when the circular's test says so.
          statementBasis: year.statementBasis ?? 'goingConcern',
        } as Record<string, unknown>;
        record.searchText = searchTextOf(type, record);
        await tx.query.insertInto('fiscalYears').values(record).execute();
      });
      known.add(name);
      created.push(name);
    } catch (error) {
      if (!(error instanceof AccountingError) && !isDuplicate(error))
        throw error;
    }
  }
  return { created };
}

const isDuplicate = (error: unknown): boolean =>
  /unique|duplicate/iu.test(String((error as Error)?.message ?? ''));

/** Past this many years back or ahead a date is a typing mistake, not a voucher: the posting keeps refusing it. */
const MOST_YEARS_ADDED = 30;

/**
 * Makes the fiscal years that are missing up to `day`, backwards or forwards from the ones there are (none: the calendar
 * year of the day). Used only while Kế toán is off, where nobody can make a year by hand. Two processes making the same
 * year meet in the unique name, which the savepoint turns into a skip.
 */
export async function ensureFiscalYearFor(
  connection: DatabaseConnection,
  type: DocumentType,
  day: string,
): Promise<void> {
  for (let step = 0; step < MOST_YEARS_ADDED; step += 1) {
    const years = (
      await connection.query
        .selectFrom('fiscalYears')
        .select(['yearStartDate', 'yearEndDate'])
        .orderBy('yearStartDate')
        .execute<{ yearStartDate: unknown; yearEndDate: unknown }>()
    ).map((row) => ({
      start: dateText(row.yearStartDate) ?? '',
      end: dateText(row.yearEndDate) ?? '',
    }));
    if (years.some((year) => year.start <= day && day <= year.end)) return;
    const first = years[0];
    let start: string;
    let end: string;
    if (!first) {
      start = `${day.slice(0, 4)}-01-01`;
      end = fullYearEnd(start);
    } else if (day < first.start) {
      start = addYears(first.start, -1);
      end = addDays(first.start, -1);
    } else {
      const before = years.filter((year) => year.end < day).at(-1)!;
      const next = years.find((year) => year.start > day);
      start = addDays(before.end, 1);
      end = fullYearEnd(start);
      if (next && next.start <= end) end = addDays(next.start, -1);
    }
    try {
      await connection.transaction(async (tx) => {
        await assertNoOverlap(tx, { start, end });
        const now = new Date();
        const record = {
          id: randomUUID(),
          code: null,
          active: true,
          ownerId: null,
          createdById: null,
          updatedById: null,
          createdAt: now,
          updatedAt: now,
          name: fiscalYearName(start, end),
          yearStartDate: start,
          yearEndDate: end,
          isShortYear: end !== fullYearEnd(start),
          autoCreated: true,
          statementBasis: 'goingConcern',
        } as Record<string, unknown>;
        record.searchText = searchTextOf(type, record);
        await tx.query.insertInto('fiscalYears').values(record).execute();
      });
    } catch (error) {
      if (!(error instanceof AccountingError) && !isDuplicate(error))
        throw error;
    }
  }
}
