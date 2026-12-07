// The two defects of build 1 (.agents/rules/line-details.md): a card has no empty row holding only the arrow, and the
// panel's head is the line's own name (`rowTitle`), not "Dòng 1".
import { renderWithApp } from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';

import {
  DocLines,
  DocumentFrame,
  type DocDetail,
  type DocLineColumn,
} from '../../client/components/document-form/index.js';
import enUS from '../../client/locales/en-US.js';
import { linkTitle } from '../../client/pages/accounting/line-title.js';

const namespace = '@nocobase/doc-line-title-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const render = (ui: ReactElement) =>
  renderWithApp(ui, { namespace, namespaces });

interface Row {
  readonly id: string;
  readonly number: string;
  readonly name: string;
}
const ROWS: readonly Row[] = [
  { id: 'a', number: '1121', name: 'Tiền gửi ngân hàng Vietcombank' },
];
const NO_AMOUNT: readonly DocLineColumn[] = [
  { key: 'name', header: 'Account', role: 'name' },
  { key: 'text', header: 'Note', role: 'text' },
];
const four: DocDetail[] = ['a', 'b', 'c', 'd'].map((key) => ({
  key,
  label: key,
  kind: 'info',
  value: 'x',
}));

const Table = ({ layout }: { readonly layout: 'card' | 'table' }) => (
  <DocumentFrame
    lines={
      <DocLines<Row>
        mode='view'
        layout={layout}
        rows={ROWS}
        columns={NO_AMOUNT}
        rowLabel={(_row, index) => `Line ${index + 1}`}
        rowTitle={(row) => `${row.number} ${row.name}`}
        renderCell={(row, column) => (column.key === 'name' ? row.name : 'n')}
        renderDetails={() => four}
      />
    }
    totals={<p>Totals</p>}
  />
);

describe('a line card and the head of its panel', () => {
  it('puts the arrow in the first row of a card that has no amount, and draws no bar of its own', async () => {
    await render(<Table layout='card' />);
    const card = document.querySelector<HTMLElement>('[data-doc-row="a"]')!;
    const arrow = card.querySelector('button[aria-expanded]')!;
    expect(arrow).not.toBeNull();
    // The arrow shares its row with the line's number; nothing is left in a row of its own under the figures.
    // (the arrow sits in its own box beside the number; the box and the name are children of the same row)
    expect(arrow.parentElement!.parentElement).toBe(
      card.querySelector('[data-doc-name]')!.parentElement,
    );
    expect(card.querySelector('.border-t.pt-2')).toBeNull();
  });

  it('opens the panel with the line name in its head, not "Row 1"', async () => {
    await render(<Table layout='table' />);
    fireEvent.click(screen.getByText('Tiền gửi ngân hàng Vietcombank'));
    const region = await screen.findByRole('region', { name: 'Row details 1' });
    expect(region.querySelector('header')).toHaveTextContent(
      '1121 Tiền gửi ngân hàng Vietcombank',
    );
  });
});

const withInput: DocDetail[] = [
  {
    key: 'cost',
    label: 'Cost centre',
    kind: 'edit',
    node: (
      <div data-invalid='true'>
        <input aria-label='Cost centre' aria-invalid />
      </div>
    ),
  },
];

describe('a refused save whose error is on a field only the panel holds', () => {
  const Errored = ({ cellInvalid }: { readonly cellInvalid?: boolean }) => (
    <DocumentFrame
      lines={
        <DocLines<Row>
          mode='edit'
          layout='table'
          rows={ROWS}
          columns={NO_AMOUNT}
          rowErrors={{ a: 'Cost centre: choose one.' }}
          renderCell={(row, column) =>
            column.key === 'name' ? (
              <input
                aria-label='Account'
                defaultValue={row.name}
                aria-invalid={cellInvalid ? true : undefined}
              />
            ) : (
              'n'
            )
          }
          renderDetails={() => withInput}
        />
      }
      totals={<p>Totals</p>}
    />
  );

  it('opens the line panel by itself, with the sentence and the red field', async () => {
    await render(<Errored />);
    const region = await screen.findByRole('region', { name: 'Row details 1' });
    expect(region).toHaveTextContent('Cost centre: choose one.');
    await waitFor(() =>
      expect(screen.getByLabelText('Cost centre')).toHaveFocus(),
    );
  });

  it('leaves an error that a cell of the table itself shows to that cell', async () => {
    await render(<Errored cellInvalid />);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('region')).toBeNull();
  });
});

describe('linkTitle: the name a line carries at the head of its panel', () => {
  const field = { type: 'catalog', catalog: 'account' } as never;
  const refs = {
    account: {
      a1: {
        code: 'a1',
        name: 'Tiền gửi ngân hàng Vietcombank',
        active: true,
        number: '1121',
      },
      a2: { code: 'a2', name: 'Phải thu', active: true, number: null },
    },
  };
  it('is the account number then its name, the name alone without a number, empty while unknown', () => {
    expect(linkTitle(field, 'a1', refs)).toBe(
      '1121 Tiền gửi ngân hàng Vietcombank',
    );
    expect(linkTitle(field, 'a2', refs)).toBe('Phải thu');
    expect(linkTitle(field, 'zz', refs)).toBe('');
    expect(linkTitle(field, '', refs)).toBe('');
  });
  it('is the text itself for a field that is not a link', () => {
    expect(linkTitle({ type: 'string' } as never, 'ABC-1', refs)).toBe('ABC-1');
  });
});
