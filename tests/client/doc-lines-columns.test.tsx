// A line table's columns can be dragged and arranged, and what a person set is kept like a list's (owner 2026-12-06:
// ERPNext's grid saves a column's width and which columns show, per person). Held here: the arrangement rules, a required
// column that never hides, a hidden column whose cell stays reachable in the panel, the edge that resizes by key.
import { renderWithApp } from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { fireEvent, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';

import {
  arrangeLineColumns,
  clampLineWidth,
  DocLines,
  isRequiredColumn,
  lineSettingsOf,
  lineTableId,
  MAX_LINE_COLUMN_PX,
  MIN_LINE_COLUMN_PX,
  MIN_NAME_COLUMN_PX,
  type DocLineColumn,
} from '../../client/components/document-form/index.js';
import { trackOf } from '../../client/components/document-form/doc-lines-track.js';
import enUS from '../../client/locales/en-US.js';

const namespace = '@nocobase/doc-lines-columns-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const render = (ui: ReactElement) =>
  renderWithApp(ui, { namespace, namespaces });

const COLUMNS: readonly DocLineColumn[] = [
  { key: 'item', header: 'Item', role: 'name' },
  { key: 'qty', header: 'Qty', role: 'quantity', required: true },
  { key: 'rate', header: 'Rate', role: 'rate' },
  { key: 'amount', header: 'Amount', role: 'amount' },
];

describe('arranging the columns', () => {
  it('keeps the code order and sizes when nothing was saved', () => {
    const view = arrangeLineColumns(COLUMNS, null);
    expect(view.shown.map((column) => column.key)).toEqual([
      'item',
      'qty',
      'rate',
      'amount',
    ]);
    expect(view.hidden).toHaveLength(0);
    expect(view.widths).toEqual({});
  });

  it('applies a saved order, width and hidden column', () => {
    const view = arrangeLineColumns(COLUMNS, {
      order: ['item', 'amount', 'qty', 'rate'],
      widths: { rate: 200 },
      hidden: ['rate'],
    });
    expect(view.shown.map((column) => column.key)).toEqual([
      'item',
      'amount',
      'qty',
    ]);
    expect(view.hidden.map((column) => column.key)).toEqual(['rate']);
    expect(view.widths.rate).toBe(200);
  });

  it('never hides the name or a required column, whatever was saved', () => {
    expect(isRequiredColumn(COLUMNS[0])).toBe(true);
    expect(isRequiredColumn(COLUMNS[1])).toBe(true);
    expect(isRequiredColumn(COLUMNS[2])).toBe(false);
    const view = arrangeLineColumns(COLUMNS, {
      hidden: ['item', 'qty', 'rate'],
    });
    expect(view.shown.map((column) => column.key)).toEqual([
      'item',
      'qty',
      'amount',
    ]);
  });

  it('clamps a width: the name keeps room to read, none is wider than the maximum', () => {
    expect(clampLineWidth(COLUMNS[0], 10)).toBe(MIN_NAME_COLUMN_PX);
    expect(clampLineWidth(COLUMNS[2], 10)).toBe(MIN_LINE_COLUMN_PX);
    expect(clampLineWidth(COLUMNS[2], 99999)).toBe(MAX_LINE_COLUMN_PX);
  });

  it('stores only what differs, and nothing for "back to default"', () => {
    const view = arrangeLineColumns(COLUMNS, null);
    expect(lineSettingsOf(COLUMNS, view.resolved)).toBeNull();
    const next = lineSettingsOf(COLUMNS, {
      ...view.resolved,
      widths: { rate: 180 },
      hidden: new Set(['amount']),
      pinned: new Set(['item']),
    });
    expect(next).toEqual({
      widths: { rate: 180 },
      hidden: ['amount'],
      pinned: ['item'],
    });
  });

  it('pins a default-pinned column until the person arranges the table, and stores an unpinning', () => {
    const pinnedFirst: readonly DocLineColumn[] = [
      { ...COLUMNS[0]!, defaultPinned: true },
      ...COLUMNS.slice(1),
    ];
    const view = arrangeLineColumns(pinnedFirst, null);
    expect([...view.resolved.pinned]).toEqual(['item']);
    expect(lineSettingsOf(pinnedFirst, view.resolved)).toBeNull();
    const unpinned = lineSettingsOf(pinnedFirst, {
      ...view.resolved,
      pinned: new Set(),
    });
    expect(unpinned).toEqual({ pinned: [] });
    expect([
      ...arrangeLineColumns(pinnedFirst, unpinned).resolved.pinned,
    ]).toEqual([]);
  });

  it('makes a valid table id from the column keys, or takes the one given', () => {
    expect(lineTableId(COLUMNS)).toBe('lines.item-qty-rate-amount');
    expect(lineTableId(COLUMNS, 'invoice/items')).toBe('invoice_items');
    expect(lineTableId(COLUMNS)).toMatch(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/u);
  });
});

describe('a line table with arrangeable columns', () => {
  const draw = async () =>
    render(
      <DocLines<{ readonly id: string }>
        mode='edit'
        layout='table'
        tableId='test.columns'
        rows={[{ id: 'a' }]}
        columns={COLUMNS}
        renderCell={(_row, column) => `cell-${column.key}`}
        onRemove={() => undefined}
      />,
    );

  it('has an edge to drag on every column and a button for the column settings', async () => {
    await draw();
    expect(document.querySelectorAll('[data-doc-resize]')).toHaveLength(
      COLUMNS.length,
    );
    expect(document.querySelector('[data-doc-columns]')).not.toBeNull();
  });

  it('opens the column settings, where the name and a required column cannot be unchecked', async () => {
    await draw();
    fireEvent.click(document.querySelector('[data-doc-columns]')!);
    const boxes = await screen.findAllByRole('checkbox');
    // Two per column (show, pin); the item and the required quantity cannot be unchecked, the rest can.
    expect(boxes).toHaveLength(COLUMNS.length * 2);
    expect(
      boxes.filter((box) => box.hasAttribute('data-disabled')),
    ).toHaveLength(2);
    // The box is the list's: every column can be pinned.
    expect(screen.getAllByText('Pin')).toHaveLength(COLUMNS.length);
  });

  it('resizes by the arrow keys on a focused edge', async () => {
    await draw();
    const edge = document.querySelectorAll<HTMLElement>('[data-doc-resize]')[2];
    edge.focus();
    fireEvent.keyDown(edge, { key: 'ArrowRight' });
    // jsdom has no layout: the header measures 0, so the width clamps to the minimum and is stored as a px track.
    const table = document.querySelector<HTMLElement>(
      '[data-slot="doc-lines-grid"]',
    );
    expect(table?.style.gridTemplateColumns).toContain(
      `${MIN_LINE_COLUMN_PX}px`,
    );
  });
});

describe('the first column is the name column', () => {
  it('raises a first text column to the name floor (13rem), a later one only to the text floor (11rem)', () => {
    const text: DocLineColumn = {
      key: 'd',
      header: 'D',
      role: 'text',
      width: 'minmax(9rem,1fr)',
    };
    // The first text column is the name column: floor 13rem and weight 3fr; a later one keeps the width the page declared.
    expect(trackOf(text, true)).toBe('minmax(13rem,3fr)');
    expect(trackOf(text, false)).toBe('minmax(9rem,1fr)');
    const fixed: DocLineColumn = {
      key: 'd',
      header: 'D',
      role: 'text',
      width: '10rem',
    };
    expect(trackOf(fixed, true)).toBe('minmax(13rem,1fr)');
  });
});
