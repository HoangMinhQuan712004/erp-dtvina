// The shared document frame (client/components/document-form/, docs/design/accounting-ui.md "Làm lại 2", job A).
import { renderWithApp } from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  DocBar,
  DocDialog,
  DocErrorStrip,
  DocField,
  DocFold,
  DocLines,
  DocMeta,
  DocTotals,
  LockedDate,
  type DocLineColumn,
} from '../../client/components/document-form/index.js';
import { DatePicker } from '../../client/components/date-picker.js';
import enUS from '../../client/locales/en-US.js';

const namespace = '@nocobase/document-form-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const render = (ui: ReactElement) =>
  renderWithApp(ui, { namespace, namespaces });

interface Row {
  readonly id: string;
  readonly name: string;
  readonly amount: string;
}
const COLUMNS: readonly DocLineColumn[] = [
  { key: 'name', header: 'Item', role: 'name' },
  { key: 'qty', header: 'Qty', role: 'quantity' },
  { key: 'amount', header: 'Amount', role: 'amount' },
];

function Lines({
  initial,
  layout = 'table',
  mode = 'edit',
  onAdd,
  onRemove,
  onDuplicate,
}: {
  readonly initial: readonly Row[];
  readonly layout?: 'table' | 'card';
  readonly mode?: 'edit' | 'view';
  readonly onAdd?: () => void;
  readonly onRemove?: (row: Row) => void;
  readonly onDuplicate?: (row: Row) => void;
}): ReactElement {
  const [rows, setRows] = useState(initial);
  return (
    <DocLines<Row>
      mode={mode}
      layout={layout}
      rows={rows}
      columns={COLUMNS}
      addLabel='Add item'
      onAdd={() => {
        onAdd?.();
        setRows((current) => [
          ...current,
          { id: `n${current.length}`, name: '', amount: '0' },
        ]);
      }}
      onRemove={onRemove}
      onDuplicate={onDuplicate}
      rowLabel={(_row, index) => `Item ${index + 1}`}
      renderCell={(row, column) =>
        column.key === 'name' ? (
          <input aria-label={`name ${row.id}`} defaultValue={row.name} />
        ) : column.key === 'qty' ? (
          <input aria-label={`qty ${row.id}`} data-doc-next defaultValue='1' />
        ) : (
          row.amount
        )
      }
      renderDetails={(row) => [
        {
          key: 'note',
          label: 'Note',
          kind: 'edit',
          node: <p>Details of {row.id}</p>,
        },
      ]}
    />
  );
}

const ROWS: readonly Row[] = [
  { id: 'a', name: 'Chair', amount: '16.900.000' },
  { id: 'b', name: 'Desk', amount: '9.450.000' },
];

