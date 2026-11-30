import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * add-e3: the one Accounts Settings check the Payment Request flow reads and the page lacked
 * (`accounts_settings.json` `create_pr_in_draft_status`, a check, default 1: "Payment Requests made from Sales / Purchase Invoice will
 * be put in Draft explicitly", `payment_request.py` `make_payment_request`). The row that exists reads the default, true.
 * Self-contained: the field is written out here, never imported from a declaration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611302400_accounting_add_e3_payment_request_setting',
  async up({ builder }) {
    await builder.alterCollection('accountSettings', (c) => {
      c.boolean('createPrInDraftStatus').notNull().defaultTo(true);
    });
  },
  async down({ builder }) {
    await builder.alterCollection('accountSettings', (c) => {
      c.dropFields('createPrInDraftStatus');
    });
  },
});

export default migration;
