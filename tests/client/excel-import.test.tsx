import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ExcelImportPage from '../../client/pages/excel/import.js';
import enUS from '../../client/locales/en-US.js';

const namespace = '@nocobase/excel-page-test';
// The fake type's own titles are translation keys, as a registered type's are.
const copy = {
  ...enUS,
  tests: {
    orders: 'Orders',
    reference: 'Reference',
    title: 'Title',
    items: 'Items',
    qty: 'Qty',
  },
};
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: copy }) },
};

const description = {
  key: 'A',
  kind: 'document',
  title: 'tests.orders',
  subsystem: 'test',
  statuses: ['draft'],
  fields: [
    { name: 'referenceNo', title: 'tests.reference', type: 'string' },
    { name: 'title', title: 'tests.title', type: 'string' },
  ],
  lines: [
    {
      key: 'items',
      title: 'tests.items',
      fields: [{ name: 'qty', title: 'tests.qty', type: 'integer' }],
    },
  ],
};

const task = (status: string, extra: Record<string, unknown> = {}) => ({
  id: 't1',
  kind: 'import',
  seq: status === 'previewed' ? null : 12,
  typeKey: 'A',
  status,
  userId: 'u1',
  userName: 'Lan',
  fileName: 'orders.xlsx',
  hasFile: true,
  hasErrors: true,
  total: 4,
  processed: status === 'completed' ? 4 : 0,
  counts: { created: 1, updated: 1, unchanged: 1, failed: 1 },
  options: {},
  message: null,
  createdAt: '2026-11-21T03:04:05.000Z',
  startedAt: null,
  finishedAt: null,
  undoneAt: null,
  undoneById: null,
  ...extra,
});

const items = {
  updated: [
    {
      index: 1,
      key: 'REF-889',
      rows: [4, 5],
      outcome: 'updated',
      recordId: 'd1',
      label: 'A-0001',
      changes: [{ field: 'title', before: 'Old title', after: 'New title' }],
      lines: [
        {
          index: 2,
          kind: 'changed',
          changes: [{ field: 'qty', before: 5, after: 4 }],
        },
        { index: 3, kind: 'removed', changes: [] },
      ],
      errors: [],
    },
  ],
  failed: [
    {
      index: 3,
      key: 'REF-900',
      rows: [7],
      outcome: 'failed',
      changes: [],
      errors: [
        { row: 7, column: 'items.qty', code: 'NOT_A_NUMBER', value: 'abc' },
      ],
    },
  ],
};

/**
 * jsdom's `FormData` holding a jsdom `File` cannot become the body of the test runner's `Request` (it throws reading
 * the file's buffer), so the form the page builds is recorded here and sent empty; the server tests cover the upload.
 */
const sent: [string, unknown][][] = [];
class RecordedForm {
  readonly entries: [string, unknown][] = [];
  constructor() {
    sent.push(this.entries);
  }
  append(name: string, value: unknown) {
    this.entries.push([name, value]);
  }
}
beforeEach(() => {
  sent.length = 0;
  vi.stubGlobal('FormData', RecordedForm);
});
afterEach(() => vi.unstubAllGlobals());

