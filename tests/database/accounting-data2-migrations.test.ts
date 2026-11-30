import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  // The permission set tables belong to the authorization plugin; an earlier migration reads them.
  {
    packageName: '@nocobase/app-plugin-authorization',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authorization/dist/database/migrations',
    ),
  },
  {
    packageName: 'accounting-data2-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// data-2 F37: Process Subscription is a document to approve (ERPNext process_subscription.json), so the table of the old run log
// becomes the table of the document: `up` has the document columns, `down` has the log's.
describeMigration('202611302720_accounting_process_subscription', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('processSubscriptions').toExist();
    for (const field of [
      'number',
      'status',
      'postingDate',
      'subscription',
      'lifecycleVersion',
    ])
      await expectCollection('processSubscriptions').toHaveField(field);
    for (const field of ['processed', 'invoicesMade', 'trigger', 'startedAt'])
      await expectCollection('processSubscriptions').not.toHaveField(field);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('processSubscriptions').toExist();
    for (const field of ['processed', 'invoicesMade', 'trigger', 'startedAt'])
      await expectCollection('processSubscriptions').toHaveField(field);
    for (const field of ['number', 'status', 'lifecycleVersion'])
      await expectCollection('processSubscriptions').not.toHaveField(field);
  },
});

// data-2 F63: the run log of the deferral job goes (ERPNext has none); the markers of the periods booked stay.
describeMigration('202611302730_accounting_deferred_runs_removed', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('deferredRuns').not.toExist();
    await expectCollection('deferredBookings').toExist();
    await expectCollection('processDeferredAccountings').toExist();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('deferredRuns').toExist();
    await expectCollection('deferredRuns').toHaveIndex(['lockKey']);
    await expectCollection('deferredBookings').toExist();
  },
});
