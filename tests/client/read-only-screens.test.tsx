// The rules a screen that is only READ keeps (owner, 2026-11-29; components.md, "A screen that is only read"): the document's
// cells hide what has no value, draw no "*" and no typing hint, write a day as dd/mm/yyyy; a link to another document reads as its
// number and never as its id; the file box is the application's own. Each rule is held at the shared component it lives in, so a
// new screen cannot forget it; `tests/playwright/accounting-read-screens.test.ts` scans the real screens with the same `scanView`.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { DocField } from '../../client/components/document-form';
import { FileDrop } from '../../client/components/file-drop';
import { RecordRefLink } from '../../client/components/record-ref-link';
import type { DocumentTypeDescription } from '../../client/components/document-list';
import enUS from '../../client/locales/en-US.js';
import { useScreenCells } from '../../client/pages/accounting/doc-screen/cells.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { scanView, viewProblems } from '../fixtures/view-scan';

const UUID = 'e099e4c6-e8d3-4e4a-82aa-6ffab3547187';

const field = (
  name: string,
  type: 'string' | 'date' | 'text',
  required = false,
) => ({
  name,
  title: `accounting.paymentRequest.fields.${name}`,
  type,
  common: false,
  filterable: false,
  searchable: false,
  required,
});
const description: DocumentTypeDescription = {
  key: 'paymentRequest',
  kind: 'document',
  title: 'x.title',
  subsystem: 'accounting',
  statuses: [],
  fields: [
    field('subject', 'string', true),
    field('emailTo', 'string'),
    field('transactionDate', 'date', true),
  ],
  lines: [],
};

function Cells({ editing }: { readonly editing: boolean }) {
  const cells = useScreenCells({
    typeKey: 'paymentRequest',
    description,
    draft: {
      values: {
        subject: 'Yêu cầu thanh toán HDB-2026-00345',
        emailTo: '',
        transactionDate: '2026-11-29',
      },
      lines: {},
    } as never,
    onChange: editing ? () => undefined : undefined,
    problems: {},
    idPrefix: 'rs',
  });
  return (
    <div>
      {cells.head('subject', { hint: 'Typing hint that only a form shows' })}
      {cells.head('emailTo')}
      {cells.head('transactionDate')}
    </div>
  );
}

async function renderCells(editing: boolean) {
  await renderWithApp(<Cells editing={editing} />, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(() => new Response(null, { status: 404 })),
  });
}

describe('the cells of a document that is only read', () => {
  it('hide an empty cell, draw no star and no typing hint, and write the day as dd/mm/yyyy', async () => {
    await renderCells(false);
    const slot = document.body;
    expect(slot.textContent).toContain('Yêu cầu thanh toán HDB-2026-00345');
    expect(slot.textContent).toContain('29/11/2026');
    // The empty "emailTo" has no cell at all: no label over a dash.
    expect(document.querySelectorAll('[data-slot="doc-field"]')).toHaveLength(
      2,
    );
    expect(slot.textContent).not.toContain('Typing hint');
    expect(viewProblems(slot)).toEqual([]);
  });

  it('keep the star and the hint of a form being filled', async () => {
    await renderCells(true);
    expect(
      document.querySelectorAll('[data-slot="doc-required"]'),
    ).toHaveLength(2);
    expect(document.body.textContent).toContain('Typing hint');
    // A form shows the stored day only inside its own picker, never as text of a read screen.
    expect(document.querySelectorAll('[data-slot="doc-field"]')).toHaveLength(
      3,
    );
  });
});

describe('DocField with view', () => {
  it('draws no star and no hint however the caller asked', () => {
    const { container } = render(
      <DocField label='Total' required hint='Type digits' view>
        <p>2.000.000</p>
      </DocField>,
    );
    expect(container.querySelector('[data-slot="doc-required"]')).toBeNull();
    expect(container.textContent).not.toContain('Type digits');
  });
});

describe('RecordRefLink', () => {
  const link = (number: string | undefined) =>
    render(
      <MemoryRouter>
        <RecordRefLink
          to={`/sales/sales-invoices/${UUID}`}
          number={number}
          fallback='Sales invoice'
        />
      </MemoryRouter>,
    );

  it('reads as the number', () => {
    const { container } = link('HDB-2026-00345');
    expect(screen.getByRole('link').textContent).toBe('HDB-2026-00345');
    expect(scanView(container).uuids).toEqual([]);
  });

  it('holds a bar while the number is read, never the id', () => {
    const { container } = link(undefined);
    expect(
      container.querySelector('[data-slot="record-ref-pending"]'),
    ).not.toBeNull();
    expect(container.textContent).toBe('');
  });

  it('says the kind of document when the number could not be read, never the id', () => {
    const { container } = link('');
    expect(screen.getByRole('link').textContent).toBe('Sales invoice');
    expect(scanView(container).uuids).toEqual([]);
    // The id stays where it belongs: the address.
    expect(screen.getByRole('link').getAttribute('href')).toContain(UUID);
  });
});

describe('FileDrop', () => {
  it('draws the application’s own words, not the browser’s "Choose File"', () => {
    const { container } = render(
      <FileDrop
        id='f'
        file={undefined}
        onChange={() => undefined}
        prompt='Choose a file or drop it here'
        replace='Choose another'
      />,
    );
    expect(container.textContent).toContain('Choose a file or drop it here');
    expect(container.textContent).not.toMatch(/No file chosen/iu);
    // The real input is still there for a reader and a test, hidden.
    expect(container.querySelector('input[type="file"]')?.className).toContain(
      'sr-only',
    );
  });

  it('names the chosen file and its size', () => {
    const file = new File(['x'.repeat(2048)], 'sao-ke.csv');
    const { container } = render(
      <FileDrop
        id='f'
        file={file}
        onChange={() => undefined}
        prompt='Choose'
        replace='Choose another'
      />,
    );
    expect(container.textContent).toContain('sao-ke.csv');
    expect(container.textContent).toContain('2.0 KB');
  });
});

describe('scanView', () => {
  it('finds a raw id, a stored day, a star and a dash cell, and passes a document number', () => {
    const { container } = render(
      <div>
        <p>{UUID}</p>
        <p>2026-11-29</p>
        <p>HDB-2026-00345</p>
        <span data-slot='doc-required' />
        <div data-slot='doc-field'>
          <label>Phone</label>
          <p>—</p>
        </div>
      </div>,
    );
    expect(scanView(container)).toMatchObject({
      uuids: [UUID],
      isoDays: ['2026-11-29'],
      stars: 1,
      emptyCells: 1,
    });
  });
});
