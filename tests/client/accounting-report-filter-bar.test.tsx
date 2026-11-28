// The filter bar of the accounting reports (components.md, "Khung báo cáo"): "Lọc" counts the secondary filters that are
// on, each shows on the line as a chip that never shrinks under its text, a press on the chip opens the panel and its ×
// lets go of that filter; the panel names every filter over its control and keeps the switches apart.
import { renderWithApp } from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  FilterChip,
  ReportFilterBar,
  type ReportFilter,
} from '../../client/components/accounting-report/filter-bar.js';
import { ChipList } from '../../client/components/accounting-report/filters.js';
import enUS from '../../client/locales/en-US.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const LONG = '1121 Tiền gửi ngân hàng Vietcombank chi nhánh Hà Nội, tài khoản thanh toán chính của công ty';

function Bar({
  on,
  onRemove = () => undefined,
}: {
  readonly on: boolean;
  readonly onRemove?: () => void;
}) {
  const filters: ReportFilter[] = [
    {
      key: 'ranges',
      label: 'Khoảng tuổi nợ (ngày)',
      control: <input aria-label='Khoảng tuổi nợ (ngày)' />,
      on,
      chips: <FilterChip label='Khoảng tuổi' text={LONG} onRemove={onRemove} />,
    },
    {
      key: 'remarks',
      kind: 'switch',
      label: 'Diễn giải',
      hint: 'Hiện diễn giải của từng hoá đơn',
      control: <button type='button' role='switch' aria-checked='false' aria-label='Diễn giải' />,
      on: false,
    },
  ];
  return (
    <ReportFilterBar
      main={<span>the line</span>}
      filters={filters}
      filtered={on}
      onClearSecondary={() => undefined}
      onClear={() => undefined}
    />
  );
}

const render = (node: React.ReactElement) =>
  renderWithApp(node, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
  });

describe('the report filter bar', () => {
  it('counts the filters that are on and shows each as a chip that holds its whole text', async () => {
    await render(<Bar on />);
    await screen.findByText('the line');
    const button = document.querySelector('[data-slot=report-filter-button]') as HTMLElement;
    expect(button.getAttribute('aria-label')).toContain('1');
    const chip = document.querySelector('[data-slot=report-chip]') as HTMLElement;
    // The chip does not shrink under its text, is cut at 20rem with "…", and says its whole text on hover.
    expect(chip.className).toContain('shrink-0');
    expect(chip.className).toContain('max-w-80');
    expect(chip.querySelector('button')).toHaveAttribute('title', `Khoảng tuổi: ${LONG}`);
    expect(chip.querySelector('button')!.className).toContain('truncate');
  });

  it('shows no chip while the filter is off', async () => {
    await render(<Bar on={false} />);
    await screen.findByText('the line');
    expect(document.querySelector('[data-slot=report-chip]')).toBeNull();
  });

  it('opens the panel on a press of the chip, with every filter named and the switches in their own block', async () => {
    const user = userEvent.setup();
    await render(<Bar on />);
    const chip = await waitFor(() => {
      const found = document.querySelector('[data-slot=report-chip] button') as HTMLElement | null;
      expect(found).not.toBeNull();
      return found!;
    });
    expect(document.querySelector('[data-slot=report-filter-panel]')).toBeNull();
    await user.click(chip);
    const panel = await waitFor(() => {
      const found = document.querySelector('[data-slot=report-filter-panel]') as HTMLElement | null;
      expect(found).not.toBeNull();
      return found!;
    });
    expect(within(panel).getAllByText('Khoảng tuổi nợ (ngày)').length).toBeGreaterThan(0);
    expect(within(panel).getByText('Hiện diễn giải của từng hoá đơn')).toBeVisible();
    expect(within(panel).getByRole('switch', { name: 'Diễn giải' })).toBeVisible();
  });

  it("lets go of the filter on the chip's ×", async () => {
    const user = userEvent.setup();
    const onRemove = vi.fn();
    await render(<Bar on onRemove={onRemove} />);
    const remove = await screen.findByRole('button', { name: /^Bỏ|^Remove/u });
    await user.click(remove);
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('a chosen record with a very long name stays one chip high and whole (ChipList)', async () => {
    await render(
      <ChipList label='Tài khoản' source='accounting/options/account' ids={['a1']} onChange={() => undefined} />,
    );
    const chip = document.querySelector('[data-slot=report-chip]') as HTMLElement;
    expect(chip).not.toBeNull();
    expect(chip.className).toContain('shrink-0');
    expect(chip.className).toContain('h-8');
    expect(chip.querySelector('.truncate')).not.toBeNull();
  });
});

describe('the filter sheet on a phone', () => {
  it('ends in a foot the whole width of the sheet, with "Clear filters" beside "Done"', async () => {
    const user = userEvent.setup();
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    try {
      await render(<Bar on />);
      await user.click(await screen.findByRole('button', { name: /^Filter|^Lọc/u }));
      const foot = await waitFor(() => {
        const found = document.querySelector<HTMLElement>('[data-slot=report-filter-foot]');
        expect(found).not.toBeNull();
        return found!;
      });
      // Not inside the scrolling part of the sheet, so nothing shows at its sides; own background and a line on top.
      expect(foot.closest('[data-slot=report-filter-panel]')).toBeNull();
      expect(foot.className).toContain('border-t');
      expect(foot.className).toContain('bg-popover');
      expect(within(foot).getByRole('button', { name: enUS.filterBar.clear })).toBeVisible();
      expect(within(foot).getByRole('button', { name: enUS.filterBar.done })).toBeVisible();
    } finally {
      window.matchMedia = original;
    }
  });
});