describe('DocLines', () => {
  it('adds a row on Tab in the last cell of the last row and puts the cursor in the new row', async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    await render(<Lines initial={ROWS} onAdd={onAdd} />);
    // The last field of the last row; the amount and the buttons after it are not fields.
    screen.getByLabelText('qty b').focus();
    await user.tab();
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('name n2')).toBeInTheDocument();
    expect(screen.getByLabelText('name n2')).toHaveFocus();
  });

  it('opens and closes the row panel with Ctrl Enter, one panel at a time', async () => {
    await render(<Lines initial={ROWS} />);
    expect(screen.queryByText('Details of a')).toBeNull();
    const first = screen.getByLabelText('name a');
    first.focus();
    fireEvent.keyDown(first, { key: 'Enter', ctrlKey: true });
    expect(screen.getByText('Details of a')).toBeInTheDocument();
    const second = screen.getByLabelText('name b');
    second.focus();
    fireEvent.keyDown(second, { key: 'Enter', ctrlKey: true });
    expect(screen.queryByText('Details of a')).toBeNull();
    expect(screen.getByText('Details of b')).toBeInTheDocument();
    fireEvent.keyDown(second, { key: 'Enter', ctrlKey: true });
    expect(screen.queryByText('Details of b')).toBeNull();
  });

  it('removes the row on Alt Delete and copies it on Ctrl D', async () => {
    const onRemove = vi.fn();
    const onDuplicate = vi.fn();
    await render(
      <Lines initial={ROWS} onRemove={onRemove} onDuplicate={onDuplicate} />,
    );
    const field = screen.getByLabelText('name b');
    fireEvent.keyDown(field, { key: 'Delete', altKey: true });
    expect(onRemove).toHaveBeenCalledWith(ROWS[1], 1);
    fireEvent.keyDown(field, { key: 'd', ctrlKey: true });
    expect(onDuplicate).toHaveBeenCalledWith(ROWS[1], 1);
  });

  it('moves to the next number cell on Enter, like a sheet', async () => {
    await render(<Lines initial={ROWS} />);
    const qtyA = screen.getByLabelText('qty a');
    qtyA.focus();
    fireEvent.keyDown(qtyA, { key: 'Enter' });
    expect(screen.getByLabelText('qty b')).toHaveFocus();
  });

  it('never cuts a figure: the amount cell does not wrap and uses tabular figures', async () => {
    await render(
      <Lines
        initial={[{ id: 'x', name: 'Big', amount: '123.456.789.012.345' }]}
      />,
    );
    const cell = screen
      .getByText('123.456.789.012.345')
      .closest('[role="cell"]')!;
    expect(cell.className).toContain('whitespace-nowrap');
    expect(cell.className).toContain('tabular-nums');
    // One grid for every row, the amount track as wide as its widest figure.
    const table = screen
      .getByRole('table')
      .querySelector<HTMLElement>('[data-slot="doc-lines-grid"]')!;
    expect(table.style.gridTemplateColumns).toContain('max-content');
  });

  it('gives the text column room before the figures: it starts wide and takes what is left, so a chosen item wraps instead of being cut', async () => {
    await render(<Lines initial={ROWS} />);
    const template = screen
      .getByRole('table')
      .querySelector<HTMLElement>('[data-slot="doc-lines-grid"]')!.style
      .gridTemplateColumns;
    // The name track is the one flexible track and starts at 13rem or more, not the 9rem a narrow pane used to leave it.
    // Stale before: it was `1fr`; it now takes 3 shares (`3fr`, doc-lines-track.ts, coordinator 2026-12-08).
    const name = /minmax\((\d+(?:\.\d+)?)rem,\d+fr\)/u.exec(template);
    expect(name).not.toBeNull();
    expect(Number(name![1])).toBeGreaterThanOrEqual(13);
  });

  it('in a card the name takes the whole width and a money cell asks for room for 15 digits, wrapping rather than cutting', async () => {
    await render(
      <DocLines<Row>
        mode='edit'
        layout='card'
        rows={ROWS}
        columns={[
          { key: 'name', header: 'Item', role: 'name' },
          { key: 'qty', header: 'Qty', role: 'quantity' },
          { key: 'rate', header: 'Rate', role: 'rate' },
          { key: 'pct', header: 'Disc', role: 'percent' },
          { key: 'amount', header: 'Amount', role: 'amount' },
        ]}
        onRemove={() => undefined}
        renderCell={(row, column) =>
          column.key === 'name' ? (
            <input aria-label={`name ${row.id}`} />
          ) : (
            // Boxes to type in: a cell with only a figure is a fact line of the whole width instead (20/12/2026).
            <input aria-label={`${column.key} ${row.id}`} />
          )
        }
      />,
    );
    const card = document.querySelector('[data-doc-row="a"]') as HTMLElement;
    const name = card.querySelector('[data-doc-name]') as HTMLElement;
    // Nothing shares the name's line but the index: the buttons live in the foot.
    expect(name.className).toContain('flex-1');
    expect(name.parentElement!.querySelectorAll('button')).toHaveLength(0);
    const rate = card.querySelector('[data-card-role="rate"]') as HTMLElement;
    // The figure row wraps, and a money cell asks for 11.5rem (8.5rem cut a 15-digit figure).
    expect(rate.parentElement!.className).toContain('flex-wrap');
    expect(rate.className).toContain('basis-[11.5rem]');
    expect(
      card.querySelector('[data-card-role="quantity"]')!.className,
    ).toContain('basis-[5.5rem]');
    expect(
      within(card).getByRole('button', { name: /Remove row/ }),
    ).toBeInTheDocument();
  });

  it('has an empty state that is the header and one add row, not a tall empty box', async () => {
    await render(<Lines initial={[]} />);
    expect(
      screen.getByRole('button', { name: 'Add item' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/no rows|empty/iu)).toBeNull();
  });

  it('draws every row as a card below 48rem, with the amount at the foot and a 44px-ready expander', async () => {
    await render(<Lines initial={ROWS} layout='card' />);
    const lines = document.querySelector('[data-slot="doc-lines"]')!;
    expect(lines.getAttribute('data-layout')).toBe('card');
    expect(screen.queryByRole('table')).toBeNull();
    const card = document.querySelector('[data-doc-row="a"]') as HTMLElement;
    expect(within(card).getByText('Amount')).toBeInTheDocument();
    const expander = within(card).getByRole('button', {
      name: /Open row details/,
    });
    expect(expander.className).toContain('pointer-coarse:size-11');
  });

  it('says why a row cannot be added instead of a dead button', async () => {
    await render(
      <DocLines<Row>
        mode='edit'
        rows={[]}
        columns={COLUMNS}
        onAdd={() => undefined}
        addBlockedReason='Pick a customer first'
        renderCell={() => null}
      />,
    );
    expect(screen.getByText('Pick a customer first')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add row/ })).toBeNull();
  });

  it('in view mode has no add row and no remove button', async () => {
    await render(<Lines initial={ROWS} mode='view' />);
    expect(screen.queryByRole('button', { name: /Add item/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Remove row/ })).toBeNull();
  });
});

