// The price lines of a price list (docs/design/catalogs.md, "Bảng dòng giá"), against a faked options endpoint.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import type { LineDraft } from '../../client/pages/catalogs/form-model.js';
import { catalogModule } from '../../client/pages/catalogs/modules.js';
import { PriceLinesEditor } from '../../client/pages/catalogs/price-lines.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const copy = enUS.catalogs.priceLines;
const text = (value: string, line: number) =>
  value.replace('{{line}}', String(line));
const place = catalogModule('sales')
  .groups.flatMap((group) => group.places)
  .find((item) => item.key === 'priceList')!;
const field = (name: string) => ({
  name,
  title: `catalogs.fields.${name}`,
  type: name === 'item' ? ('catalog' as const) : ('decimal' as const),
  catalog: name === 'item' ? 'item' : undefined,
  common: false,
  required: true,
  filterable: true,
  searchable: false,
});
const line = {
  key: 'items',
  title: 'catalogs.lines.items',
  fields: [
    field('item'),
    { ...field('uom'), type: 'catalog' as const, catalog: 'uom', required: false },
    field('price'),
  ],
};
const options = [1, 2, 3].map((n) => ({
  id: `i${n}`,
  code: `MH0000${n}`,
  name: `Pen ${n}`,
  active: true,
}));
const refs = { item: Object.fromEntries(options.map((o) => [o.id, o])) };

const api = vi.fn((call: ApiCall) => {
  if (call.path !== 'documents/priceList/options/items.item')
    return new Response(null, { status: 404 });
  return { data: options };
});

const row = (item: string, price = '100'): LineDraft => ({
  key: `row-${item}-${price}`,
  values: { item, price },
});

let held: readonly LineDraft[] = [];
const saved = vi.fn();

function Form({
  start,
  readOnly,
  problems,
}: {
  readonly start: readonly LineDraft[];
  readonly readOnly?: boolean;
  readonly problems: Record<string, string>;
}): ReactElement {
  const [rows, setRows] = useState(start);
  return (
    // What a form around the table would hear.
    <div onKeyDown={(event) => event.key === 'Enter' && saved()}>
      <PriceLinesEditor
        place={place}
        line={line}
        rows={rows}
        onChange={
          readOnly
            ? undefined
            : (next) => {
                held = next;
                setRows(next);
              }
        }
        problems={problems}
        refs={refs}
      />
    </div>
  );
}

async function render(
  start: readonly LineDraft[],
  extra: { readOnly?: boolean; problems?: Record<string, string> } = {},
) {
  held = start;
  const user = userEvent.setup();
  await renderWithApp(
    <RouteTreeProvider routes={[]}>
      <Form
        start={start}
        readOnly={extra.readOnly}
        problems={extra.problems ?? {}}
      />
    </RouteTreeProvider>,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
      services: authorizationServices,
    },
  );
  return user;
}

const price = (n: number) =>
  screen.getByRole('textbox', { name: text(copy.priceOf, n) });
const lines = () => [
  // An editing line is a `price-line` slot; a line of the reading table is a row of the DataTable that carries its slot.
  ...document.querySelectorAll<HTMLElement>(
    '[data-slot="price-line"], [data-line-slot="price-line"]',
  ),
];

beforeEach(() => {
  api.mockClear();
  saved.mockClear();
});

