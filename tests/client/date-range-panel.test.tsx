import { renderWithApp } from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  DateRangeField,
  DateRangePanel,
  type DateRangePresetGroup,
} from '../../client/components/date-range-panel.js';
import enUS from '../../client/locales/en-US.js';

/*
 * The day range of the advanced filter and of every page with a calendar (docs/design/table.md, "Lịch chọn ngày và
 * khoảng ngày", 2026-11-22): ready-made ranges, typed days, two clicks on the calendar, an end before the start shown
 * under its box.
 */

const namespace = '@nocobase/date-range-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};

const presets: DateRangePresetGroup[] = [
  {
    key: 'past',
    label: 'Past',
    items: [
      {
        name: 'week',
        label: 'First week',
        from: '2026-11-01',
        to: '2026-11-07',
      },
    ],
  },
];

function Panel({
  onRange,
  onPeriod = () => {},
  initial = { from: '', to: '' },
}: {
  readonly onRange: (from: string, to: string) => void;
  readonly onPeriod?: (name: string) => void;
  readonly initial?: { from: string; to: string };
}) {
  const [range, setRange] = useState(initial);
  return (
    <DateRangePanel
      from={range.from}
      to={range.to}
      presets={presets}
      onPeriod={onPeriod}
      onRange={(from, to) => {
        setRange({ from, to });
        onRange(from, to);
      }}
    />
  );
}

/** A day of the calendar: its button, whose name react-day-picker writes out in full ("Sunday, November 15th, ..."). */
const day = (number: number) =>
  screen
    .getAllByRole('button')
    .find(
      (button) =>
        button.closest('[role="gridcell"]') &&
        button.textContent === String(number) &&
        !button.closest('[data-outside]'),
    )!;

describe('DateRangePanel', () => {
  it('applies a ready-made range by its name', async () => {
    const user = userEvent.setup();
    const onPeriod = vi.fn();
    await renderWithApp(<Panel onRange={() => {}} onPeriod={onPeriod} />, {
      namespace,
      namespaces,
    });
    const group = screen.getByRole('group', { name: 'Ready-made ranges' });
    await user.click(within(group).getByRole('button', { name: 'First week' }));
    expect(onPeriod).toHaveBeenCalledWith('week');
  });

  it('takes the start on the first click and the end on the second, in either order', async () => {
    const user = userEvent.setup();
    const onRange = vi.fn();
    await renderWithApp(<Panel onRange={onRange} />, { namespace, namespaces });
    expect(screen.getByText('Pick the first day')).toBeVisible();
    await user.click(day(20));
    expect(onRange).not.toHaveBeenCalled();
    expect(screen.getByText('Now pick the last day')).toBeVisible();
    await user.click(day(12));
    expect(onRange).toHaveBeenCalledOnce();
    const [from, to] = onRange.mock.calls[0] as [string, string];
    expect(from.slice(-2)).toBe('12');
    expect(to.slice(-2)).toBe('20');
  });

  it('picks a range with the keyboard: arrows move between days, Enter picks', async () => {
    const user = userEvent.setup();
    const onRange = vi.fn();
    await renderWithApp(<Panel onRange={onRange} />, { namespace, namespaces });
    await user.click(day(10));
    // The picked day keeps the focus: the days are not mounted anew.
    expect(day(10)).toHaveFocus();
    await user.keyboard('{ArrowRight}{ArrowRight}');
    await waitFor(() => expect(day(12)).toHaveFocus());
    await user.keyboard('{Enter}');
    const [from, to] = onRange.mock.calls[0] as [string, string];
    expect([from.slice(-2), to.slice(-2)]).toEqual(['10', '12']);
  });

  it('takes typed days, and says under the box when the end comes before the start', async () => {
    const user = userEvent.setup();
    const onRange = vi.fn();
    await renderWithApp(<Panel onRange={onRange} />, { namespace, namespaces });
    // English reads month/day/year.
    await user.type(
      screen.getByRole('textbox', { name: 'From' }),
      '11/10/2026{Enter}',
    );
    await user.type(
      screen.getByRole('textbox', { name: 'To' }),
      '11/05/2026{Enter}',
    );
    expect(onRange).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The end comes before the start',
    );
    const to = screen.getByRole('textbox', { name: 'To' });
    expect(to).toHaveAttribute('aria-invalid', 'true');
    await user.clear(to);
    await user.type(to, '11/12/2026{Enter}');
    expect(onRange).toHaveBeenCalledWith('2026-11-10', '2026-11-12');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps a refused end as typed, with its reason, applies nothing and leaves the calendar where it was', async () => {
    const user = userEvent.setup();
    const onRange = vi.fn();
    await renderWithApp(
      <Panel
        onRange={onRange}
        initial={{ from: '2026-11-16', to: '2026-11-22' }}
      />,
      { namespace, namespaces },
    );
    const months = () =>
      screen
        .getAllByRole('grid')
        .map((grid) => grid.getAttribute('aria-label'));
    const shownMonths = months();
    const from = screen.getByRole('textbox', { name: 'From' });
    const to = screen.getByRole('textbox', { name: 'To' });
    await user.clear(from);
    await user.type(from, '11/01/2026');
    await user.tab();
    expect(onRange).toHaveBeenLastCalledWith('2026-11-01', '2026-11-22');
    onRange.mockClear();
    const monthsBefore = months();
    // operate.mjs step 11: an end before the start, then Tab.
    await user.clear(to);
    await user.type(to, '10/15/2026');
    await user.tab();
    expect(to).toHaveValue('10/15/2026');
    expect(to).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The end comes before the start',
    );
    expect(onRange).not.toHaveBeenCalled();
    expect(months()).toEqual(monthsBefore);
    expect(shownMonths.length).toBeGreaterThan(0);
    // Put right: the reason goes and the range applies.
    await user.clear(to);
    await user.type(to, '11/22/2026');
    await user.tab();
    expect(onRange).toHaveBeenCalledWith('2026-11-01', '2026-11-22');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(to).toHaveValue('11/22/2026');
    expect(to).not.toHaveAttribute('aria-invalid');
  });

  it('says how to write a day it cannot read', async () => {
    const user = userEvent.setup();
    await renderWithApp(<Panel onRange={() => {}} />, {
      namespace,
      namespaces,
    });
    await user.type(screen.getByRole('textbox', { name: 'From' }), 'soon');
    await user.tab();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Type a day as mm/dd/yyyy',
    );
  });
});

describe('DateRangeField', () => {
  it('reads the range, opens the shared panel and clears both ends', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    await renderWithApp(
      <DateRangeField
        label='Date range'
        from='2026-11-01'
        to='2026-11-07'
        presets={presets}
        onChange={onChange}
      />,
      { namespace, namespaces },
    );
    const field = screen.getByRole('button', { name: /^Date range: / });
    expect(field).toHaveTextContent('11/01/2026 – 11/07/2026');
    await user.click(field);
    const dialog = await screen.findByRole('dialog', { name: 'Date range' });
    // The stored days match a ready-made range: it shows as picked.
    expect(
      within(dialog).getByRole('button', { name: 'First week' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: /^Clear/ }));
    expect(onChange).toHaveBeenCalledWith('', '');
  });
});
