// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import { expect } from 'vitest';

import delivery from '../../database/main/migrations/202612260100_sales_delivery_notes.js';
import indexGaps from '../../database/main/migrations/202612260110_sales_delivery_index_gaps.js';
import lineIndexes from '../../database/main/migrations/202612260120_sales_delivery_line_indexes.js';
import postingStatus from '../../database/main/migrations/202612260130_sales_delivery_posting_status.js';
import orderNumber from '../../database/main/migrations/202612260140_sales_delivery_order_number.js';
import trigramGaps from '../../database/main/migrations/202612260150_sales_delivery_trigram_gaps.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the delivery note migrations run down in reverse and up again', async ({
  app,
  database,
}) => {
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  const has = async (name: string): Promise<boolean> =>
    (await connection.collections.get(name)) !== undefined &&
    (await connection.collections.get(name)) !== null;
  const fields = async (collection: string): Promise<string[]> =>
    ((await connection.collections.get(collection))?.fields ?? []).map(
      (field) => field.name,
    );
  const indexes = async (collection: string): Promise<string[]> =>
    ((await connection.collections.getPhysical(collection))?.indexes ?? []).map(
      (index) => index.name,
    );

  // As the application starts: everything is there.
  for (const name of ['deliveryNoteItems', 'deliveryNoteTaxes', 'deliveryNoteItemTaxDetails'])
    expect(await has(name)).toBe(true);
  expect(await fields('deliveryNotes')).toEqual(
    expect.arrayContaining([
      'postingStatus',
      'salesOrderNumber',
      'setWarehouseRecord',
      'items',
      'costOfGoods',
    ]),
  );

  // PostgreSQL only: the trigram indexes of the currency and of the batch number.
  const trigram = connection.dialect === 'postgres';
  if (trigram) {
    expect(await indexes('deliveryNotes')).toContain('ix_delivery_notes_currency_trgm');
    expect(await indexes('deliveryNoteItems')).toContain('ix_delivery_note_items_batch_no_trgm');
  }
  await trigramGaps.down(context);
  expect(await indexes('deliveryNotes')).not.toContain('ix_delivery_notes_currency_trgm');
  await orderNumber.down(context);
  expect(await fields('deliveryNotes')).not.toContain('salesOrderNumber');
  await postingStatus.down(context);
  expect(await fields('deliveryNotes')).not.toContain('postingStatus');
  expect(await indexes('deliveryNotes')).not.toContain(
    'ix_delivery_notes_posting_status',
  );
  await lineIndexes.down(context);
  expect(await indexes('deliveryNoteItems')).not.toContain(
    'ix_delivery_note_items_uom',
  );
  await indexGaps.down(context);
  expect(await fields('deliveryNotes')).not.toContain('setWarehouseRecord');
  expect(await fields('deliveryNotes')).not.toContain('items');
  await delivery.down(context);
  expect(await has('deliveryNoteItems')).toBe(false);
  expect(await fields('deliveryNotes')).not.toContain('costOfGoods');

  await delivery.up(context);
  expect(await has('deliveryNoteItems')).toBe(true);
  expect(await has('deliveryNoteTaxes')).toBe(true);
  await indexGaps.up(context);
  await lineIndexes.up(context);
  await postingStatus.up(context);
  await orderNumber.up(context);
  await trigramGaps.up(context);
  if (trigram)
    expect(await indexes('deliveryNotes')).toContain('ix_delivery_notes_currency_trgm');
  expect(await fields('deliveryNotes')).toEqual(
    expect.arrayContaining([
      'postingStatus',
      'salesOrderNumber',
      'setWarehouseRecord',
      'items',
      'taxes',
      'itemWiseTaxDetails',
      'costOfGoods',
    ]),
  );
  expect(await indexes('deliveryNoteItems')).toContain(
    'ix_delivery_note_items_uom',
  );
  expect(await indexes('deliveryNotes')).toContain(
    'ix_delivery_notes_sales_order',
  );
});