describe('PriceLinesEditor', () => {
  it('says there is no price yet and adds the first line with its item list open', async () => {
    const user = await render([]);
    expect(screen.getByText(copy.emptyTitle)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: copy.add }));
    await user.click(await screen.findByRole('option', { name: /^Pen 2$/u }));
    expect(held.map((item) => item.values.item)).toEqual(['i2']);
  });

  it('points a repeated item at the line that has it', async () => {
    await render([row('i1'), row('i2'), row('i1', '5')]);
    const third = lines()[2]!;
    expect(within(third).getByRole('alert').textContent).toContain(
      `${copy.duplicate} ${text(copy.duplicateLine, 1)}`,
    );
    expect(within(lines()[0]!).queryByRole('alert')).toBeNull();
    expect(
      within(third).getByRole('combobox').getAttribute('aria-invalid'),
    ).toBe('true');
  });

  it('shows the form’s problems under their own line', async () => {
    await render([row('i1'), row('i2', '')], {
      problems: { 'lines.items.1.price': 'Enter price.' },
    });
    expect(within(lines()[1]!).getByRole('alert').textContent).toContain(
      'Enter price.',
    );
    expect(price(2).getAttribute('aria-invalid')).toBe('true');
  });

  it('moves down and up the prices with Enter, adding a line at the end, without saving', async () => {
    const user = await render([row('i1'), row('i2')]);
    await user.click(price(1));
    await user.keyboard('{Enter}');
    expect(price(2)).toHaveFocus();
    await user.keyboard('{Shift>}{Enter}{/Shift}');
    expect(price(1)).toHaveFocus();
    await user.keyboard('{Enter}{Enter}');
    expect(held).toHaveLength(3);
    expect(saved).not.toHaveBeenCalled();
  });

  it('removes a line at once', async () => {
    const user = await render([row('i1'), row('i2')]);
    await user.click(
      screen.getByRole('button', { name: text(copy.remove, 1) }),
    );
    expect(held.map((item) => item.values.item)).toEqual(['i2']);
  });

  it('adds several ticked items after the filled lines, not one it already has', async () => {
    const user = await render([
      row('i1'),
      { key: 'blank', values: { item: '', price: '' } },
    ]);
    await user.click(screen.getByRole('button', { name: copy.addMany }));
    expect(
      await screen.findByRole('checkbox', { name: /^Pen 1$/u }),
    ).toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('checkbox', { name: /^Pen 3$/u }));
    await user.click(screen.getByRole('checkbox', { name: /^Pen 2$/u }));
    await user.click(
      screen.getByRole('button', {
        name: new RegExp(copy.submit_other.replace('{{count}}', '2'), 'u'),
      }),
    );
    expect(held.map((item) => item.values.item)).toEqual(['i1', 'i2', 'i3']);
    await waitFor(() => expect(price(2)).toHaveFocus());
  });

  it('searches the lines from ten, keeping their numbers', async () => {
    const many = Array.from({ length: 10 }, (_, index) =>
      row(index === 7 ? 'i3' : 'i1', String(index)),
    );
    const user = await render(many);
    const search = screen.getByRole('searchbox', { name: copy.search });
    await user.type(search, 'pen 3{Enter}');
    expect(lines()).toHaveLength(1);
    expect(lines()[0]!.textContent).toContain(text(copy.line, 8));
    await user.clear(search);
    await user.type(search, 'zz');
    expect(
      screen.getByText(copy.noMatch.replace('{{q}}', 'zz')),
    ).toBeInTheDocument();
    expect(saved).not.toHaveBeenCalled();
  });

  it('reads without inputs', async () => {
    await render([row('i1', '3500')], { readOnly: true });
    expect(lines()[0]!.textContent).toContain('Pen 1');
    expect(lines()[0]!.textContent).not.toContain('MH00001');
    expect(lines()[0]!.textContent).toContain('3,500');
    expect(screen.queryByRole('textbox')).toBeNull();
    // It is the shared table: its headings sort and its gear is there, but nothing edits, adds or moves a line.
    expect(document.querySelector('[data-slot="data-table"]')).not.toBeNull();
    expect(screen.queryByRole('button', { name: copy.add })).toBeNull();
    expect(document.querySelector('[data-part="menu"]')).toBeNull();
    // The column heading says the currency; no line repeats it (R4-4).
    expect(lines()[0]!.textContent).not.toContain('VND');
  });

  it('reads a long price list a page of 12 at a time, with a search box from ten lines', async () => {
    const many = Array.from({ length: 14 }, (_, index) => row('i1', String(index + 1)));
    const user = await render(many, { readOnly: true });
    expect(lines()).toHaveLength(12);
    expect(screen.getByRole('searchbox', { name: copy.search })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /next page/iu }));
    await waitFor(() => expect(lines()).toHaveLength(2));
  });

  it('reads a short price list whole, with neither pager nor search', async () => {
    await render([row('i1', '3500'), row('i2', '10')], { readOnly: true });
    expect(lines()).toHaveLength(2);
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /next page/iu })).toBeNull();
  });
});
