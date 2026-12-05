// The two defects of build 1 (.agents/rules/line-details.md): a card has no empty row holding only the arrow, and the
// panel's head is the line's own name (`rowTitle`), not "Dòng 1".
import { renderWithApp } from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { fireEvent, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';

import {
  DocLines,
  DocumentFrame,
  type DocDetail,
  type DocLineColumn,
} from '../../client/components/document-form/index.js';
import enUS from '../../client/locales/en-US.js';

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
        panelPlacement='side'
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
    expect(arrow.parentElement).toBe(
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
