// How a table line shows what its columns do not (client/components/document-form/doc-line-details.tsx,
// .agents/rules/line-details.md): a sub-line, the detail panel in the frame's right column, a sheet; never a strip.
import { renderWithApp } from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  DocField,
  DocLines,
  DocumentFrame,
  planDetails,
  type DocDetail,
  type DocLineColumn,
} from '../../client/components/document-form/index.js';
import enUS from '../../client/locales/en-US.js';

const namespace = '@nocobase/doc-line-details-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const render = (ui: ReactElement) =>
  renderWithApp(ui, { namespace, namespaces });

const info = (key: string, value: string): DocDetail => ({
  key,
  label: key,
  kind: 'info',
  value,
});
const edit = (key: string): DocDetail => ({
  key,
  label: key,
  kind: 'edit',
  node: (
    <DocField label={key} htmlFor={`f-${key}`}>
      <input id={`f-${key}`} aria-label={key} />
    </DocField>
  ),
});

describe('planDetails: which way a line shows its details', () => {
  it('shows nothing for no details, or for texts that are all empty', () => {
    expect(planDetails(null).panel).toBe(false);
    const plan = planDetails([info('a', ''), info('b', '')]);
    expect(plan.panel).toBe(false);
    expect(plan.sub).toHaveLength(0);
  });

  it('puts 1 to 3 texts in a sub-line and no panel', () => {
    for (const count of [1, 2, 3]) {
      const plan = planDetails(
        Array.from({ length: count }, (_, at) => info(`k${at}`, 'x')),
      );
      expect(plan.sub).toHaveLength(count);
      expect(plan.panel).toBe(false);
    }
  });

  it('opens a read-only panel from 4 texts, with no sub-line', () => {
    const plan = planDetails(['a', 'b', 'c', 'd'].map((key) => info(key, 'x')));
    expect(plan.panel).toBe(true);
    expect(plan.sub).toHaveLength(0);
    expect(plan.info).toHaveLength(4);
    expect(plan.groups).toHaveLength(0);
  });

  it('opens the panel for any input, and keeps up to 3 texts as the sub-line', () => {
    const plan = planDetails([edit('cc'), info('against', '33882')]);
    expect(plan.panel).toBe(true);
    expect(plan.groups).toHaveLength(1);
    expect(plan.sub.map((item) => item.key)).toEqual(['against']);
  });

  it('keeps edit groups apart from after-approval ones and by their title', () => {
    const plan = planDetails([
      { ...edit('a'), group: 'Tax' },
      { ...edit('b'), group: 'Tax' },
      { ...edit('c'), group: 'Asset' },
      { ...edit('d'), kind: 'afterSubmit' },
    ]);
    expect(
      plan.groups.map((group) => [group.title, group.items.length]),
    ).toEqual([
      ['Tax', 2],
      ['Asset', 1],
      [null, 1],
    ]);
    expect(plan.groups[2]?.kind).toBe('afterSubmit');
  });

  it('shows a text named twice once', () => {
    const plan = planDetails([info('a', 'x'), info('a', 'x'), info('b', 'y')]);
    expect(plan.sub.map((item) => item.key)).toEqual(['a', 'b']);
  });

  it('counts a job error as a panel and notes a changed cell', () => {
    expect(
      planDetails([{ key: 'e', label: '', kind: 'error', value: 'boom' }])
        .panel,
    ).toBe(true);
    expect(planDetails([{ ...edit('a'), changed: true }]).changed).toBe(true);
  });
});

interface Row {
  readonly id: string;
  readonly name: string;
}
const COLUMNS: readonly DocLineColumn[] = [
  { key: 'name', header: 'Account', role: 'name' },
  { key: 'amount', header: 'Amount', role: 'amount' },
];
const ROWS: readonly Row[] = [
  { id: 'a', name: 'Bank' },
  { id: 'b', name: 'Temp' },
  { id: 'c', name: 'Cash' },
];

