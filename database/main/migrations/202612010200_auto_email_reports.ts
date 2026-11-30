import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Auto Email Report (frappe/email/doctype/auto_email_report/auto_email_report.json): a report sent by email to a list of
 * addresses on a schedule. Kept: `report`, `user`, `enabled`, `send_if_data`, `filters`, `from_date_field`, `to_date_field`,
 * `dynamic_date_period`, `use_first_day_of_period`, `email_to`, `frequency`, `day_of_week`, `format`, `description`; the name is
 * made from the report as `autoname` does. Not kept: `report_type`, `data_modified_till`, `no_of_rows` (only Report Builder
 * reports, which erp2 does not have), `filter_meta` and `filters_display` (the form's own help), `reference_report` (a custom
 * report's source) and `sender` (erp2 has one outgoing mail account). `lastSentOn` is the day the scheduled sweep last sent a
 * row, the claim that keeps two processes from sending it twice.
 *
 * Self-contained: every column is written out. `down` drops the table and nothing else.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612010200_auto_email_reports',
  async up({ builder }) {
    await builder.createCollection('autoEmailReports', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('name', { length: 140 }).notNull();
      c.string('report', { length: 64 }).notNull();
      c.string('userId', { length: 64 }).notNull();
      c.boolean('enabled').notNull().defaultTo(true);
      c.boolean('sendIfData').notNull().defaultTo(true);
      c.text('filters').nullable();
      c.string('fromDateField', { length: 64 }).nullable();
      c.string('toDateField', { length: 64 }).nullable();
      c.string('dynamicDatePeriod', { length: 16 }).nullable();
      c.boolean('useFirstDayOfPeriod').notNull().defaultTo(false);
      c.text('emailTo').notNull();
      c.string('frequency', { length: 16 }).notNull();
      c.string('dayOfWeek', { length: 16 }).notNull().defaultTo('monday');
      c.string('format', { length: 8 }).notNull();
      c.text('description').nullable();
      c.date('lastSentOn').nullable();
      c.string('createdById', { length: 64 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_auto_email_reports' });
      c.index(['userId', 'enabled'], { name: 'ix_auto_email_reports_user' });
      c.index(['enabled', 'frequency'], { name: 'ix_auto_email_reports_sweep' });
      c.index(['report'], { name: 'ix_auto_email_reports_report' });
      c.unique(['name'], { name: 'uq_auto_email_reports_name' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('autoEmailReports');
  },
});

export default migration;
