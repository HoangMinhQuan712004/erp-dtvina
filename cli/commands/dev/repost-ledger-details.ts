import { AppCommand, CommandError } from '@nocobase/app-cli';
import { databaseManagerToken } from '@nocobase/db';
import { Flags } from '@oclif/core';

import { postingServiceToken } from '../../../server/accounting/posting.js';

/** The approved voucher types whose ledgers carry `voucher_detail_no`: the table of each. */
const TABLES = {
  salesInvoice: 'salesInvoices',
  purchaseInvoice: 'purchaseInvoices',
  paymentEntry: 'paymentEntries',
  journalEntry: 'journalEntries',
} as const;

/**
 * A1 backfill (docs/design/accounting-audit-b.md, 3.1): before the fix the typed lines of a voucher dropped their row `id`, so
 * `voucher_detail_no` was null on every ledger row. This writes the entries of each affected approved voucher again from the
 * voucher as it stands (`PostingService.repost`: the same totals, the same dates, the row number now filled). A voucher whose ledger
 * already has a row number is left alone, so running it again changes nothing. Development only; it needs `--confirm-dev`.
 */
export default class RepostLedgerDetails extends AppCommand {
  static override summary =
    'Write the ledgers of approved vouchers again so each line carries its source row (voucher_detail_no).';
  static override description =
    'Development database only: refuses NODE_ENV=production and does nothing without --confirm-dev. A voucher that is in a ' +
    'closed or frozen period is refused by the ledger and reported; the rest are rewritten.';
  static override examples = [
    '<%= config.bin %> <%= command.id %> --dry-run --json',
    '<%= config.bin %> <%= command.id %> --confirm-dev',
  ];
  static override flags = {
    'confirm-dev': Flags.boolean({ default: false }),
    'dry-run': Flags.boolean({ default: false }),
  };

  public async run(): Promise<unknown> {
    const { flags } = await this.parse(RepostLedgerDetails);
    const dryRun = flags['dry-run'];
    if (!flags['confirm-dev'] && !dryRun)
      throw new CommandError(
        'This rewrites ledger rows and is for a development database only: pass --confirm-dev.',
        { code: 'CONFIRM_DEV_REQUIRED', exit: 2 },
      );
    return this.withApp(async ({ app, env }) => {
      if (
        env.NODE_ENV === 'production' ||
        process.env.NODE_ENV === 'production'
      )
        throw new CommandError('Refused: NODE_ENV is production.', {
          code: 'PRODUCTION_REFUSED',
          exit: 2,
        });
      await app.start();
      const connection = app.container
        .resolve(databaseManagerToken)
        .connection();
      const posting = app.container.resolve(postingServiceToken);
      const found: { type: string; id: string }[] = [];
      for (const [type, table] of Object.entries(TABLES)) {
        const rows = await connection.query
          .selectFrom(table)
          .select(['id'])
          .where('status', '=', 'approved')
          .where('postingStatus', '=', 'posted')
          .execute<{ id: string }>();
        for (const { id } of rows) {
          const filled = await connection.query
            .selectFrom('glEntries')
            .select(['id'])
            .where('voucherType', '=', type)
            .where('voucherNo', '=', id)
            .where('isCancelled', '=', false)
            .where('voucherDetailNo', 'is not', null)
            .executeTakeFirst();
          if (!filled) found.push({ type, id });
        }
      }
      const failed: { type: string; id: string; message: string }[] = [];
      let done = 0;
      if (!dryRun)
        for (const { type, id } of found) {
          try {
            await connection.transaction((tx) =>
              posting.repost(tx, { type, id, actorId: null }),
            );
            done += 1;
          } catch (error) {
            failed.push({
              type,
              id,
              message: error instanceof Error ? error.message : String(error),
            });
          }
        }
      this.log(
        `${found.length} voucher(s) without a row number; ${dryRun ? 'none written (dry run)' : `${done} written, ${failed.length} refused`}.`,
      );
      return { dryRun, candidates: found.length, rewritten: done, failed };
    });
  }
}