function Table({
  detailsOf,
  placement = 'side',
  controlled,
  errors,
  onDiscard,
  locked,
  counter,
}: {
  readonly detailsOf: (row: Row) => readonly DocDetail[] | null;
  readonly placement?: 'side' | 'sheet';
  readonly controlled?: string | null;
  readonly errors?: Record<string, string>;
  readonly onDiscard?: (row: Row) => void;
  readonly locked?: boolean;
  readonly counter?: (id: string) => void;
}): ReactElement {
  const [open, setOpen] = useState<string | null>(controlled ?? null);
  return (
    <DocumentFrame
      lines={
        <DocLines<Row>
          mode='view'
          layout='table'
          panelPlacement={placement}
          rows={ROWS}
          columns={COLUMNS}
          rowLabel={(row) => row.name}
          renderCell={(row, column) => {
            if (column.key === 'name') counter?.(row.id);
            return column.key === 'name' ? row.name : '1.000';
          }}
          cellDeps={[]}
          renderDetails={(row) => detailsOf(row)}
          openRowId={open}
          onOpenRowChange={setOpen}
          rowErrors={errors}
          onDiscardRow={onDiscard}
          detailsLocked={locked}
        />
      }
      totals={<p>Totals</p>}
    />
  );
}

const draftDetails = (row: Row): DocDetail[] | null =>
  row.id === 'c'
    ? null
    : [edit(`cost-${row.id}`), info('against', `Acc ${row.id}`)];

