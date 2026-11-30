// U-B17: the finance book filter of the reports (ERPNext `finance_book` and `include_default_book_entries`): what the URL says, what
// the request carries, and the rows of the Filter panel (the book, the default-book switch; nothing while the catalog has no book).
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import {
  financeBookQuery,
  NO_FINANCE_BOOK,
  readFinanceBook,
  useFinanceBookFilters,
  writeFinanceBook,
  type FinanceBookFilters,
} from '../../client/pages/accounting/reports/finance-book-filters.js';
import packageMetadata from '../../package.json' with { type: 'json' };

describe('the finance book of a report URL and request', () => {
  it('starts with no book and the default-book entries on', () => {
    expect(readFinanceBook(new URLSearchParams(''))).toEqual(NO_FINANCE_BOOK);
  });

  it('reads the book and the switch turned off', () => {
    expect(
      readFinanceBook(
        new URLSearchParams('financeBook=b1&includeDefaultBookEntries=0'),
      ),
    ).toEqual({ financeBook: 'b1', includeDefaultBookEntries: false });
  });

  it('sends nothing without a book, the book alone while the switch is on, and the switch only when it is off', () => {
    expect(financeBookQuery(NO_FINANCE_BOOK)).toEqual({});
    expect(
      financeBookQuery({ financeBook: 'b1', includeDefaultBookEntries: true }),
    ).toEqual({ financeBook: 'b1' });
    expect(
      financeBookQuery({ financeBook: 'b1', includeDefaultBookEntries: false }),
    ).toEqual({ financeBook: 'b1', includeDefaultBookEntries: 'false' });
    // A switch means nothing without a book.
    expect(
      financeBookQuery({ financeBook: '', includeDefaultBookEntries: false }),
    ).toEqual({});
  });

  it('writes the book, and drops the switch with it when the book is cleared', () => {
    const params = new URLSearchParams('financeBook=b1&includeDefaultBookEntries=0');
    writeFinanceBook(params, { financeBook: '' });
    expect(params.toString()).toBe('');
    writeFinanceBook(params, { financeBook: 'b2' });
    writeFinanceBook(params, { includeDefaultBookEntries: false });
    expect(params.get('financeBook')).toBe('b2');
    expect(params.get('includeDefaultBookEntries')).toBe('0');
    writeFinanceBook(params, { includeDefaultBookEntries: true });
    expect(params.has('includeDefaultBookEntries')).toBe(false);
  });
});

function Rows({
  filters,
  error,
  withSwitch,
}: {
  readonly filters: FinanceBookFilters;
  readonly error?: string;
  readonly withSwitch?: boolean;
}): ReactElement {
  const rows = useFinanceBookFilters(filters, () => undefined, error, withSwitch);
  return (
    <ul>
      {rows.map((row) => (
        <li key={row.key} data-filter={row.key} data-on={String(row.on)}>
          <span data-slot='hint'>{row.hint}</span>
          {row.control}
        </li>
      ))}
    </ul>
  );
}

const mount = (ui: ReactElement, books: readonly string[]) =>
  renderWithApp(ui, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(({ path }) =>
      path.startsWith('documents/financeBook/records')
        ? { data: { items: books.map((name) => ({ id: `id-${name}`, name })) } }
        : new Response(null, { status: 404 }),
    ),
  });

describe('the finance book rows of the Filter panel', () => {
  it('draw nothing while the catalog has no book', async () => {
    await mount(<Rows filters={NO_FINANCE_BOOK} />, []);
    await waitFor(() => expect(document.querySelector('ul')).not.toBeNull());
    expect(document.querySelectorAll('[data-filter]')).toHaveLength(0);
  });

  it('draw the book and the default-book switch once a book exists, and say the server’s refusal at the book', async () => {
    await mount(
      <Rows
        filters={{ financeBook: 'id-IFRS', includeDefaultBookEntries: true }}
        error='Choose a book or turn the default entries off.'
      />,
      ['IFRS'],
    );
    await waitFor(() =>
      expect(document.querySelector('[data-filter="financeBook"]')).not.toBeNull(),
    );
    expect(
      document.querySelector('[data-filter="financeBook"]')!.getAttribute('data-on'),
    ).toBe('true');
    expect(
      document.querySelector('[data-filter="financeBook"] [data-slot="hint"]')!
        .textContent,
    ).toContain('turn the default entries off');
    expect(
      document.querySelector('[data-filter="includeDefaultBookEntries"]'),
    ).not.toBeNull();
    // The switch is a chip only when it is off.
    expect(
      document
        .querySelector('[data-filter="includeDefaultBookEntries"]')!
        .getAttribute('data-on'),
    ).toBe('false');
    // The book's id is never drawn, not even while the catalog is still being read: its name comes in its place.
    await waitFor(() => expect(screen.getAllByText('IFRS').length).toBeGreaterThan(0));
    expect(screen.queryByText(/id-IFRS/u)).toBeNull();
  });

  it('leave the switch out for the reports that read one book only', async () => {
    await mount(
      <Rows
        filters={{ financeBook: 'id-IFRS', includeDefaultBookEntries: true }}
        withSwitch={false}
      />,
      ['IFRS'],
    );
    await waitFor(() =>
      expect(document.querySelector('[data-filter="financeBook"]')).not.toBeNull(),
    );
    expect(
      document.querySelector('[data-filter="includeDefaultBookEntries"]'),
    ).toBeNull();
  });
});
