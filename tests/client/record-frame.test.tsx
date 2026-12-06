// The shared frame of wave 2 (record-layout.md rules 5, 24, 35): a tab strip that says its counts, mutes a 0 and fades the
// edge that hides tabs instead of cutting a label; a property group that only a rare group may close and that opens for an
// error inside it.
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { PropertyGroup } from '../../client/components/record-frame/groups.js';
import { RecordTabStrip } from '../../client/components/record-frame/tab-strip.js';
import { Tabs } from '../../client/components/ui/tabs.js';

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const TABS = [
  { value: 'lines', label: 'Dòng hàng', count: 2 },
  { value: 'payments', label: 'Thanh toán', count: 1 },
  { value: 'files', label: 'Tệp đính kèm', count: 0 },
  { value: 'comments', label: 'Bình luận', count: 0 },
  { value: 'log', label: 'Nhật ký', count: 5 },
];

it('says each tab count and mutes a tab whose count is 0, in the given order', () => {
  render(
    <Tabs value='lines'>
      <RecordTabStrip label='Sections' value='lines' tabs={TABS} />
    </Tabs>,
  );
  const tabs = screen.getAllByRole('tab');
  expect(tabs.map((tab) => tab.textContent)).toEqual([
    'Dòng hàng2',
    'Thanh toán1',
    'Tệp đính kèm0',
    'Bình luận0',
    'Nhật ký5',
  ]);
  expect(tabs[2]!.className).toContain('text-muted-foreground');
  expect(tabs[0]!.className).not.toContain('text-muted-foreground/70');
});

it('fades the right edge while tabs are hidden and the left edge only once scrolled, never cutting a label', () => {
  render(
    <Tabs value='lines'>
      <RecordTabStrip label='Sections' value='lines' tabs={TABS} />
    </Tabs>,
  );
  const strip = document.querySelector<HTMLElement>(
    '[data-slot="record-tab-strip"]',
  )!;
  const scroller = document.querySelector<HTMLElement>('[data-scroll-x]')!;
  Object.defineProperty(scroller, 'clientWidth', {
    configurable: true,
    value: 300,
  });
  Object.defineProperty(scroller, 'scrollWidth', {
    configurable: true,
    value: 520,
  });
  act(() => {
    scroller.dispatchEvent(new Event('scroll'));
  });
  expect(strip).toHaveAttribute('data-fade-right');
  expect(strip).not.toHaveAttribute('data-fade-left');
  expect(scroller.style.maskImage).toContain('calc(100% - 48px)');
  scroller.scrollLeft = 220;
  act(() => {
    scroller.dispatchEvent(new Event('scroll'));
  });
  expect(strip).toHaveAttribute('data-fade-left');
  expect(strip).not.toHaveAttribute('data-fade-right');
  // The line under the strip is on the wrapper, which is not masked.
  expect(strip.className).toContain('border-b');
  expect(scroller.className).not.toContain('border-b');
});

it('draws an ordinary group open with its title and no arrow', () => {
  render(
    <PropertyGroup title='Điều khoản'>
      <p>Hạn thanh toán</p>
    </PropertyGroup>,
  );
  expect(screen.getByRole('heading', { name: 'Điều khoản' })).toBeVisible();
  expect(screen.getByText('Hạn thanh toán')).toBeVisible();
  expect(screen.queryByRole('button')).toBeNull();
});

it('leaves out an empty group in a read view', () => {
  const { container } = render(
    <PropertyGroup title='Kế toán' empty>
      <p>x</p>
    </PropertyGroup>,
  );
  expect(container).toBeEmptyDOMElement();
});

it('closes only a rare group, by its title; an error inside it opens it so the cursor can reach the field', async () => {
  const view = render(
    <PropertyGroup title='In ấn' rare>
      <input aria-label='Đầu thư' />
    </PropertyGroup>,
  );
  expect(screen.queryByLabelText('Đầu thư')).toBeNull();
  await userEvent.click(screen.getByRole('button'));
  expect(screen.getByLabelText('Đầu thư')).toBeVisible();
  await userEvent.click(screen.getByRole('button'));
  expect(screen.queryByLabelText('Đầu thư')).toBeNull();
  view.rerender(
    <PropertyGroup title='In ấn' rare forceOpen>
      <input aria-label='Đầu thư' />
    </PropertyGroup>,
  );
  expect(screen.getByLabelText('Đầu thư')).toBeVisible();
});

it('lets the strip scroll instead of shrinking a tab (staging at 480px cut the last count)', () => {
  render(
    <Tabs value='lines'>
      <RecordTabStrip label='Sections' value='lines' tabs={TABS} />
    </Tabs>,
  );
  // The list is as wide as its tabs and no tab shrinks, so the scroller (not the label) takes the overflow (rule 35).
  expect(screen.getByRole('tablist').className).toContain('w-max');
  for (const tab of screen.getAllByRole('tab'))
    expect(tab.className).toContain('shrink-0');
});
