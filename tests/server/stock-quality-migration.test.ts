// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import { expect } from 'vitest';

import quality from '../../database/main/migrations/202612240300_quality_inspection.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';
import { buildWorld } from './purchasing-cases.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: { app: { publicOrigin: 'http://localhost' }, auth: { secret: 'test-auth-secret-at-least-32-characters' } },
});

test('the quality inspection migration runs down and up, and the boxes come back with ERPNext defaults', async ({ app, testApp, database }) => {
  await buildWorld(app, testApp, 'vn_tt99_2025');
  const connection = connectionOf(app);
  const context = { builder: database.builder(), query: connection.query, connection } as unknown as MigrationContext;

  await quality.down(context);
  await quality.up(context);

  const settings = await connection.query
    .selectFrom('stockSettings')
    .select(['actionIfQualityInspectionIsNotSubmitted', 'actionIfQualityInspectionIsRejected', 'allowToMakeQualityInspectionAfterPurchaseOrDelivery'])
    .execute();
  for (const row of settings) {
    expect(row.actionIfQualityInspectionIsNotSubmitted).toBe('Stop');
    expect(row.actionIfQualityInspectionIsRejected).toBe('Stop');
    expect(Boolean(row.allowToMakeQualityInspectionAfterPurchaseOrDelivery)).toBe(false);
  }
  for (const table of ['qualityInspections', 'qualityInspectionReadings', 'qualityInspectionTemplates', 'qualityInspectionTemplateParameters', 'qualityInspectionParameters', 'qualityInspectionParameterGroups'] as const)
    expect(await connection.query.selectFrom(table).selectAll().execute()).toEqual([]);
  const items = await connection.query.selectFrom('items').select(['inspectionRequiredBeforePurchase', 'inspectionRequiredBeforeDelivery', 'qualityInspectionTemplate']).execute();
  for (const row of items) expect(Boolean(row.inspectionRequiredBeforePurchase)).toBe(false);
});