describe('DocTotals', () => {
  it('shows the total once, with no "Total" row and the extra discount in the card', async () => {
    await render(
      <DocTotals
        label='Total to pay'
        total='29.876.000'
        lines={[
          { key: 'goods', label: 'Goods', value: '27.160.000' },
          { key: 'vat', label: 'VAT 10%', value: '2.716.000' },
        ]}
        extra={<input aria-label='Extra discount' />}
        words='Twenty-nine million'
      />,
    );
    expect(screen.getAllByText('29.876.000')).toHaveLength(1);
    expect(screen.getByText('Goods')).toBeInTheDocument();
    expect(screen.queryByText(/^Total$/u)).toBeNull();
    expect(screen.getByLabelText('Extra discount')).toBeInTheDocument();
    expect(
      screen.getByText(/In words: Twenty-nine million/u),
    ).toBeInTheDocument();
  });

  it('read-only shows paid, progress and outstanding; the head turns red when it does not balance', async () => {
    await render(
      <DocTotals
        label='Debit and credit'
        total='5.000.000'
        tone='danger'
        progress={0.2}
        outstanding={{ label: 'Outstanding', value: '23.985.000' }}
      />,
    );
    expect(screen.getByRole('progressbar')).toHaveAttribute(
      'aria-valuenow',
      '20',
    );
    expect(screen.getByText('23.985.000')).toBeInTheDocument();
    expect(
      document.querySelector('[data-slot="doc-totals-head"]')!.className,
    ).toContain('text-destructive');
  });
});