describe('Excel import page', () => {
  it('uploads a file, shows each record old → new and runs the import', async () => {
    const user = userEvent.setup();
    const calls: ApiCall[] = [];
    let status = 'previewed';
    await renderWithApp(
      <Routes>
        <Route path='/excel/import/:type' element={<ExcelImportPage />} />
      </Routes>,
      {
        route: '/excel/import/A',
        namespace,
        namespaces,
        fetch: answerApi((call) => {
          calls.push(call);
          if (call.path === 'documents/A') return { data: description };
          if (call.path === 'excel/settings')
            return { data: { maxImportRows: 5000, fileDays: 7 } };
          if (call.path === 'excel/types/A/imports' && call.method === 'POST')
            return { data: task('previewed') };
          if (call.path === 'excel/tasks/t1') return { data: task(status) };
          if (call.path === 'excel/imports/t1/preview') {
            const outcome = (call.query as Record<string, string>)
              .outcome as keyof typeof items;
            const list = items[outcome] ?? [];
            return { data: { items: list, total: list.length, columns: [] } };
          }
          if (call.path === 'excel/imports/t1/confirm') {
            status = 'completed';
            return { data: task('queued') };
          }
          return { data: null };
        }),
      },
    );

    expect(
      await screen.findByRole('heading', { name: 'Import Orders' }),
    ).toBeTruthy();
    expect(
      screen.getByText('.xlsx only, at most 5,000 rows per import'),
    ).toBeTruthy();
    const file = new File([new Uint8Array([1, 2, 3])], 'orders.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    await user.upload(screen.getByLabelText(/Drop an \.xlsx file here/u), file);

    // The file goes with the titles of the columns as the page shows them.
    await waitFor(() => expect(sent).toHaveLength(1));
    const form = new Map(sent[0]);
    expect((form.get('file') as File).name).toBe('orders.xlsx');
    expect(JSON.parse(String(form.get('titles')))).toMatchObject({
      title: 'Title',
      'items.qty': 'Items: Qty',
    });
    // The preview: a tab per outcome with its count; an update lists only what changes, old → new, lines included.
    const tabs = await screen.findByRole('tablist');
    for (const name of [/New/u, /Update/u, /Unchanged/u, /Errors/u])
      expect(within(tabs).getByRole('tab', { name })).toBeTruthy();
    await user.click(within(tabs).getByRole('tab', { name: /Update/u }));
    const updated = await screen.findByText('A-0001');
    const card = updated.closest('li')!;
    expect(within(card).getByText('Old title')).toBeTruthy();
    expect(within(card).getByText('New title')).toBeTruthy();
    expect(within(card).getByText('Line 2:')).toBeTruthy();
    expect(within(card).getByText('Line 3: removed')).toBeTruthy();
    // A failed record says why, by row and column.
    await user.click(within(tabs).getByRole('tab', { name: /Errors/u }));
    expect(
      (await screen.findByText(/is not a number/u)).closest('li')?.textContent,
    ).toBe('Row 7: Items: Qty: "abc" is not a number');

    // Nothing is written until it is confirmed; then it runs in the background with its progress.
    expect(calls.some((call) => call.path.endsWith('/confirm'))).toBe(false);
    await user.click(
      screen.getByRole('checkbox', {
        name: 'Send for approval right after the import',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Import 2 records' }));
    await waitFor(() =>
      expect(
        calls.find((call) => call.path.endsWith('/confirm'))?.json,
      ).toEqual({ submitAfter: true }),
    );
    expect(
      await screen.findByText(
        /1 added, 1 updated, 1 unchanged, 1 not imported/u,
      ),
    ).toBeTruthy();
    expect(
      screen.getByText('Open the import').closest('a')?.getAttribute('href'),
    ).toContain('/excel/tasks/t1');
  });

  it('says the row limit when a file has too many rows', async () => {
    const user = userEvent.setup();
    await renderWithApp(
      <Routes>
        <Route path='/excel/import/:type' element={<ExcelImportPage />} />
      </Routes>,
      {
        route: '/excel/import/A',
        namespace,
        namespaces,
        fetch: answerApi((call) => {
          if (call.path === 'documents/A') return { data: description };
          if (call.path === 'excel/settings')
            return { data: { maxImportRows: 5000, fileDays: 7 } };
          if (call.path === 'excel/types/A/imports')
            return Response.json(
              {
                error: {
                  status: 'INVALID_ARGUMENT',
                  reason: 'TOO_MANY_ROWS',
                  domain: 'excel',
                  message: 'An import takes at most 5000 rows; split the file.',
                  metadata: { max: '5000' },
                },
              },
              { status: 400 },
            );
          return { data: null };
        }),
      },
    );
    await screen.findByRole('heading', { name: 'Import Orders' });
    await user.upload(
      screen.getByLabelText(/Drop an \.xlsx file here/u),
      new File([new Uint8Array([1])], 'big.xlsx'),
    );
    expect((await screen.findByRole('alert')).textContent).toContain(
      'An import takes at most 5,000 rows. Split the file.',
    );
  });
});
