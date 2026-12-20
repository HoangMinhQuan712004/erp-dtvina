// A phone card that is read puts its main figure at the end of the first line, beside the name, and does not repeat it below:
// the Thành tiền when the viewer may see money, else the quantity with its unit (owner 2026-12-20, stock entry at 390).
import { renderWithApp } from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';

import {
  DocLines,
  type DocLineColumn,
  type DocLineRow,
} from '../../client/components/document-form/doc-lines.js';
import enUS from '../../client/locales/en-US.js';
import packageMetadata from '../../package.json' with { type: 'json' };

interface Row extends DocLineRow {
  readonly values: Readonly<Record<string, string | null>>;
}

const columns: readonly DocLineColumn[] = [
  { key: 'name', header: 'Item', role: 'name' },
  { key: 'qty', header: 'Qty', role: 'quantity' },
  { key: 'uom', header: 'Unit', role: 'text' },
  { key: 'rate', header: 'Rate', role: 'rate' },
  { key: 'amount', header: 'Amount', role: 'amount' },
];

const show = (values: Row['values']): ReactElement =>
  (
    <DocLines<Row>
      mode='view'
      layout='card'
      rows={[{ id: 'r1', values }]}
      columns={columns}
      renderCell={(row, column) =>
        row.values[column.key] == null ? null : (
          <span>{row.values[column.key]}</span>
        )
      }
      rowLabel={(row) => row.values.name ?? ''}
    />
  );

const render = (ui: ReactElement) =>
  renderWithApp(ui, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
  });

describe('the main figure of a read card', () => {
  it('is the amount, beside the name, and not repeated in the facts', async () => {
    await render(
      show({
        name: 'Desk',
        qty: '50',
        uom: 'Piece',
        rate: '800',
        amount: '40,000',
      }),
    );
    const main = await screen.findByText('40,000');
    expect(main.closest('[data-card-main]')).not.toBeNull();
    expect(screen.getAllByText('40,000')).toHaveLength(1);
    const facts = document.querySelector('[data-slot="doc-card-facts"]');
    expect(facts).not.toBeNull();
    expect(within(facts as HTMLElement).getByText('Qty')).toBeInTheDocument();
  });

  it('is the quantity with its unit when the viewer sees no amount', async () => {
    await render(
      show({ name: 'Desk', qty: '50', uom: 'Piece', rate: null, amount: null }),
    );
    const main = (await screen.findByText('50')).closest('[data-card-main]');
    expect(main).not.toBeNull();
    expect(main).toHaveTextContent('50');
    expect(main).toHaveTextContent('Piece');
    // Neither the quantity nor the unit has a line of its own below.
    expect(screen.queryByText('Qty')).toBeNull();
    expect(screen.queryByText('Unit')).toBeNull();
  });

  it('has room of its own and never wraps, so a long name wraps and never touches it', async () => {
    await render(
      show({
        name: 'Keo silicon trung tính 300 ml aa9b6 loại đặc biệt cho mặt kính',
        qty: '20',
        uom: 'Piece',
        rate: '90',
        amount: '1,800,000',
      }),
    );
    const main = (await screen.findByText('1,800,000')).closest('[data-card-main]');
    expect(main).not.toBeNull();
    // 12px (`pl-3`) before it, and one line.
    expect(main).toHaveClass('pl-3', 'whitespace-nowrap', 'shrink-0');
    const name = document.querySelector('[data-doc-name]');
    expect(name).toHaveClass('min-w-0', 'flex-1');
  });

  it('is given by the screen beside its own body (cardBody and cardMain)', async () => {
    await render(
      <DocLines<Row>
        mode='view'
        layout='card'
        rows={[{ id: 'r1', values: { name: 'Desk' } }]}
        columns={columns}
        renderCell={(row, column) => <span>{row.values[column.key]}</span>}
        rowLabel={() => 'Desk'}
        cardBody={() => <p>own body</p>}
        cardMain={() => '3,600,000'}
      />,
    );
    const main = (await screen.findByText('3,600,000')).closest('[data-card-main]');
    expect(main).not.toBeNull();
    expect(screen.getByText('own body')).toBeInTheDocument();
  });
});

describe('the first row of a card being edited', () => {
  it('shows "1.", the name, and the cardMainKey figure at the end, not repeated below', async () => {
    await render(
      <DocLines<Row>
        mode='edit'
        layout='card'
        rows={[{ id: 'r1', values: { name: 'Drill', qty: '+1', rate: '100' } }]}
        columns={columns}
        cardMainKey='qty'
        renderCell={(row, column) =>
          row.values[column.key] == null ? null : (
            <span>{row.values[column.key]}</span>
          )
        }
        rowLabel={(row) => row.values.name ?? ''}
      />,
    );
    const card = document.querySelector('[data-doc-row="r1"]') as HTMLElement;
    expect(within(card).getByText('1.')).toBeInTheDocument();
    const main = card.querySelector('[data-card-main]') as HTMLElement;
    expect(main).toHaveTextContent('+1');
    expect(within(card).getAllByText('+1')).toHaveLength(1);
  });
});
