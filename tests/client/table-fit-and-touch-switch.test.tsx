import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import type { ColumnDef } from '@tanstack/react-table';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  columnsLeftOut,
  fitColumns,
} from '../../client/components/data-table/column-settings.js';
import { DataTable } from '../../client/components/data-table/index.js';
import { clearTableSettingsCache } from '../../client/hooks/use-table-settings.js';
import { TouchSwitch } from '../../client/components/touch-switch.js';
import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';

const namespace = '@nocobase/table-fit-test';
const namespaces = {
  [namespace]: {
    'en-US': async () => ({ default: enUS }),
    'vi-VN': async () => ({ default: viVN }),
  },
};

// Owner's review of 2026-11-25: a catalog table at 1024 and 768 cut its text and overlapped columns, and the switches
// of the catalog form were 32x18px on a touch screen (.agents/rules/components.md, "Bảng danh mục", "Công tắc").
const columns = [
  { id: 'code', width: 110 },
  { id: 'name', width: 200 },
  { id: 'itemGroup', width: 140, autoHide: 1 },
  { id: 'uom', width: 140, autoHide: 2 },
  { id: 'itemType', width: 140, autoHide: 3 },
  { id: 'standardPrice', width: 130 },
  { id: 'active', width: 120 },
  { id: 'ownerId', width: 170 },
  { id: 'updatedAt', width: 150, autoHide: 1000 },
];

// The widths `client/pages/catalogs/list-page.tsx` declares, by kind of column (second review, 2026-11-25: at 1094px
// Mặt hàng lost Đơn vị tính and Loại, Khách hàng lost Hạn mức).
const W = {
  code: 96,
  name: 200,
  chip: 120,
  choice: 100,
  uom: 110,
  money: 110,
  phone: 120,
  status: 112,
  owner: 160,
  updated: 130,
};
const itemColumns = [
  { id: 'code', width: W.code },
  { id: 'name', width: W.name },
  { id: 'itemGroup', width: W.chip, autoHide: 1 },
  { id: 'uom', width: W.uom, autoHide: 2 },
  { id: 'itemType', width: W.choice, autoHide: 3 },
  { id: 'standardPrice', width: W.money },
  { id: 'active', width: W.status },
  { id: 'ownerId', width: W.owner },
  { id: 'updatedAt', width: W.updated, autoHide: 1000 },
];
const customerColumns = [
  { id: 'code', width: W.code },
  { id: 'name', width: W.name },
  { id: 'customerGroup', width: W.chip, autoHide: 1 },
  { id: 'phone', width: W.phone },
  { id: 'creditLimit', width: W.money, autoHide: 3 },
  { id: 'active', width: W.status },
  { id: 'ownerId', width: W.owner },
  { id: 'updatedAt', width: W.updated, autoHide: 1000 },
];

describe('catalog columns at 1094px (1440 with the sidebar open)', () => {
  it('keeps every column of Mặt hàng and Khách hàng but "Cập nhật"', () => {
    expect([...columnsLeftOut(itemColumns, 1094, 80)]).toEqual(['updatedAt']);
    expect([...columnsLeftOut(customerColumns, 1094, 80)]).toEqual([
      'updatedAt',
    ]);
  });
});

describe('fitColumns', () => {
  it('squeezes the other columns before the name, and never below a floor', () => {
    const measured = {
      code: 96,
      name: 300,
      phone: 130,
      active: 112,
      ownerId: 190,
    };
    const fitted = fitColumns(measured, Object.keys(measured), 620, {
      code: 96,
      name: 150,
      phone: 104,
      active: 112,
      ownerId: 140,
    });
    const widths = { ...measured, ...fitted };
    expect(widths.name).toBeGreaterThanOrEqual(150);
    expect(widths.phone).toBeGreaterThanOrEqual(104);
    expect(widths.ownerId).toBeGreaterThanOrEqual(140);
    expect(widths.active).toBeGreaterThanOrEqual(112);
    expect(
      Object.values(widths).reduce((a, b) => a + b, 0),
    ).toBeLessThanOrEqual(620);
  });
});

describe('columnsLeftOut', () => {
  it('keeps every column when the place is wide enough', () => {
    expect(columnsLeftOut(columns, 1600, 100).size).toBe(0);
  });

  it('leaves the least important columns first, "Cập nhật" before the type columns', () => {
    // Required: 110+200+130+120+170 = 730, reserved 100. Room for two optional columns of 140 at 1110.
    expect([...columnsLeftOut(columns, 1110, 100)]).toEqual([
      'itemType',
      'updatedAt',
    ]);
  });

  it('keeps only the required columns at 1024 and 768, never dropping them', () => {
    const left = columnsLeftOut(columns, 900, 100);
    expect([...left].sort()).toEqual(
      ['itemGroup', 'itemType', 'uom', 'updatedAt'].sort(),
    );
    expect(left.has('code') || left.has('name') || left.has('active')).toBe(
      false,
    );
    expect(columnsLeftOut(columns, 647, 100).has('ownerId')).toBe(false);
  });

  it('never shows a less important column in room a more important one could not use', () => {
    const wide = [
      { id: 'a', width: 100 },
      { id: 'b', width: 300, autoHide: 1 },
      { id: 'c', width: 50, autoHide: 2 },
    ];
    expect([...columnsLeftOut(wide, 250, 0)].sort()).toEqual(['b', 'c']);
  });

  it('does nothing before the place is measured', () => {
    expect(columnsLeftOut(columns, 0, 100).size).toBe(0);
  });
});

function Harness(): ReactElement {
  const [on, setOn] = useState(false);
  return (
    <TouchSwitch
      id='demo'
      checked={on}
      onCheckedChange={setOn}
      label='Tạm khoá giao dịch'
    />
  );
}

describe('TouchSwitch', () => {
  it('toggles from a tap on its text, and grows its hit area to 44px on a touch screen', async () => {
    const user = userEvent.setup();
    await renderWithApp(<Harness />);
    const toggle = screen.getByRole('switch', { name: 'Tạm khoá giao dịch' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await user.click(screen.getByText('Tạm khoá giao dịch'));
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(toggle.className).toContain('pointer-coarse:after:-inset-y-[13px]');
    expect(
      document.querySelector('[data-slot="touch-switch"]')?.className,
    ).toContain('pointer-coarse:min-h-11');
  });
});

describe('DataTable with autoHide columns', () => {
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
  ];
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    clearTableSettingsCache();
  });
  const renderAt = async (width: number) => {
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
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(
      width,
    );
    await renderWithApp(
      <DataTable tableId='test.autoHide' columns={defs} data={[{ id: '1' }]} />,
      {
        namespace,
        namespaces,
        locale: 'vi-VN',
        fetch: answerApi(() => ({ data: null })),
      },
    );
  };

  it('leaves the lowest-priority columns out in a narrow place and shows all in a wide one', async () => {
    await renderAt(400);
    expect(
      await screen.findByRole('columnheader', { name: /Tên/ }),
    ).toBeTruthy();
    expect(screen.queryByRole('columnheader', { name: /Nhóm/ })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: /Loại/ })).toBeNull();
  });

  it('shows every column when there is room', async () => {
    await renderAt(1200);
    expect(
      await screen.findByRole('columnheader', { name: /Loại/ }),
    ).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: /Nhóm/ })).toBeTruthy();
  });
});
