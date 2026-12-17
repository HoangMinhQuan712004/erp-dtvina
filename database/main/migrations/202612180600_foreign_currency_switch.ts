import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * "Có mua bán bằng ngoại tệ" (docs/design/ngoai-te.md, job 1) on an installation that already has its company: on when
 * another currency is in use (an account, a bank account, a ledger entry or a voucher), off otherwise. An installation
 * with no company yet is left as it is. `down` takes the key out of the switched-off list again.
 */
const KEY = 'foreignCurrency';
const DOCUMENTS = [
  ['purchaseInvoices', 'currency'],
  ['salesInvoices', 'currency'],
  ['purchaseOrders', 'currency'],
  ['purchaseReceipts', 'currency'],
  ['paymentRequests', 'currency'],
  ['dunnings', 'currency'],
  ['bankTransactions', 'currency'],
  ['subscriptionPlans', 'currency'],
  ['paymentEntries', 'paidFromAccountCurrency'],
  ['paymentEntries', 'paidToAccountCurrency'],
  ['accounts', 'accountCurrency'],
  ['bankAccounts', 'currency'],
  ['glEntries', 'accountCurrency'],
  ['paymentLedgerEntries', 'accountCurrency'],
  ['journalEntryAccounts', 'accountCurrency'],
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612180600_foreign_currency_switch',
  async up({ query }) {
    const company = await query
      .selectFrom('companies')
      .select(['defaultCurrency'])
      .execute<{ defaultCurrency: string | null }>();
    if (!company.length) return;
    const base = company[0]!.defaultCurrency || 'VND';
    for (const [table, column] of DOCUMENTS) {
      const used = await query
        .selectFrom(table)
        .select([column])
        .where(column, '!=', base)
        .where(column, '!=', '')
        .limit(1)
        .execute();
      if (used.length) return;
    }
    const rows = await query
      .selectFrom('featureToggles')
      .select(['disabled', 'version'])
      .where('id', '=', 'main')
      .execute<{ disabled: string; version: number | string }>();
    const row = rows[0];
    const disabled = row ? (JSON.parse(row.disabled) as string[]) : [];
    if (disabled.includes(KEY)) return;
    const values = {
      disabled: JSON.stringify([...disabled, KEY]),
      version: Number(row?.version ?? 0) + 1,
      updatedAt: new Date(),
    };
    if (row)
      await query
        .updateTable('featureToggles')
        .set(values)
        .where('id', '=', 'main')
        .execute();
    else
      await query
        .insertInto('featureToggles')
        .values({ id: 'main', ...values })
        .execute();
  },
  async down({ query }) {
    const rows = await query
      .selectFrom('featureToggles')
      .select(['disabled', 'version'])
      .where('id', '=', 'main')
      .execute<{ disabled: string; version: number | string }>();
    const row = rows[0];
    if (!row) return;
    const disabled = JSON.parse(row.disabled) as string[];
    if (!disabled.includes(KEY)) return;
    await query
      .updateTable('featureToggles')
      .set({
        disabled: JSON.stringify(disabled.filter((key) => key !== KEY)),
        version: Number(row.version) + 1,
        updatedAt: new Date(),
      })
      .where('id', '=', 'main')
      .execute();
  },
});

export default migration;
