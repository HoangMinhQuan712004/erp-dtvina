// @vitest-environment node
import {
  YEAR,
  call,
  knexOf,
  send,
  step,
  test,
  world,
  type World,
} from './accounting-b13-world.js';
import { writeFileSync } from 'node:fs';
import { expect } from 'vitest';

/**
 * perf-server.md, "Ghi chứng từ": writing an invoice makes a fixed number of SQL statements however many rows it has when the
 * rows name the same item, and never inspects a table's physical structure once the application has warmed up (the
 * reference check `lockRecords` used to ask for it, two statements for each catalog, on every request).
 */
const INSPECTION = /information_schema|pg_catalog|pragma_|sqlite_schema|sqlite_master/iu;

async function counted(
  app: Parameters<typeof knexOf>[0],
  run: () => Promise<unknown>,
): Promise<{ count: number; inspections: string[]; seen: string[] }> {
  const knex = await knexOf(app);
  const seen: string[] = [];
  // The dimension sync runs at most once a second on whichever request comes first; it is not part of the write.
  const listener = (data: { sql: string }) => {
    if (!/^select\s+[`"]fieldname[`"]\s+as\s+[`"]fieldname[`"],\s*[`"]name[`"]\s+as\s+[`"]name[`"],\s*[`"]active[`"]\s+as\s+[`"]active[`"]\s+from/iu.test(data.sql)) seen.push(data.sql);
  };
  knex.on('query', listener);
  try {
    await run();
  } finally {
    knex.removeListener('query', listener);
  }
  return {
    count: seen.length,
    inspections: seen.filter((sql) => INSPECTION.test(sql)),
    seen,
  };
}

const draft = (w: World, rows: number) =>
  send({
    values: { postingDate: `${YEAR}-06-15`, customer: w.customer },
    lines: {
      items: Array.from({ length: rows }, (_, n) => ({
        values: { itemCode: w.item, qty: 1 + n, rate: 100_000 },
      })),
    },
  });

test('creating, approving and cancelling an invoice costs the same for 2 rows and for 10', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const make = async (rows: number) => {
    const made = await call(w.admin, '/documents/salesInvoice/records', draft(w, rows));
    expect(made.status).toBe(201);
    return made.body.data!.id as string;
  };
  const save = async (id: string, rows: number) => {
    const reply = await call(
      w.admin,
      `/documents/salesInvoice/records/${id}`,
      send(
        {
          values: { remarks: 'saved' },
          lines: {
            items: Array.from({ length: rows }, (_, n) => ({
              values: { itemCode: w.item, qty: 1 + n, rate: 100_000 },
            })),
          },
        },
        'PATCH',
      ),
    );
    expect(reply.status).toBe(200);
  };
  // Warm everything the first writes load (tables, the cache of structures, settings).
  for (let i = 0; i < 2; i += 1) {
    const id = await make(2);
    await save(id, 2);
    await step(w, 'salesInvoice', id, 'submit');
    await step(w, 'salesInvoice', id, 'cancel');
  }
  const small: Record<string, number> = {};
  const large: Record<string, number> = {};
  for (const [rows, into] of [
    [2, small],
    [10, large],
  ] as const) {
    // A statement that runs on a timer (a cache expiring between two requests) lands in one round and not another, so
    // each size is measured three times and the fewest counts: the statements the write itself needs.
    for (let round = 0; round < 3; round += 1) {
      let id = '';
      const created = await counted(app, async () => {
        id = await make(rows);
      });
      const saved = await counted(app, () => save(id, rows));
      const approved = await counted(app, () => step(w, 'salesInvoice', id, 'submit'));
      const cancelled = await counted(app, () => step(w, 'salesInvoice', id, 'cancel'));
      for (const [name, result] of Object.entries({ created, saved, approved, cancelled })) {
        expect(result.inspections, `${name} (${rows} rows)`).toEqual([]);
        into[name] = Math.min(into[name] ?? Infinity, result.count);
      }
    }
  }
  expect(large).toEqual(small);
  // `SQL_COUNTS_OUT=file` keeps the numbers for perf-server.md (create, approve and cancel; the dialect is in the file's name).
  if (process.env.SQL_COUNTS_OUT) writeFileSync(process.env.SQL_COUNTS_OUT, JSON.stringify(small));
}, 280_000);

test('the company row is read once for a whole approval, and again after the company is saved', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const made = await call(w.admin, '/documents/salesInvoice/records', draft(w, 2));
  expect(made.status).toBe(201);
  const id = made.body.data!.id as string;
  // The row's own read (every column), as `readCompanyRow` makes it; other statements name a few columns of it.
  const companyReads = (seen: string[]) =>
    seen.filter((sql) => /^select\s+[`"]companies[`"]\.[`"]id[`"]/iu.test(sql)).length;
  const approved = await counted(app, () => step(w, 'salesInvoice', id, 'submit'));
  // Before: six reads in one approval (perf-server.md, "Duyệt").
  expect(companyReads(approved.seen)).toBeLessThanOrEqual(1);
  const cancelled = await counted(app, () => step(w, 'salesInvoice', id, 'cancel'));
  expect(companyReads(cancelled.seen)).toBeLessThanOrEqual(1);
}, 280_000);

test('a request reads the dimensions and the fiscal year of a check once (perf-server.md, "Đợt 4")', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const made = await call(w.admin, '/documents/salesInvoice/records', draft(w, 2));
  expect(made.status).toBe(201);
  const id = made.body.data!.id as string;
  const count = (seen: string[], pattern: RegExp) => seen.filter((sql) => pattern.test(sql)).length;
  // The dimension list (its own statement names `document_type`) and the check's fiscal year (`select id ... where year_start_date`).
  const dimensions = /from\s+[`"]accounting_dimensions[`"]/iu;
  const checkedYear = /^select\s+[`"]id[`"]\s+as\s+[`"]id[`"]\s+from\s+[`"]fiscal_years[`"]\s+where/iu;
  // Before: a submit asked for the dimensions three times and the invoice check read its fiscal year in both of its checks.
  const approved = await counted(app, () => step(w, 'salesInvoice', id, 'submit'));
  expect(count(approved.seen, dimensions)).toBeLessThanOrEqual(1);
  expect(count(approved.seen, checkedYear)).toBeLessThanOrEqual(1);
  const created = await counted(app, () => call(w.admin, '/documents/salesInvoice/records', draft(w, 2)));
  expect(count(created.seen, dimensions)).toBeLessThanOrEqual(1);
  expect(count(created.seen, checkedYear)).toBeLessThanOrEqual(1);
}, 280_000);
