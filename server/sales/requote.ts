import type { DatabaseConnection } from '@nocobase/db';

import { numberOf } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import { DocumentError } from '../documents/values.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { buildSalesDocument } from './build.js';
import { QUOTATION } from './documents.js';
import { ownWords } from './mail-text.js';
import { conversationRows } from './quotation-mails.js';
import { assertRequotable } from './rules.js';
import {
  addDays,
  QUOTATION_VALID_DAYS,
  today,
  type Row,
  type SalesDeps,
} from './shared.js';

/**
 * "Báo giá lại": the open quotation again with new prices and a new last day, as a new confirmed paper that replaces it.
 * The money is worked out by the rules that save any quotation; the old one is marked by the step that confirms the new
 * one (`quotationStep`).
 */

const DERIVED_FROM_OLD_PRICE = new Set([
  'discountPercentage',
  'discountAmount',
  'marginType',
  'marginRateOrAmount',
  'rateWithMargin',
]);

export interface RequoteDeps {
  readonly sales: SalesDeps;
  readonly connection: () => DatabaseConnection;
  readonly documents: () => DocumentService;
}

export interface RequoteInput {
  /** The new price of each item line, in their order. */
  readonly rates: readonly number[];
  readonly validTill: string;
}

type Copy = Awaited<ReturnType<DocumentService['copyValues']>>;

/** Kept when it still has a week to run, else the company's usual number of days from today. */
function lastDay(held: string | null): string {
  const day = today();
  return held && held >= addDays(day, 7)
    ? held
    : addDays(day, QUOTATION_VALID_DAYS);
}

/** The copy of the old one with today's date, the prices typed and the link back. */
async function draftFor(
  deps: RequoteDeps,
  caller: DocumentCaller,
  id: string,
  input: RequoteInput | null,
): Promise<Copy> {
  const copy = await deps.documents().copyValues(caller, QUOTATION, id);
  const items = copy.lines.items ?? [];
  if (input && input.rates.length !== items.length)
    throw new DocumentError(
      'INVALID_VALUE',
      'The quotation has changed. Open it again.',
      'lines',
    );
  const values: Record<string, unknown> = {
    ...copy.values,
    transactionDate: today(),
    validTill: input?.validTill ?? lastDay(dateText(copy.values.validTill)),
    supersedes: id,
  };
  const lines = {
    ...copy.lines,
    items: items.map((line, at) => {
      const rate = input?.rates[at];
      if (rate === undefined || rate === numberOf(line.values.rate))
        return line;
      // The new price alone: the discount or margin that led to the old one follows from it again.
      const kept = Object.fromEntries(
        Object.entries(line.values).filter(
          ([name]) => !DERIVED_FROM_OLD_PRICE.has(name),
        ),
      );
      return { ...line, values: { ...kept, rate } };
    }),
  };
  return { values, lines };
}

/** What the box of "Báo giá lại" opens with, and the whole new paper for "Sửa thêm trên phiếu". */
export async function requoteDraft(
  deps: RequoteDeps,
  caller: DocumentCaller,
  id: string,
) {
  const connection = deps.connection();
  await assertRequotable(connection, id);
  const record = await deps.documents().get(caller, QUOTATION, id);
  if (record.grandTotal === undefined)
    throw new DocumentError('ACTION_DENIED', 'You may not do this.');
  const rows =
    (record.lines as { items?: Row[] } | undefined)?.items ?? ([] as Row[]);
  const units = rows.flatMap((row) => text(row.uom) ?? []);
  const names = new Map(
    units.length
      ? (
          await connection.query
            .selectFrom('uoms')
            .select(['id', 'name'])
            .where('id', 'in', [...new Set(units)])
            .execute<Row>()
        ).map((row) => [String(row.id), text(row.name) ?? ''])
      : [],
  );
  const company = await connection.query
    .selectFrom('companies')
    .select(['defaultCurrency'])
    .executeTakeFirst<Row>();
  const said = (await conversationRows(connection, id)).find(
    (row) => row.direction === 'in' && row.status === 'received',
  );
  const words = said
    ? ownWords(text(said.body) ?? '')
        .replace(/\s+/gu, ' ')
        .trim()
        .slice(0, 300)
    : '';
  const draft = await draftFor(deps, caller, id, null);
  return {
    number: text(record.number) ?? '',
    currency: text(record.currency) ?? 'VND',
    base: text(company?.defaultCurrency) ?? 'VND',
    total: numberOf(record.grandTotal),
    validTill: String(draft.values.validTill),
    words: said
      ? {
          text: words,
          name: text(said.fromName) ?? text(said.fromAddress) ?? '',
          at: new Date(String(said.sentAt ?? said.createdAt)).toISOString(),
        }
      : null,
    items: rows.map((row) => ({
      name: text(row.itemName) ?? '',
      qty: numberOf(row.qty),
      uom: names.get(text(row.uom) ?? '') ?? text(row.uom) ?? '',
      rate: numberOf(row.rate),
      amount: numberOf(row.amount),
    })),
    draft,
  };
}

/** The new total and the amount of each line, as saving would work them out. Writes nothing. */
export async function requotePreview(
  deps: RequoteDeps,
  caller: DocumentCaller,
  id: string,
  input: RequoteInput,
) {
  const record = await deps.documents().get(caller, QUOTATION, id);
  if (record.grandTotal === undefined)
    throw new DocumentError('ACTION_DENIED', 'You may not do this.');
  const { values, lines } = await draftFor(deps, caller, id, input);
  const built = await buildSalesDocument(
    deps.connection(),
    deps.sales,
    'quotation',
    values,
    (lines.items ?? []).map((line) => ({ ...line.values })),
    (lines.taxes ?? []).map((line) => ({ ...line.values })),
    { overrideRate: false },
  );
  return {
    total: numberOf(built.header.grandTotal),
    amounts: built.items.map((row) => numberOf(row.amount)),
  };
}

/** Makes the new quotation and confirms it (or sends it to approval), in the caller's transaction. */
export async function makeRequote(
  tx: DatabaseConnection,
  deps: RequoteDeps,
  caller: DocumentCaller,
  id: string,
  input: RequoteInput,
): Promise<{ id: string; number: string; status: string }> {
  const documents = deps.documents();
  return documents.join(tx, async () => {
    const { values, lines } = await draftFor(deps, caller, id, input);
    const made = await documents.create(caller, QUOTATION, { values, lines });
    const madeId = String(made.id);
    await documents.transition(caller, QUOTATION, madeId, 'submit');
    const row = await tx.query
      .selectFrom('quotations')
      .select(['number', 'status'])
      .where('id', '=', madeId)
      .executeTakeFirst<Row>();
    return {
      id: madeId,
      number: text(row?.number) ?? '',
      status: String(row?.status),
    };
  });
}
