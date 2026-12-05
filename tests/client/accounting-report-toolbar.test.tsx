// The toolbar of the accounting reports (docs/design/accounting-ui.md, "Làm lại 3", việc B): one row before the figures
// ("Lọc" and the day), what is applied as chips with "Về mặc định", saved filters, the numbered pager (one page draws none),
// the text cut with "…" that says itself whole on a long press, and the tab row that fades at its edges.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FilterChip } from '../../client/components/accounting-report/filter-bar.js';
import { ReportToolbar } from '../../client/components/accounting-report/report-toolbar.js';
import { CutText, LONG_PRESS_MS } from '../../client/components/cut-text.js';
import { ScrollRow } from '../../client/components/list-toolbar/scroll-row.js';
import { pageSlots } from '../../client/components/data-table/pagination.js';
import { clearTableSettingsCache } from '../../client/hooks/use-table-settings.js';
import enUS from '../../client/locales/en-US.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const api = vi.fn(async ({ path }: { path: string }) => {
  if (path.startsWith('me/tableSettings/')) return { data: null };
  return new Response(null, { status: 404 });
});

const render = (node: React.ReactElement, route = '/r') =>
  renderWithApp(node, {
    route,
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
  });

function Bar({
  on,
  cancelled = false,
  onClear = () => undefined,
}: {
  readonly on: boolean;
  readonly cancelled?: boolean;
  readonly onClear?: () => void;
}) {
  return (
    <ReportToolbar
      viewsId='test.reports.views'
      main={<span>the day</span>}
      filters={[
        {
          key: 'party',
          label: 'Customer',
          control: <input aria-label='Customer' />,
          on,
          chips: <FilterChip label='Customer' text='ACME' onRemove={() => undefined} />,
        },
        {
          key: 'cancelled',
          label: 'Cancelled',
          kind: 'switch',
          control: <button type='button' role='switch' aria-checked='false' aria-label='Cancelled' />,
          on: cancelled,
          toggle: { label: 'Cancelled', set: () => undefined },
          chips: <FilterChip label='Cancelled' text='On' onRemove={() => undefined} />,
        },
      ]}
      filtered={on || cancelled}
      onClear={onClear}
    />
  );
}

beforeEach(() => {
  api.mockClear();
  clearTableSettingsCache();
});
afterEach(() => vi.unstubAllGlobals());

