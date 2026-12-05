// Record layout gate (docs/design/record-layout.md, 10b): a DataTable keeps its column settings button and a resize
// handle on every sortable column, whatever its look.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import type { ColumnDef } from '@tanstack/react-table';
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DataTable } from '../../client/components/data-table/index.js';
import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';

const namespace = '@nocobase/data-table-keep-list-test';
const namespaces = {
  [namespace]: {
    'en-US': async () => ({ default: enUS }),
    'vi-VN': async () => ({ default: viVN }),
  },
};
type Row = { id: string; code: string; amount: number };
const columns: ColumnDef<Row>[] = [
  { accessorKey: 'code', header: 'Code' },
  { accessorKey: 'amount', header: 'Amount', meta: { align: 'end' } },
];

describe('DataTable keep-list', () => {
  it('draws the column settings button and a resize handle on every column', async () => {
    const { container } = await renderWithApp(
      <DataTable
        tableId='test.keepList'
        columns={columns}
        data={[{ id: 'a', code: 'HDB-1', amount: 5 }]}
      />,
      {
        namespace,
        namespaces,
        locale: 'vi-VN',
        fetch: answerApi(() => ({ data: null })),
      },
    );
    await screen.findByText('HDB-1');
    await waitFor(() => {
      expect(
        container.querySelectorAll(
          '[data-slot=data-table-settings], [data-slot=data-table-settings-overlay]',
        ).length,
      ).toBeGreaterThan(0);
      expect(
        container.querySelectorAll('[data-slot=data-table-resize]').length,
      ).toBe(columns.length);
    });
  });
});
