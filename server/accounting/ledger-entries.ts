import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { GL_TABLE } from './ledger-sql.js';
import { numberOf } from './posting-math.js';

/**
 * The entries a document posted, as the "Bút toán" tab of its drawer draws them after posting (docs/design/accounting-ui.md,
 * section 4): the voucher's own ledger lines in the order they were written, the cancelled ones too (a cancelled voucher
 * shows its lines and their reversal, the reversal dimmed), each with its account, cost centre and party named. One statement
 * for the lines and one for each kind of name, whatever the number of lines. The preview of a draft names its lines the same
 * way (`nameLedgerLines`).
 */
export interface LedgerEntryLine {
  readonly id: string;
  readonly account: string;
  readonly accountNumber: string | null;
  readonly accountName: string | null;
  readonly partyType: string | null;
  readonly party: string | null;
  readonly partyName: string | null;
  readonly costCenter: string | null;
  readonly costCenterName: string | null;
  readonly debit: number;
  readonly credit: number;
  readonly remarks: string | null;
  /** The line was cancelled with its voucher, or is the reversal written by the cancel. */
  readonly isCancelled: boolean;
  /** Written later than the voucher's first lines: the reversal a cancel adds (drawn dimmed). */
  readonly reversal: boolean;
  readonly postingDate: string | null;
}

export interface LedgerEntries {
  /** `pending` (waits for the background job), `posted`, `reversed`; null while the voucher is a draft. */
  readonly postingStatus: string | null;
  readonly lines: readonly LedgerEntryLine[];
  /** Of the live lines (the cancelled pair nets to nothing). */
  readonly totalDebit: number;
  readonly totalCredit: number;
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null;

const PARTY_TABLES: Readonly<Record<string, string>> = {
  customer: 'customers',
  supplier: 'suppliers',
};

async function names(
  knex: Knex,
  table: string,
  ids: readonly string[],
  columns: readonly string[],
): Promise<Map<string, Record<string, unknown>>> {
  if (!ids.length) return new Map();
  const rows = (await knex(table)
    .select('id', ...columns)
    .whereIn('id', [...ids])) as Record<string, unknown>[];
  return new Map(rows.map((row) => [String(row.id), row]));
}

/** What a line points at: the ids to name. */
export interface NamedRefs {
  readonly account?: string | null;
  readonly partyType?: string | null;
  readonly party?: string | null;
  readonly costCenter?: string | null;
}

export interface LineNames {
  readonly accountNumber: string | null;
  readonly accountName: string | null;
  readonly partyName: string | null;
  readonly costCenterName: string | null;
}

/** The names of what each line points at: its account, party and cost centre, in the order of the lines given. */
export async function nameLedgerLines(
  connection: DatabaseConnection,
  lines: readonly NamedRefs[],
): Promise<LineNames[]> {
  const knex = await connection.client<Knex>();
  const unique = (values: readonly (string | null | undefined)[]) => [
    ...new Set(values.flatMap((value) => value ?? [])),
  ];
  const accounts = await names(
    knex,
    'accounts',
    unique(lines.map((line) => line.account)),
    ['account_number', 'name'],
  );
  const costCenters = await names(
    knex,
    'cost_centers',
    unique(lines.map((line) => line.costCenter)),
    ['name'],
  );
  const parties = new Map<string, Map<string, Record<string, unknown>>>();
  for (const [type, table] of Object.entries(PARTY_TABLES))
    parties.set(
      type,
      await names(
        knex,
        table,
        unique(
          lines.map((line) => (line.partyType === type ? line.party : null)),
        ),
        ['name'],
      ),
    );
  return lines.map((line) => {
    const account = line.account ? accounts.get(line.account) : undefined;
    const party =
      line.partyType && line.party
        ? parties.get(line.partyType)?.get(line.party)
        : undefined;
    const cost = line.costCenter ? costCenters.get(line.costCenter) : undefined;
    return {
      accountNumber: text(account?.account_number),
      accountName: text(account?.name),
      partyName: text(party?.name),
      costCenterName: text(cost?.name),
    };
  });
}

export async function ledgerEntriesOf(
  connection: DatabaseConnection,
  voucher: {
    readonly type: string;
    readonly collection: string;
    readonly id: string;
  },
): Promise<LedgerEntries> {
  const knex = await connection.client<Knex>();
  // The table of the type is the collection's physical name, snake case.
  const table = voucher.collection.replace(/[A-Z]/gu, (c) => `_${c.toLowerCase()}`);
  // The period closing voucher posts by its own path and keeps no `posting_status`: its entries read, its status is null.
  const keepsStatus = await knex.schema.hasColumn(table, 'posting_status');
  const header = keepsStatus
    ? ((await knex(table)
        .select('posting_status')
        .where('id', voucher.id)
        .first()) as Record<string, unknown> | undefined)
    : undefined;
  const rows = (await knex(GL_TABLE)
    .select(
      'id',
      'account',
      'party_type',
      'party',
      'cost_center',
      'debit',
      'credit',
      'remarks',
      'is_cancelled',
      'posting_date',
      'created_at',
    )
    .where({ voucher_type: voucher.type, voucher_no: voucher.id })
    .orderBy('created_at')
    .orderBy('sort')
    .orderBy('id')) as Record<string, unknown>[];
  const named = await nameLedgerLines(
    connection,
    rows.map((row) => ({
      account: String(row.account),
      partyType: text(row.party_type),
      party: text(row.party),
      costCenter: text(row.cost_center),
    })),
  );
  // `created_at` is epoch milliseconds (a number, or a numeric string from PostgreSQL's bigint).
  const first = rows.reduce(
    (least, row) => Math.min(least, Number(row.created_at ?? 0)),
    Number.POSITIVE_INFINITY,
  );
  const lines = rows.map(
    (row, index): LedgerEntryLine => ({
      id: String(row.id),
      account: String(row.account),
      ...named[index],
      partyType: text(row.party_type),
      party: text(row.party),
      costCenter: text(row.cost_center),
      debit: numberOf(row.debit),
      credit: numberOf(row.credit),
      remarks: text(row.remarks),
      isCancelled: row.is_cancelled === true || row.is_cancelled === 1,
      reversal: Number(row.created_at ?? 0) > first,
      postingDate: text(row.posting_date),
    }),
  );
  const live = lines.filter((line) => !line.isCancelled);
  return {
    postingStatus: text(header?.posting_status),
    lines,
    totalDebit: live.reduce((sum, line) => sum + line.debit, 0),
    totalCredit: live.reduce((sum, line) => sum + line.credit, 0),
  };
}
