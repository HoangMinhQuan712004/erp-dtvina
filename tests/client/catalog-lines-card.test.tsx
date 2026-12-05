// The card of a catalog line (a narrow pane) follows the document card (owner decision 2026-12-05, line-details.md): the whole
// card opens the line's panel, there is no button row of its own, the first row holds the number with the line's own words and
// the small arrow, a cell with no value is not drawn on a closed card, and a new compact line opens only its panel, never a
// picker sheet on top of it.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import type { LineDraft } from '../../client/pages/catalogs/form-model.js';
import { LinesEditor, type LinesSpec } from '../../client/pages/catalogs/lines-editor.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const field = (name: string, extra: Record<string, unknown> = {}) => ({
  name,
  title: 'catalogs.lines.items',
  type: 'string' as const,
  common: false,
  required: false,
  filterable: false,
  searchable: false,
  ...extra,
});
const line = {
  key: 'rows',
  title: 'catalogs.lines.items',
  fields: ['name', 'code', 'a', 'b'].map((name) => field(name)),
  unique: [],
};
const spec: LinesSpec = {
  tableFrom: 600,
  collapse: true,
  summary: (values) => `Summary ${values.name}`,
  cells: [
    { fields: ['name'], width: 'minmax(0,1fr)', main: true },
    { fields: ['code'], width: '8rem', main: true },
    { fields: ['a'] },
    { fields: ['b'] },
  ],
};
const make = (n: number, extra: Record<string, string> = {}): LineDraft => ({
  key: `row-${n}`,
  values: { name: `Name ${n}`, code: `C${n}`, a: `A${n}`, b: `B${n}`, ...extra },
});

function Host(props: { readonly spec: LinesSpec; readonly rows: readonly LineDraft[]; readonly editable?: boolean; readonly fields?: typeof line.fields }) {
  const [rows, setRows] = useState(props.rows);
  return (
    <RouteTreeProvider routes={[]}>
      <LinesEditor
        spec={props.spec}
        place={{ module: 'sales' }}
        catalog='salesInvoice'
        line={{ ...line, fields: props.fields ?? line.fields }}
        rows={rows}
        onChange={props.editable === false ? undefined : setRows}
        problems={{}}
      />
    </RouteTreeProvider>
  );
}

async function show(props: Parameters<typeof Host>[0]) {
  const user = userEvent.setup();
  await renderWithApp(<Host {...props} />, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(() => new Response(null, { status: 404 })),
    services: authorizationServices,
  });
  return user;
}

const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
class Observer {
  constructor(private readonly callback: () => void) {}
  observe() {
    this.callback();
  }
  disconnect() {}
}
beforeEach(() => {
  // A narrow pane: the table is drawn as cards.
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 300 });
  vi.stubGlobal('ResizeObserver', Observer);
});
afterEach(() => {
  if (original) Object.defineProperty(HTMLElement.prototype, 'clientWidth', original);
  else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
  vi.unstubAllGlobals();
});

const card = (n: number) => document.querySelector<HTMLElement>(`[data-line-key="row-${n}"]`)!;

describe('a catalog line card', () => {
  it('has no button row of its own: only the small arrow in the first row, beside the number and the summary', async () => {
    await show({ spec, rows: [make(1)] });
    const first = card(1);
    expect(within(first).queryByRole('button', { name: /edit line|show details/iu })).toBeNull();
    const arrow = first.querySelector<HTMLElement>('[data-part="details"]')!;
    expect(arrow).not.toBeNull();
    // The arrow, the summary and the number are one row; no row holds the arrow alone.
    const head = arrow.parentElement!;
    expect(head.querySelector('[data-slot="lines-summary"]')?.textContent).toBe('Summary Name 1');
    expect(head.textContent).toContain('Line 1');
    expect(arrow.textContent).toBe('');
    // The card has no other button with the words "Edit line" / "Show details".
    expect(first.textContent).not.toMatch(/Edit line|Show details/u);
  });

  it('opens the panel on a touch of the card, but not on a touch of an input, and with Enter on the focused card', async () => {
    const user = await show({ spec: { ...spec, collapse: false }, rows: [make(1)] });
    const first = card(1);
    expect(first.tabIndex).toBe(0);
    const input = within(first).getAllByRole('textbox')[0]!;
    await user.click(input);
    expect(document.querySelector('[role="region"][aria-label$="1"]')).toBeNull();
    await user.click(first);
    expect(await within(document.body).findByRole('region', { name: /details 1$/iu })).toBeTruthy();
  });

  it('opens with Enter from the keyboard', async () => {
    const user = await show({ spec, rows: [make(1)] });
    card(1).focus();
    await user.keyboard('{Enter}');
    expect(await within(document.body).findByRole('region', { name: /details 1$/iu })).toBeTruthy();
  });

  it('does not draw a label whose cell has no value on a closed card, in reading or editing', async () => {
    const rows = [make(1, { code: '' })];
    await show({ spec, rows });
    const folded = card(1).querySelector('[data-slot="lines-folded"]')!;
    expect(folded.textContent).toContain('Name 1');
    expect(folded.querySelectorAll('[data-field="code"]')).toHaveLength(0);
  });

  it('draws no empty block when every main cell of a closed card is empty', async () => {
    await show({ spec, rows: [make(1, { name: '', code: '' })] });
    expect(card(1).querySelector('[data-slot="lines-folded"]')).toBeNull();
  });

  it('a reading card has the same first row and opens from a touch', async () => {
    // Four details with no column: reading opens the panel (one to three would be a sub-line).
    const user = await show({
      spec: { ...spec, collapse: false, cells: [...spec.cells, { fields: ['c'] }, { fields: ['d'] }] },
      rows: [make(1, { c: 'X1', d: 'Y1' })],
      editable: false,
      fields: ['name', 'code', 'a', 'b', 'c', 'd'].map((name) => field(name)) as unknown as typeof line.fields,
    });
    expect(card(1).querySelector('[data-slot="lines-summary"]')).not.toBeNull();
    await user.click(card(1));
    expect(await within(document.body).findByRole('region', { name: /details 1$/iu })).toBeTruthy();
  });

  it('a new compact line opens its panel alone, with no item list on top of it', async () => {
    const compact: LinesSpec = {
      tableFrom: 700,
      compact: true,
      cells: [{ fields: ['name'], width: 'minmax(0,1fr)' }, { fields: ['code'], width: '8rem' }, { fields: ['a'] }],
    };
    const user = await show({
      spec: compact,
      rows: [],
      fields: [
        field('name', { type: 'catalog', catalog: 'item' }),
        field('code', { type: 'decimal' }),
        field('a'),
      ] as unknown as typeof line.fields,
    });
    await user.click(await within(document.body).findByRole('button', { name: /^add/iu }));
    expect(await within(document.body).findByRole('region', { name: /details 1$/iu })).toBeTruthy();
    // Nothing else is open on top: no list of choices.
    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });
});
