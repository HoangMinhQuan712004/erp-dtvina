import { AppCommand, CommandError } from '@nocobase/app-cli';
import { Flags } from '@oclif/core';

/**
 * Sample data for the accounting, sales and purchasing screens, for the development database only (the owner's request,
 * 2026-11-28). It writes through the document and accounting services, so every rule, number, tree column and audit row is as
 * if a person had typed the records; it is not a seed (`database/main/seeds` holds required data only). A record found by its
 * name is left alone, so running it again adds nothing. The data is `lib/accounting-sample-data.ts`.
 */
export default class SeedAccounting extends AppCommand {
  static override summary =
    'Fill the development database with sample accounting, sales and purchasing catalogs.';
  static override description =
    'Writes about 250 sample records (cost centres, fiscal years, banks, payment terms, customer, supplier and item trees, ' +
    'customers, suppliers, items, price lists) through the application services. Development only: it refuses ' +
    'NODE_ENV=production and does nothing without --confirm-dev. Records that already exist by name are skipped.';
  static override examples = [
    '<%= config.bin %> <%= command.id %> --dry-run --json',
    '<%= config.bin %> <%= command.id %> --confirm-dev',
  ];
  static override flags = {
    'confirm-dev': Flags.boolean({
      description:
        'Confirm this is a development database; without it the command only refuses.',
      default: false,
    }),
    'dry-run': Flags.boolean({
      description: 'Count what would be made and write nothing.',
      default: false,
    }),
    user: Flags.string({
      description:
        'Username the records are written as (their audit rows name it). Defaults to the oldest account; none is made.',
    }),
  };

  public async run(): Promise<unknown> {
    const { flags } = await this.parse(SeedAccounting);
    const dryRun = flags['dry-run'];
    if (!flags['confirm-dev'] && !dryRun)
      throw new CommandError(
        'This writes sample data and is for a development database only: pass --confirm-dev.',
        {
          code: 'CONFIRM_DEV_REQUIRED',
          exit: 2,
          suggestions: [
            {
              message: 'Preview first:',
              run: this.cliCommand([
                'app',
                'dev',
                'seed-accounting',
                '--dry-run',
              ]),
            },
          ],
        },
      );
    return this.withApp(async ({ app, env }) => {
      if (
        env.NODE_ENV === 'production' ||
        process.env.NODE_ENV === 'production'
      )
        throw new CommandError(
          'Sample data is never written when NODE_ENV is production.',
          { code: 'PRODUCTION_REFUSED', exit: 2 },
        );
      await app.start();
      const { seedAccountingSample } =
        await import('./lib/accounting-sample.js');
      const result = await seedAccountingSample(app, {
        username: flags.user,
        dryRun,
      });
      const total = Object.values(result.report).reduce(
        (sum, item) => sum + item.created,
        0,
      );
      if (dryRun || total === 0) this.setStatus('success-noop');
      for (const [type, count] of Object.entries(result.report))
        this.log(
          `${type}: ${count.created} ${dryRun ? 'to make' : 'made'}, ${count.existing} already there`,
        );
      for (const note of result.notes) this.log(note);
      return {
        dryRun,
        created: total,
        report: result.report,
        notes: result.notes,
      };
    });
  }
}
