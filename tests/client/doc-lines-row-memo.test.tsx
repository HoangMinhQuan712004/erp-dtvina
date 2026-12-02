// DocLines draws only the rows that changed when the host lists what its cells read (`cellDeps`): adding a line to a 20-line
// voucher redrew all 20 (72 to 176 ms a click on the build, 328 to 656 ms at CPU x4, docs/design/perf-client.md section 11).
import { renderWithApp } from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { act, screen } from '@testing-library/react';
import { useEffect, useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  DocLines,
  type DocLineColumn,
  type DocLineRow,
} from '../../client/components/document-form/doc-lines.js';
import enUS from '../../client/locales/en-US.js';
import packageMetadata from '../../package.json' with { type: 'json' };

interface Row extends DocLineRow {
  readonly values: Readonly<Record<string, string>>;
}

const columns: readonly DocLineColumn[] = [
  { key: 'name', header: 'Name', role: 'name' },
  { key: 'amount', header: 'Amount', role: 'amount' },
];

const rowsOf = (count: number): Row[] =>
  Array.from({ length: count }, (_, at) => ({
    id: `r${at}`,
    values: { name: `Line ${at}`, amount: String(at) },
  }));

const show = (ui: ReactElement) =>
  renderWithApp(ui, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
  });

class Handle {
  setRows: (next: (rows: Row[]) => Row[]) => void = () => undefined;
  setDeps: (next: string) => void = () => undefined;
  ready(own: Pick<Handle, 'setRows' | 'setDeps'>): void {
    this.setRows = own.setRows;
    this.setDeps = own.setDeps;
  }
}

function Host({
  count,
  memo,
  drawn,
  handle,
  onRemove,
}: {
  readonly count: number;
  readonly memo: boolean;
  readonly drawn: (id: string) => void;
  readonly handle: Handle;
  readonly onRemove?: (id: string, rows: readonly Row[]) => void;
}): ReactElement {
  const [rows, setRows] = useState(() => rowsOf(count));
  const [language, setLanguage] = useState('vi');
  useEffect(() => {
    handle.ready({ setRows, setDeps: setLanguage });
  }, [handle]);
  return (
    <DocLines<Row>
      mode='edit'
      layout='table'
      // The host rebuilds the row objects on every render, as the journal does (`{ ...row, id: row.key }`).
      rows={rows.map((row) => ({ ...row }))}
      columns={columns}
      cellDeps={memo ? [language] : undefined}
      renderCell={(row, column) => {
        if (column.key === 'name') drawn(row.id);
        return `${language}:${row.values[column.key]}`;
      }}
      onAdd={() => undefined}
      onRemove={(row) => onRemove?.(row.id, rows)}
      rowLabel={(row) => row.values.name}
    />
  );
}

describe('DocLines draws only the rows that changed', () => {
  it('adding a line draws the new one alone', async () => {
    const drawn = vi.fn();
    const handle = new Handle();
    await show(<Host count={20} memo drawn={drawn} handle={handle} />);
    expect(drawn).toHaveBeenCalledTimes(20);
    drawn.mockClear();
    act(() =>
      handle.setRows((rows) => [
        ...rows,
        { id: 'new', values: { name: 'New', amount: '9' } },
      ]),
    );
    expect(drawn.mock.calls.map(([id]) => id)).toEqual(['new']);
    expect(screen.getByText('vi:Line 3')).toBeInTheDocument();
    expect(screen.getByText('vi:New')).toBeInTheDocument();
  });

  it('changing one row draws that row alone, and the text follows', async () => {
    const drawn = vi.fn();
    const handle = new Handle();
    await show(<Host count={20} memo drawn={drawn} handle={handle} />);
    drawn.mockClear();
    act(() =>
      handle.setRows((rows) =>
        rows.map((row) =>
          row.id === 'r5'
            ? { ...row, values: { ...row.values, name: 'Changed' } }
            : row,
        ),
      ),
    );
    expect(drawn.mock.calls.map(([id]) => id)).toEqual(['r5']);
    expect(screen.getByText('vi:Changed')).toBeInTheDocument();
  });

  it('a change of what the cells read draws every row again', async () => {
    const drawn = vi.fn();
    const handle = new Handle();
    await show(<Host count={5} memo drawn={drawn} handle={handle} />);
    drawn.mockClear();
    act(() => handle.setDeps('en'));
    expect(drawn).toHaveBeenCalledTimes(5);
    expect(screen.getByText('en:Line 2')).toBeInTheDocument();
  });

  it('without the list every row is drawn on every render, as before', async () => {
    const drawn = vi.fn();
    const handle = new Handle();
    await show(<Host count={5} memo={false} drawn={drawn} handle={handle} />);
    drawn.mockClear();
    act(() =>
      handle.setRows((rows) => [
        ...rows,
        { id: 'new', values: { name: 'New', amount: '9' } },
      ]),
    );
    expect(drawn).toHaveBeenCalledTimes(6);
  });

  it('a row that was not drawn again removes with the newest handler', async () => {
    const drawn = vi.fn();
    const handle = new Handle();
    const removed = vi.fn();
    await show(
      <Host count={3} memo drawn={drawn} handle={handle} onRemove={removed} />,
    );
    act(() =>
      handle.setRows((rows) => [
        ...rows,
        { id: 'new', values: { name: 'New', amount: '9' } },
      ]),
    );
    act(() =>
      document
        .querySelector<HTMLElement>('[data-doc-row="r0"] button')!
        .click(),
    );
    expect(removed).toHaveBeenCalledTimes(1);
    // The handler is the one of the last render: it sees all four rows, not the three of the row's own drawing.
    expect(removed.mock.calls[0][1]).toHaveLength(4);
  });
});
