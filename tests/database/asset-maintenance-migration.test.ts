import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { vi } from 'vitest';

vi.setConfig({ testTimeout: 300_000 });

const sources: readonly MigrationSource[] = [
  {
    packageName: '@nocobase/app-plugin-authorization',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authorization/dist/database/migrations',
    ),
  },
  {
    packageName: 'asset-maintenance-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// Asset maintenance: the team and its members, the maintenance and its tasks, the log, and the card's `maintenanceRequired`.
describeMigration('202612010500_asset_maintenance', {
  sources,
  up: async ({ expectCollection }) => {
    for (const name of [
      'maintenanceTeams',
      'maintenanceTeamMembers',
      'assetMaintenances',
      'assetMaintenanceTasks',
      'assetMaintenanceLogs',
    ])
      await expectCollection(name).toExist();
    await expectCollection('maintenanceTeamMembers').toHaveField('maintenanceRole');
    await expectCollection('maintenanceTeamMembers').toHaveIndex(['documentId']);
    for (const field of ['taskKey', 'assignTo', 'nextDueDate', 'lastCompletionDate'])
      await expectCollection('assetMaintenanceTasks').toHaveField(field);
    await expectCollection('assetMaintenanceTasks').toHaveIndex(['documentId']);
    await expectCollection('assetMaintenances').toHaveIndex(['asset']);
    for (const field of ['task', 'dueDate', 'completionDate', 'maintenanceStatus'])
      await expectCollection('assetMaintenanceLogs').toHaveField(field);
    await expectCollection('assets').toHaveField('maintenanceRequired');
    await expectCollection('assets').toHaveIndex(['maintenanceRequired']);
  },
  down: async ({ expectCollection }) => {
    for (const name of [
      'maintenanceTeams',
      'maintenanceTeamMembers',
      'assetMaintenances',
      'assetMaintenanceTasks',
      'assetMaintenanceLogs',
    ])
      await expectCollection(name).not.toExist();
    await expectCollection('assets').toExist();
  },
});
