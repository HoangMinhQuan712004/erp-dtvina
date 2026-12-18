// @vitest-environment node
import { writeFileSync } from 'node:fs';

import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send,
  step,
} from './accounting-fx-world.js';
import { approve, buildWorld, newItem, today } from './purchasing-cases.js';

/**
 * A buying cost voucher over five receipts of forty lines: how long the preview and the confirmation take and how many
 * statements they run. `PERF_OUT=<file>` writes the figures; the budgets hold on PostgreSQL only.
 */

const postgres =
  (process.env.NOCOBASE_TEST_DB_DIALECT ?? 'sqlite') === 'postgres';
const RECEIPTS = 5;
const LINES = postgres ? 40 : 4;

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test(
  'preview and confirm over many lines',
  { timeout: 600_000 },
  async ({ app, testApp }) => {
    const w = await buildWorld(app, testApp, 'vn_tt99_2025');
    const knex = await connectionOf(app).client<Knex>();
    let count = 0;
    const counted = () => {
      count += 1;
    };
    const timed = async <T>(work: () => Promise<T>) => {
      count = 0;
      knex.on('query', counted);
      const from = performance.now();
      const value = await work();
      const ms = Math.round(performance.now() - from);
      knex.off('query', counted);
      return { value, ms, queries: count };
    };

    const measure = async (lines: number) => {
      const items: string[] = [];
      for (let at = 0; at < lines; at += 1) items.push(await newItem(w));
      const receipts: string[] = [];
      for (let at = 0; at < RECEIPTS; at += 1) {
        const id = await create(
          w.admin,
          'purchaseReceipt',
          { supplier: w.supplier, postingDate: today },
          {
            lines: {
              items: items.map((itemCode) => ({
                values: {
                  itemCode,
                  qty: 10,
                  rate: 1000,
                  warehouse: w.warehouse,
                },
              })),
            },
          },
        );
        await approve(w, 'purchaseReceipt', id);
        receipts.push(id);
      }
      const charge = {
        chargeType: 'transport',
        sourceKind: 'manual',
        supplier: w.supplier,
        amount: 1_000_000,
      };
      const preview = () =>
        call(
          w.admin,
          '/purchasing/landedCosts/preview',
          send({
            postingDate: today,
            distributeBy: 'amount',
            receipts: receipts.map((receiptId) => ({
              receiptType: 'purchaseReceipt',
              receiptId,
            })),
            charges: [charge],
          }),
        );
      // Once to warm the caches.
      expect((await preview()).status).toBe(200);
      const previews = [];
      for (let at = 0; at < 3; at += 1) previews.push(await timed(preview));
      const voucher = await timed(() =>
        create(
          w.admin,
          'landedCostVoucher',
          { postingDate: today },
          {
            lines: {
              receipts: receipts.map((receiptId) => ({
                values: { receiptType: 'purchaseReceipt', receiptId },
              })),
              charges: [{ values: charge }],
            },
          },
        ),
      );
      const confirm = await timed(() =>
        step(w.admin, 'landedCostVoucher', voucher.value, 'submit'),
      );
      expect(confirm.value.status).toBe(200);
      const median = previews.map((one) => one.ms).sort((a, b) => a - b)[1];
      return {
        lines: RECEIPTS * lines,
        preview: { ms: median, queries: previews[0].queries },
        save: { ms: voucher.ms, queries: voucher.queries },
        confirm: { ms: confirm.ms, queries: confirm.queries },
      };
    };

    const small = await measure(Math.ceil(LINES / 4));
    const large = await measure(LINES);
    if (process.env.PERF_OUT)
      writeFileSync(
        process.env.PERF_OUT,
        JSON.stringify([small, large], null, 2),
      );
    if (!postgres) return;
    expect(large.preview.ms).toBeLessThan(15_000);
    expect(large.confirm.ms).toBeLessThan(30_000);
  },
);