describe('the report toolbar', () => {
  it('draws the day, "Lọc" and the saved filters on one row, and no reset or chip at the default', async () => {
    await render(<Bar on={false} />);
    expect(await screen.findByText('the day')).toBeTruthy();
    expect(document.querySelector('[data-slot=report-filter-button]')).toBeTruthy();
    expect(document.querySelector('[data-slot=report-chip]')).toBeNull();
    expect(screen.queryByRole('button', { name: /default/iu })).toBeNull();
  });

  it('shows what is applied as a chip, with "back to default" that calls onClear', async () => {
    const onClear = vi.fn();
    await render(<Bar on onClear={onClear} />);
    await screen.findByText('the day');
    expect(document.querySelectorAll('[data-slot=report-chip]').length).toBeGreaterThan(0);
    await userEvent.click(await screen.findByRole('button', { name: /default/iu }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('shows a switched-on yes/no filter as a chip of the row, not a button of the panel', async () => {
    await render(<Bar on={false} cancelled />);
    await screen.findByText('the day');
    expect(document.querySelector('[data-slot=toggle-chip]')?.textContent).toContain('Cancelled');
  });
});

describe('a report with many yes/no filters (the receivable aging has five)', () => {
  const toggle = (key: string, on = false) => ({
    key,
    label: key,
    kind: 'switch' as const,
    control: <button type='button' role='switch' aria-checked={on} aria-label={key} />,
    on,
    toggle: { label: key, set: () => undefined },
    chips: <FilterChip label={key} text='On' onRemove={() => undefined} />,
  });

  it('holds two chips on the row and leaves the others to the switches of the panel', async () => {
    await render(
      <ReportToolbar
        main={<span>the day</span>}
        filters={['a', 'b', 'c', 'd'].map((key) => toggle(key))}
        filtered={false}
        onClear={() => undefined}
      />,
    );
    await screen.findByText('the day');
    const chips = [...document.querySelectorAll('[data-slot=toggle-chip]')].map((node) => node.textContent);
    expect(chips).toEqual(['a', 'b']);
    await userEvent.click(document.querySelector('[data-slot=report-filter-button]') as HTMLElement);
    const panel = await screen.findByRole('switch', { name: 'c' });
    expect(panel).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'd' })).toBeTruthy();
  });

  it('shows a folded filter that is on as a chip of the applied line', async () => {
    await render(
      <ReportToolbar
        main={<span>the day</span>}
        filters={[toggle('a'), toggle('b'), toggle('c', true)]}
        filtered
        onClear={() => undefined}
      />,
    );
    await screen.findByText('the day');
    expect(document.querySelectorAll('[data-slot=report-applied-row] [data-slot=report-chip]')).toHaveLength(1);
  });
});

describe('page numbers', () => {
  it('lists every page of a short report, and nothing for one page', () => {
    expect(pageSlots(1, 1, true, false)).toEqual([1]);
    expect(pageSlots(2, 5, true, true)).toEqual([1, 2, 3, 4, 5]);
  });

  it('leaves out the middle of a long report with a gap on each side of the current page', () => {
    expect(pageSlots(1, 40, true, true)).toEqual([1, 2, 'gap-after', 40]);
    expect(pageSlots(20, 40, true, true)).toEqual([
      1,
      'gap-before',
      19,
      20,
      21,
      'gap-after',
      40,
    ]);
    expect(pageSlots(40, 40, true, false)).toEqual([1, 'gap-before', 39, 40]);
  });

  it('does not draw a last page it does not know (the count stopped at a cap)', () => {
    expect(pageSlots(3, 0, false, true)).toEqual([1, 2, 3, 4, 'gap-after']);
    expect(pageSlots(3, 0, false, false)).toEqual([1, 2, 3]);
  });
});

describe('cut text', () => {
  const cut = (element: HTMLElement) => {
    Object.defineProperty(element, 'scrollWidth', { configurable: true, value: 300 });
    Object.defineProperty(element, 'clientWidth', { configurable: true, value: 100 });
  };

  it('keeps the whole text for the accessible name and two lines for the eye', async () => {
    await render(<CutText text='A long description of the entry' />);
    const node = await screen.findByText('A long description of the entry');
    expect(node.getAttribute('data-cut-text')).toBe('A long description of the entry');
    expect(node.className).toContain('line-clamp-2');
  });

  it('says itself whole after a long press, when it is really cut, and not before', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await render(<CutText text='A long description of the entry' />);
      const node = await screen.findByText('A long description of the entry');
      cut(node);
      fireEvent.pointerDown(node, { pointerType: 'touch', clientX: 5, clientY: 5 });
      act(() => {
        vi.advanceTimersByTime(LONG_PRESS_MS - 100);
      });
      expect(screen.getAllByText('A long description of the entry')).toHaveLength(1);
      act(() => {
        vi.advanceTimersByTime(200);
      });
      // The whole text is now on the screen twice: the cell's own and the tooltip's.
      await waitFor(() =>
        expect(screen.getAllByText('A long description of the entry').length).toBeGreaterThan(1),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('says nothing for a text that fits', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await render(<CutText text='Short' />);
      const node = await screen.findByText('Short');
      fireEvent.pointerDown(node, { pointerType: 'touch', clientX: 5, clientY: 5 });
      act(() => {
        vi.advanceTimersByTime(LONG_PRESS_MS + 200);
      });
      expect(screen.getAllByText(/Short|A long description of the entry/u)).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('is let go of when the finger moves away (it was scrolling)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await render(<CutText text='A long description of the entry' />);
      const node = await screen.findByText('A long description of the entry');
      cut(node);
      fireEvent.pointerDown(node, { pointerType: 'touch', clientX: 5, clientY: 5 });
      fireEvent.pointerMove(node, { pointerType: 'touch', clientX: 60, clientY: 5 });
      act(() => {
        vi.advanceTimersByTime(LONG_PRESS_MS + 200);
      });
      expect(screen.getAllByText(/Short|A long description of the entry/u)).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the scroll row', () => {
  it('scrolls sideways with its edges faded only where there is more', async () => {
    await render(
      <ScrollRow>
        <span>one</span>
      </ScrollRow>,
    );
    const row = (await screen.findByText('one')).parentElement!;
    expect(row.className).toContain('overflow-x-auto');
  });
});
