// R2-D step 0 (docs/design/accounting-ui.md "Làm lại 3"): a card of the document frame puts a `pair` of cells (Nợ and Có) on one row and
// leaves no empty label for a cell that has nothing; no view prints a raw true or false.
import { renderWithApp } from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  DocLines,
  type DocLineColumn,
} from '../../client/components/document-form/index.js';
import enUS from '../../client/locales/en-US.js';
import { readValue } from '../../client/pages/accounting/payments/read-value.js';

const namespace = '@nocobase/r2d-step0-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};

interface Row {
  readonly id: string;
}
const COLUMNS: readonly DocLineColumn[] = [
  { key: 'account', header: 'Account', role: 'name' },
  { key: 'party', header: 'Party', role: 'text', card: 'full' },
  { key: 'debit', header: 'Debit', role: 'rate', card: 'pair' },
  { key: 'credit', header: 'Credit', role: 'rate', card: 'pair' },
];

const lines = (partyOnFirst: boolean) =>
  renderWithApp(
    <DocLines<Row>
      mode='edit'
      layout='card'
      rows={[{ id: 'a' }, { id: 'b' }]}
      columns={COLUMNS}
      renderCell={(row, column) =>
        column.key === 'party' && !(partyOnFirst && row.id === 'a')
          ? null
          : `${column.key}-${row.id}`
      }
      addLabel='Add'
      onAdd={() => undefined}
      onRemove={() => undefined}
    />,
    { namespace, namespaces },
  );

describe('a card of the document frame', () => {
  it('puts Debit and Credit side by side (one row, both may grow) and gives a party its own row', async () => {
    await lines(true);
    const cells = [
      ...document.querySelectorAll<HTMLElement>(
        '[data-doc-row="a"] [data-doc-cell][data-card-role]',
      ),
    ];
    const byRole = (text: string) =>
      cells.find((cell) => cell.textContent?.includes(text))!;
    expect(byRole('debit-a').className).toMatch(/basis-\[9rem\]/u);
    expect(byRole('credit-a').className).toMatch(/basis-\[9rem\]/u);
    expect(byRole('debit-a').className).toMatch(/\bgrow\b/u);
    expect(byRole('party-a').className).toMatch(/basis-full/u);
  });

  it('leaves out the cell of a party that the account does not take, label and all', async () => {
    await lines(true);
    const second = document.querySelector('[data-doc-row="b"]')!;
    expect(second.textContent).not.toContain('Party');
    expect(second.textContent).toContain('Debit');
    expect(document.querySelector('[data-doc-row="a"]')!.textContent).toContain(
      'Party',
    );
  });
});

describe('what a view reads for a switch', () => {
  const t = (key: string) => (key === 'dataTable.filter.yes' ? 'Yes' : key);
  const field = (type: 'boolean' | 'string') =>
    ({ name: 'isOpening', type, title: 'x' }) as never;

  it('is nothing for an off switch and "Yes" for an on one, whatever the field type says', () => {
    expect(readValue(field('boolean'), 'false', undefined, t)).toBe('');
    expect(readValue(field('boolean'), 'true', undefined, t)).toBe('Yes');
    expect(readValue(field('string'), 'false', undefined, t)).toBe('');
    expect(readValue(undefined, 'true', undefined, t)).toBe('Yes');
    expect(readValue(field('string'), 'Rent', undefined, t)).toBe('Rent');
  });
});

describe('the kind picker', () => {
  it('is one select of every kind in the one row of the band, no strip of its own (rule 37)', async () => {
    const { JournalFields } =
      await import('../../client/pages/accounting/journal/form.js');
    const [{ draftOf }, journal] = await Promise.all([
      import('../../client/pages/catalogs/form-model.js'),
      import('./fixtures/journal-entry-description.json', {
        with: { type: 'json' },
      }),
    ]);
    const description = journal.default as never;
    const { authorizationServices } =
      await import('./authorization-services.js');
    const { answerApi } = await import('@nocobase/app-testing/client');
    const packageMetadata = (
      await import('../../package.json', { with: { type: 'json' } })
    ).default;
    await renderWithApp(
      <JournalFields
        description={description}
        draft={{
          ...draftOf(description, undefined, {}),
          lines: { accounts: [] },
        }}
        onChange={() => undefined}
        problems={{}}
        idPrefix='k'
        bar={{ onSave: () => undefined, edited: 0 }}
      />,
      {
        namespace: packageMetadata.name,
        namespaces: { [packageMetadata.name]: enUS },
        fetch: answerApi(() => ({ data: [] })),
        services: authorizationServices,
      },
    );
    const select = document.querySelector('[data-slot="journal-kind-select"]')!;
    expect(select).not.toBeNull();
    // The kind is a field of the required row: no segmented strip (no radiogroup) and no "Khác" second select.
    expect(select.closest('[data-slot="required-row"]')).not.toBeNull();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    // Stale before: a fixed grid-cols track list at 64rem. The band is now one wrapping flex row inside `@container/band`
    // (band-grid.ts, rules 37 and 38): kind, date and purpose stand in that one row as far as the band's own width lets.
    const row = document.querySelector('[data-slot="required-row"]')!;
    expect(row.className).toContain('@container/band');
    const flex = row.firstElementChild as HTMLElement;
    expect(flex.className).toContain('flex-wrap');
    expect(flex.children).toHaveLength(3);
  });
});