describe('DocBar', () => {
  it('shows the figure while nothing is edited, and "N cells changed" only after an edit', async () => {
    const { rerender } = await render(
      <DocBar
        summary={<span>Total 29.876.000</span>}
        primary={{ label: 'Save draft', onSelect: () => undefined }}
      />,
    );
    expect(screen.getByText('Total 29.876.000')).toBeInTheDocument();
    expect(screen.queryByText(/not saved/u)).toBeNull();
    rerender(
      <DocBar
        summary={<span>Total 29.876.000</span>}
        edited={9}
        primary={{ label: 'Save draft', onSelect: () => undefined }}
      />,
    );
    expect(screen.getByText('9 cells changed, not saved')).toBeInTheDocument();
    expect(screen.queryByText('Total 29.876.000')).toBeNull();
  });

  it('opens a split menu with the other ways to save, and goes to the next error on a click', async () => {
    const user = userEvent.setup();
    const approve = vi.fn();
    const next = vi.fn();
    await render(
      <DocBar
        errors={3}
        onNextError={next}
        primary={{ label: 'Save draft', onSelect: () => undefined }}
        menu={[
          { key: 'approve', label: 'Save and approve', onSelect: approve },
        ]}
      />,
    );
    await user.click(screen.getByText('3 things to fix before saving'));
    expect(next).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'More ways to save' }));
    await user.click(
      await screen.findByRole('menuitem', { name: /Save and approve/ }),
    );
    expect(approve).toHaveBeenCalled();
  });

  it('Ctrl S runs the main action and Ctrl Shift S the first menu item', async () => {
    const save = vi.fn();
    const approve = vi.fn();
    await render(
      <DocBar
        primary={{ label: 'Save draft', onSelect: save }}
        menu={[
          { key: 'approve', label: 'Save and approve', onSelect: approve },
        ]}
      />,
    );
    fireEvent.keyDown(document, { key: 's', ctrlKey: true });
    expect(save).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'S', ctrlKey: true, shiftKey: true });
    expect(approve).toHaveBeenCalledTimes(1);
  });
});

describe('LockedDate and DatePicker lockable', () => {
  function Field({
    start = false,
  }: {
    readonly start?: boolean;
  }): ReactElement {
    const [unlocked, setUnlocked] = useState(start);
    const [time, setTime] = useState('09:30');
    return (
      <LockedDate
        label='Posting date'
        value='2026-11-28'
        onChange={() => undefined}
        unlocked={unlocked}
        onUnlockedChange={setUnlocked}
        time={time}
        onTimeChange={setTime}
      />
    );
  }

  it('is a plain locked day with a padlock; the padlock opens it with the time beside it', async () => {
    const user = userEvent.setup();
    await render(<Field />);
    expect(screen.queryByLabelText('Posting time')).toBeNull();
    expect(document.querySelector('[data-locked]')).not.toBeNull();
    await user.click(
      screen.getByRole('button', { name: 'Edit posting date and time' }),
    );
    expect(screen.getByLabelText('Posting time')).toBeInTheDocument();
    // The focus goes to the day.
    expect(
      screen.getByRole('button', { name: /^Posting date: / }),
    ).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Back to today' }));
    expect(screen.queryByLabelText('Posting time')).toBeNull();
  });

  it('a DatePicker without lockable is the field it always was', async () => {
    await render(
      <DatePicker label='From' value='2026-11-05' onChange={() => undefined} />,
    );
    expect(document.querySelector('[data-locked]')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Clear From' }),
    ).toBeInTheDocument();
  });
});

