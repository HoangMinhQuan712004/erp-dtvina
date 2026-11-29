// U11-P2: the flat report table leaves a column that has nothing to say in any row, and the ledger merge says a refusal in the
// viewer's words by its code.
import '@testing-library/jest-dom/vitest';
import { renderWithApp } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import { ReportTable } from '../../client/components/accounting-report/report-table.js';
import { mergeErrorText } from '../../client/pages/accounting/ledger-merge/model.js';
import packageMetadata from '../../package.json' with { type: 'json' };

interface Line {
  readonly id: string;
  readonly name: string;
  readonly note: string;
  readonly debit: number;
}

describe('ReportTable', () => {
  it('does not draw a column that is empty in every row', async () => {
    const rows: Line[] = [
      { id: 'a', name: 'Alpha', note: '', debit: 10 },
      { id: 'b', name: 'Beta', note: '', debit: 20 },
    ];
    renderWithApp(
      <ReportTable<Line>
        tableId='test.u11p2'
        rows={rows}
        rowKey={(row) => row.id}
        columns={[
          { key: 'name', header: 'Tên', title: true, cell: (row) => row.name },
          { key: 'note', header: 'Ghi chú', cell: (row) => row.note, empty: (row) => !row.note },
          { key: 'debit', header: 'Nợ', align: 'end', cell: (row) => row.debit },
        ]}
      />,
      { namespace: packageMetadata.name, namespaces: { [packageMetadata.name]: enUS } },
    );
    expect((await screen.findAllByText('Alpha')).length).toBeGreaterThan(0);
    expect(screen.queryAllByText('Ghi chú')).toHaveLength(0);
    expect(screen.queryAllByText('Nợ').length).toBeGreaterThan(0);
  });
});

describe('mergeErrorText', () => {
  const t = (key: string, options?: Record<string, unknown>) =>
    key === 'docs.errors.ACCOUNTING_MERGE_ROOT_TYPE' ? 'Khác loại gốc' : String(options?.defaultValue ?? key);

  it('translates a refusal by its code', () => {
    expect(mergeErrorText('ACCOUNTING_MERGE_ROOT_TYPE: Root types differ', t)).toBe('Khác loại gốc');
  });

  it('keeps the server text of a code that has no words yet', () => {
    expect(mergeErrorText('ACCOUNTING_NEW_ONE: Something happened', t)).toBe('Something happened');
  });

  it('shows a text with no code as it is', () => {
    expect(mergeErrorText('connection reset', t)).toBe('connection reset');
  });
});
