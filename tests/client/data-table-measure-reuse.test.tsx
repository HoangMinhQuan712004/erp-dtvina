import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import type { ColumnDef } from '@tanstack/react-table';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DataTable } from '../../client/components/data-table/index.js';
import { clearTableSettingsCache } from '../../client/hooks/use-table-settings.js';
import { forgetAnswers } from '../../client/lib/remembered-answers.js';
import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';

// perf-client7: a table is first drawn with every column (the place is not known yet), then again without the columns
// it has no room for. What each column needs does not depend on the other columns, so the second pass uses the numbers
// of the first instead of laying every row out again (the ledger, the aging report). Each pass of the measure sets
// `width: max-content` on the table and puts the old value back: two records of the style attribute.
const namespace = '@nocobase/data-table-measure-reuse-test';
const namespaces = {
  [namespace]: {
    'en-US': async () => ({ default: enUS }),
    'vi-VN': async () => ({ default: viVN }),
  },
};

type Row = { id: string };
const defs: ColumnDef<Row>[] = [
  { id: 'name', header: 'Tên', cell: () => 'n', meta: { fitWidth: 200 } },
  {
    id: 'group',
    header: 'Nhóm',
    cell: () => 'g',
    meta: { autoHide: 1, fitWidth: 140 },
  },
  {
    id: 'kind',
    header: 'Loại',
    cell: () => 'k',
    meta: { autoHide: 2, fitWidth: 140 },
  },
  // The last column stays when the others leave: the last column's heading keeps room for the gear, so a pass is reused
  // only while the same column stands last.
  { id: 'amount', header: 'Số tiền', cell: () => 'a', meta: { fitWidth: 120 } },
];
const data = [{ id: '1' }, { id: '2' }];

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  clearTableSettingsCache();
  // A table remembers what it measured (kept-measure.ts): each case starts as a table never shown.
  forgetAnswers();
});

async function measurePasses(
  place: number,
  columns: ColumnDef<Row>[] = defs,
): Promise<number> {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly callback: () => void) {}
      observe() {
        this.callback();
      }
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(place);
  // A laid-out document: every cell is 150px wide.
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(150);
  let records = 0;
  const observer = new MutationObserver((list) => {
    for (const record of list)
      if (record.target instanceof HTMLTableElement) records += 1;
  });
  observer.observe(document, {
    attributes: true,
    attributeFilter: ['style'],
    subtree: true,
  });
  await renderWithApp(
    <DataTable tableId='test.measureReuse' columns={columns} data={data} />,
    {
      namespace,
      namespaces,
      locale: 'vi-VN',
      fetch: answerApi(() => ({ data: null })),
    },
  );
  await screen.findByRole('columnheader', { name: /Tên/ });
  // Let the second pass (the columns that left) and anything after it run.
  await new Promise((resolve) => setTimeout(resolve, 100));
  observer.takeRecords();
  observer.disconnect();
  return Math.ceil(records / 2);
}

describe('DataTable column measure', () => {
  it('lays the rows out once when columns leave after the first pass', async () => {
    // 150px per column: three do not fit in 420, so the optional ones leave after the first pass.
    const passes = await measurePasses(420);
    await waitFor(() =>
      expect(screen.queryByRole('columnheader', { name: /Loại/ })).toBeNull(),
    );
    expect(screen.getByRole('columnheader', { name: /Tên/ })).toBeTruthy();
    expect(passes).toBe(1);
  });

  it('lays the rows out once when every column fits', async () => {
    const passes = await measurePasses(1200);
    expect(screen.getByRole('columnheader', { name: /Loại/ })).toBeTruthy();
    expect(passes).toBe(1);
  });

  it('lays the rows out once for a column that declares no width, whose automatic width is read again', async () => {
    const plain: ColumnDef<Row>[] = [
      { id: 'name', header: 'Tên', cell: () => 'n' },
      ...defs.slice(1),
    ];
    const passes = await measurePasses(420, plain);
    await waitFor(() =>
      expect(screen.queryByRole('columnheader', { name: /Loại/ })).toBeNull(),
    );
    expect(passes).toBe(1);
  });

  it('lays no row out when the table is shown again in the same place', async () => {
    await measurePasses(1200);
    vi.restoreAllMocks();
    document.body.replaceChildren();
    expect(await measurePasses(1200)).toBe(0);
  });
});