describe('DocLines details', () => {
  it('shows a sub-line, no button and no click target for a line whose details are 1 to 3 texts', async () => {
    await render(
      <Table detailsOf={() => [info('Against', '33882 Temp account')]} />,
    );
    expect(screen.getAllByText('Against: 33882 Temp account')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: /row details/i })).toBeNull();
    fireEvent.click(screen.getByText('Bank'));
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('gives a line with nothing no button and opens nothing on a click', async () => {
    await render(<Table detailsOf={draftDetails} />);
    // Rows a and b have a panel (a number button each); row c has nothing.
    expect(
      document.querySelectorAll('[data-doc-row] [data-doc-select]'),
    ).toHaveLength(2);
    fireEvent.click(screen.getByText('Cash'));
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('opens the panel in the right column on a click, and moves it to another line without drawing the others again', async () => {
    const drawn = vi.fn();
    await render(<Table detailsOf={draftDetails} counter={drawn} />);
    fireEvent.click(screen.getByText('Bank'));
    const region = await screen.findByRole('region', { name: 'Row details 1' });
    expect(region).toHaveTextContent('Row 1 of 3');
    expect(region.closest('[data-slot="doc-detail-slot"]')).not.toBeNull();
    expect(within(region).getByLabelText('cost-a')).toBeInTheDocument();
    expect(document.querySelector('[data-doc-row="a"]')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    const before = drawn.mock.calls.filter(([id]) => id === 'c').length;
    fireEvent.click(screen.getByText('Temp'));
    const next = await screen.findByRole('region', { name: 'Row details 2' });
    expect(within(next).getByLabelText('cost-b')).toBeInTheDocument();
    expect(screen.getAllByRole('region')).toHaveLength(1);
    // The line that has nothing was not drawn again by the move.
    expect(drawn.mock.calls.filter(([id]) => id === 'c').length).toBe(before);
  });

  it('moves with the arrow keys on a line number, opens with Enter and closes with Escape back to the line', async () => {
    await render(<Table detailsOf={draftDetails} />);
    const first = document.querySelector<HTMLElement>(
      '[data-doc-row="a"] [data-doc-select]',
    )!;
    first.focus();
    fireEvent.keyDown(first, { key: 'Enter' });
    const region = await screen.findByRole('region', { name: 'Row details 1' });
    await waitFor(() =>
      expect(within(region).getByLabelText('cost-a')).toHaveFocus(),
    );
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    await screen.findByRole('region', { name: 'Row details 2' });
    const second = document.querySelector<HTMLElement>(
      '[data-doc-row="b"] [data-doc-select]',
    )!;
    expect(second).toHaveFocus();
    // Row c has no panel: the arrow stops at b.
    fireEvent.keyDown(second, { key: 'ArrowDown' });
    expect(screen.getByRole('region', { name: 'Row details 2' })).toBeVisible();
    fireEvent.keyDown(screen.getByLabelText('cost-b'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('region')).toBeNull());
    expect(second).toHaveFocus();
  });

  it('toggles the panel with Ctrl Enter from a cell', async () => {
    await render(<Table detailsOf={draftDetails} />);
    const cell = screen.getByText('Bank');
    fireEvent.keyDown(cell, { key: 'Enter', ctrlKey: true });
    await screen.findByRole('region', { name: 'Row details 1' });
    fireEvent.keyDown(cell, { key: 'Enter', ctrlKey: true });
    await waitFor(() => expect(screen.queryByRole('region')).toBeNull());
  });

  it('shows a person who may not edit every field as text, with the one line that says why', async () => {
    const texts = ['a', 'b', 'c', 'd'].map((key) => info(key, `value ${key}`));
    await render(<Table detailsOf={() => texts} locked controlled='a' />);
    const region = await screen.findByRole('region', { name: 'Row details 1' });
    expect(within(region).getByText('value a')).toBeInTheDocument();
    expect(within(region).queryByRole('textbox')).toBeNull();
    expect(within(region).queryByRole('combobox')).toBeNull();
    expect(
      within(region).getByText('The document is approved, you cannot edit it'),
    ).toBeInTheDocument();
  });

  it('opens the line a server error is on and shows the sentence at the top of the panel', async () => {
    await render(
      <Table
        detailsOf={draftDetails}
        controlled='b'
        errors={{ b: 'Dimension is required' }}
      />,
    );
    const region = await screen.findByRole('region', { name: 'Row details 2' });
    expect(within(region).getByRole('alert')).toHaveTextContent(
      'Dimension is required',
    );
  });

  it('marks a changed line and asks before closing it, dropping the edits when asked', async () => {
    const onDiscard = vi.fn();
    await render(
      <Table
        detailsOf={(row) =>
          row.id === 'a'
            ? [{ ...edit('cc'), kind: 'afterSubmit', changed: true }]
            : null
        }
        controlled='a'
        onDiscard={onDiscard}
      />,
    );
    const region = await screen.findByRole('region', { name: 'Row details 1' });
    expect(screen.getAllByText('Edited').length).toBeGreaterThan(0);
    expect(
      within(region).getByText('Editable after approval'),
    ).toBeInTheDocument();
    fireEvent.keyDown(within(region).getByLabelText('cc'), { key: 'Escape' });
    fireEvent.click(
      await screen.findByRole('button', { name: 'Discard edits' }),
    );
    expect(onDiscard).toHaveBeenCalledTimes(1);
    expect(onDiscard.mock.calls[0]?.[0]).toMatchObject({ id: 'a' });
    await waitFor(() => expect(screen.queryByRole('region')).toBeNull());
  });

  it('shows a job failure as one red line with "See all" that opens the whole text', async () => {
    await render(
      <Table
        detailsOf={(row) =>
          row.id === 'a'
            ? [
                {
                  key: 'e',
                  label: '',
                  kind: 'error',
                  value: 'First line\nTraceback second line',
                },
              ]
            : null
        }
      />,
    );
    expect(screen.getByText('First line')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'See all' }));
    const region = await screen.findByRole('region', { name: 'Row details 1' });
    expect(region).toHaveTextContent('Traceback second line');
  });

  it('draws the panel as a sheet when the table has no frame slot to put it in', async () => {
    await render(<Table detailsOf={draftDetails} placement='sheet' />);
    fireEvent.click(screen.getByText('Bank'));
    const region = await screen.findByRole('region', { name: 'Row details 1' });
    expect(region.closest('[data-slot="sheet-content"]')).not.toBeNull();
    expect(
      within(region).getByRole('button', { name: 'Done' }),
    ).toBeInTheDocument();
  });
});
