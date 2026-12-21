// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  send,
  step,
  type Row,
} from './accounting-fx-world.js';
import { plant } from './manufacturing-job-card-world.js';
import { worldFor } from './manufacturing-material-world.js';

/**
 * Chạy thử qt-mold mục 13: thẻ công việc đã ghi làm xong + hao hụt, phiếu nhập thành phẩm phải mang sẵn số hao hụt đó
 * (ERPNext `stock_entry.reset_process_loss_to_pending_qty` :2241, `get_pending_process_loss_qty` :2290,
 * `mapper.get_upstream_process_loss` :514): "Làm xong" là số lượng thành phẩm kể cả hao hụt, nhập kho là số đó trừ hao hụt, một lần.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const worldOf = worldFor('vn_tt99_2025');
const at = (hour: number, minute = 0) =>
  new Date(Date.UTC(2026, 11, 20, hour, minute)).toISOString();

test('the entry opens with the loss the cards booked: 20 ordered, 18 done and 2 lost makes 18 arrive, not 16', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const p = await plant(app, w, {}, true);
  const cards = await connectionOf(app)
    .query.selectFrom('jobCards')
    .select(['id'])
    .where('workOrderId', '=', p.order)
    .orderBy('sequence')
    .execute<Row>();
  for (const [at_, card] of cards.entries()) {
    const saved = await call(
      w.admin,
      `/documents/jobCard/records/${String(card.id)}`,
      send(
        {
          values: {},
          lines: {
            timeLogs: [
              {
                values: {
                  employeeName: at_ ? 'Binh' : 'An',
                  fromTime: at(8),
                  toTime: at(9, 30),
                  completedQty: 18,
                },
              },
            ],
          },
        },
        'PATCH',
      ),
    );
    expect({ status: saved.status, error: saved.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
    const done = await step(w.admin, 'jobCard', String(card.id), 'submit');
    expect({ status: done.status, error: done.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
  }

  // The route that opens the page: made 20, lost 2 (the second card repeats the 2 of the first, which is capped at nothing).
  const defaults = (
    await call(
      w.admin,
      `/manufacturing/workOrders/${p.order}/paperDefaults?kind=entry`,
    )
  ).body.data as unknown as { values: Row; rows: Row[] };
  expect([
    Number(defaults.values.fgCompletedQty),
    Number(defaults.values.processLossQty),
  ]).toEqual([20, 2]);

  // A save that does not name the loss takes the same figure; one that names it keeps it.
  const made = await call(
    w.admin,
    '/documents/manufactureEntry/records',
    send({
      sources: [{ type: 'workOrder', id: p.order }],
      values: { workOrderId: p.order },
      lines: { items: defaults.rows.map((values) => ({ values })) },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const head = await connectionOf(app)
    .query.selectFrom('manufactureEntries')
    .select(['fgCompletedQty', 'processLossQty', 'fgQty'])
    .where('id', '=', made.body.data!.id)
    .executeTakeFirstOrThrow<Row>();
  expect([
    Number(head.fgCompletedQty),
    Number(head.processLossQty),
    Number(head.fgQty),
  ]).toEqual([20, 2, 18]);
});

// Chạy thử qt-mold mục 2: the entry carries the lot of the finished good and its two days (migration 202612290200).
test('an entry keeps the lot and the manufacturing and expiry days of its finished good', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const p = await plant(app, w, {}, true);
  const defaults = (
    await call(
      w.admin,
      `/manufacturing/workOrders/${p.order}/paperDefaults?kind=entry`,
    )
  ).body.data as unknown as { values: Row; rows: Row[] };
  const made = await call(
    w.admin,
    '/documents/manufactureEntry/records',
    send({
      sources: [{ type: 'workOrder', id: p.order }],
      values: {
        workOrderId: p.order,
        batchNo: 'L-2026-01',
        manufacturingDate: '2026-12-20',
        expiryDate: '2027-12-20',
      },
      lines: { items: defaults.rows.map((values) => ({ values })) },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const head = await connectionOf(app)
    .query.selectFrom('manufactureEntries')
    .select(['batchNo', 'manufacturingDate', 'expiryDate'])
    .where('id', '=', made.body.data!.id)
    .executeTakeFirstOrThrow<Row>();
  expect(String(head.batchNo)).toBe('L-2026-01');
  expect(String(head.manufacturingDate).slice(0, 10)).toBe('2026-12-20');
  expect(String(head.expiryDate).slice(0, 10)).toBe('2027-12-20');
});