describe('DocField', () => {
  it('marks a required field with a star and an optional one with nothing; no "optional" words', async () => {
    await render(
      <>
        <DocField label='Customer' required htmlFor='c'>
          <input id='c' />
        </DocField>
        <DocField label='Due date' htmlFor='d'>
          <input id='d' />
        </DocField>
      </>,
    );
    const customer = screen
      .getByText('Customer')
      .closest('[data-slot="doc-field"]')!;
    expect(customer.querySelector('[data-slot="doc-required"]')).not.toBeNull();
    expect(
      within(customer as HTMLElement).getByText('Required'),
    ).toBeInTheDocument();
    const due = screen
      .getByText('Due date')
      .closest('[data-slot="doc-field"]')!;
    expect(due.querySelector('[data-slot="doc-required"]')).toBeNull();
    expect(document.body.textContent).not.toMatch(/optional|không bắt buộc/iu);
  });

  it('shows the error in words under the field, in place of the hint', async () => {
    await render(
      <DocField
        label='Customer'
        htmlFor='c'
        hint='Hint'
        error='Pick a customer'
      >
        <input id='c' />
      </DocField>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Pick a customer');
    expect(screen.queryByText('Hint')).toBeNull();
  });
});

describe('DocErrorStrip', () => {
  it('lists the errors as links that scroll to the field and put the cursor in it', async () => {
    const user = userEvent.setup();
    const reveal = vi.fn();
    await render(
      <>
        <DocErrorStrip
          errors={[
            { field: 'customer', label: 'Customer: pick one' },
            { field: 'row2', label: 'Item 2: account', reveal },
          ]}
        />
        <DocField name='customer' label='Customer' htmlFor='c'>
          <input id='c' />
        </DocField>
      </>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Not saved, 2 things to fix',
    );
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    await user.click(
      screen.getByRole('button', { name: 'Customer: pick one' }),
    );
    expect(scroll).toHaveBeenCalled();
    expect(document.getElementById('c')).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Item 2: account' }));
    expect(reveal).toHaveBeenCalled();
  });

  it('draws nothing when there is no error', async () => {
    await render(<DocErrorStrip errors={[]} />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('DocFold and DocMeta', () => {
  it('closed, a fold shows its one-line summary; reading has no fold button and leaves out an empty group', async () => {
    const user = userEvent.setup();
    const { rerender } = await render(
      <DocFold title='Accounting' summary='Receivable 131'>
        <p>Inside</p>
      </DocFold>,
    );
    expect(screen.getByText('Receivable 131')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open Accounting' }));
    expect(screen.getByText('Inside')).toBeVisible();
    rerender(
      <DocFold view title='Accounting'>
        <p>Inside</p>
      </DocFold>,
    );
    expect(screen.queryByRole('button')).toBeNull();
    rerender(
      <DocFold view empty title='Accounting'>
        <p>Inside</p>
      </DocFold>,
    );
    expect(screen.queryByText('Accounting')).toBeNull();
  });

  it('meta leaves out a field with no value: no "Not set" and no dash', async () => {
    await render(
      <DocMeta
        items={[
          {
            key: 'a',
            label: 'Customer',
            value: 'Sao Mai',
            sub: 'Tax 0112953177',
          },
          { key: 'b', label: 'Remarks', value: '' },
          { key: 'c', label: 'Opening entry', value: false },
        ]}
      />,
    );
    expect(screen.getByText('Sao Mai')).toBeInTheDocument();
    expect(screen.getByText('Tax 0112953177')).toBeInTheDocument();
    expect(screen.queryByText('Remarks')).toBeNull();
    expect(screen.queryByText('Opening entry')).toBeNull();
    expect(screen.queryByText('–')).toBeNull();
  });
});

describe('DocDialog', () => {
  it.each([
    ['sm', 'sm:max-w-[24rem]'],
    ['md', 'sm:max-w-[32rem]'],
    ['lg', 'sm:max-w-[44rem]'],
  ] as const)('has one width for size %s', async (size, width) => {
    await render(
      <DocDialog
        open
        onClose={() => undefined}
        size={size}
        kind='Sales invoice'
        title='Record payment'
        note='Creates a draft'
        primary={{ label: 'Record', onSelect: () => undefined }}
      >
        <input aria-label='Amount' />
      </DocDialog>,
    );
    const dialog = await screen.findByRole('dialog');
    expect(dialog.className).toContain(width);
    expect(within(dialog).getByText('Sales invoice')).toBeInTheDocument();
    expect(
      within(dialog).getByRole('heading', { name: 'Record payment' }),
    ).toBeInTheDocument();
    // One footer row: the note at the left, Cancel then the main button at the right.
    const foot = dialog.querySelector('[data-slot="doc-dialog-foot"]')!;
    expect(foot.textContent).toContain('Creates a draft');
    const buttons = within(foot as HTMLElement).getAllByRole('button');
    expect(buttons[0]).toHaveTextContent('Cancel');
    expect(buttons[buttons.length - 1]).toHaveTextContent('Record');
  });

  it('Enter in a field presses the main button; Esc closes', async () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();
    await render(
      <DocDialog
        open
        onClose={onClose}
        title='Record payment'
        primary={{ label: 'Record', onSelect }}
      >
        <input aria-label='Amount' />
      </DocDialog>,
    );
    const input = await screen.findByLabelText('Amount');
    input.focus();
    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledTimes(1);
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });
});
