// A catalog's line table opens the rest of a line the way the owner chose on 2026-12-05 (docs/design/line-details.md,
// .agents/rules/line-details.md): never a strip under the row, never a block under the table. Editing, a button on the line
// opens a panel (a popup from 640px of screen, a bottom sheet under it, 2026-12-07) with the cells that have no column; reading, one to three
// texts are a sub-line and four or more open the same panel from a click on the line; a refusal on a cell that is in the panel
// selects its line and opens it.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import type { LineDraft } from '../../client/pages/catalogs/form-model.js';
import {
  LinesEditor,
  type LinesSpec,
} from '../../client/pages/catalogs/lines-editor.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

void render;
void screen;

const field = (name: string) => ({
  name,
  title: 'catalogs.lines.items',
  type: 'string' as const,
  common: false,
  required: false,
  filterable: false,
  searchable: false,
});
const names = ['name', 'code', 'a', 'b', 'c', 'd'];
const line = {
  key: 'rows',
  title: 'catalogs.lines.items',
  fields: names.map(field),
  unique: [],
};
// Two columns; four more cells with no column of their own: the line's details.
const spec: LinesSpec = {
  tableFrom: 0,
  cells: [
    { fields: ['name'], width: 'minmax(0,1fr)' },
    { fields: ['code'], width: '8rem' },
    { fields: ['a'] },
    { fields: ['b'] },
    { fields: ['c'] },
    { fields: ['d'] },
  ],
};
const few: LinesSpec = {
  ...spec,
  cells: [...spec.cells.slice(0, 4)],
};
const make = (n: number, extra: Record<string, string> = {}): LineDraft => ({
  key: `row-${n}`,
  values: {
    name: `Dòng ${n}`,
    code: `C${n}`,
    a: `A${n}`,
    b: `B${n}`,
    c: `C-${n}`,
    d: `D${n}`,
    ...extra,
  },
});

function Host(props: {
  readonly spec: LinesSpec;
  readonly editable: boolean;
  readonly rows: readonly LineDraft[];
  readonly problems?: Record<string, string>;
}) {
  const [rows, setRows] = useState(props.rows);
  return (
    <RouteTreeProvider routes={[]}>
      <LinesEditor
        spec={props.spec}
        place={{ module: 'sales' }}
        catalog='salesInvoice'
        line={line}
        rows={rows}
        onChange={props.editable ? setRows : undefined}
        problems={props.problems ?? {}}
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

const strips = () =>
  document.querySelector(
    '[data-slot="lines-details"], [data-slot="lines-line-panel"], [data-slot="lines-open"]',
  );

/** The screen's width for `useScreenMin`: a popup from 640px, a bottom sheet under it. */
const screenWidth = (px: number): void => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: px >= Number(/min-width:\s*(\d+)px/u.exec(query)?.[1] ?? 0),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
};

describe('a catalog line table opens the rest of a line in a panel', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('editing: the panel is a popup from 640px and a bottom sheet under it', async () => {
    screenWidth(1440);
    const user = await show({ spec, editable: true, rows: [make(1), make(2)] });
    await user.click(
      document.querySelectorAll(
        '[data-line-key] [data-part="details"]',
      )[0] as HTMLElement,
    );
    const popup = await within(document.body).findByRole('region', {
      name: /details 1$/iu,
    });
    expect(popup.closest('[data-slot="dialog-content"]')).not.toBeNull();
    expect(popup.closest('[data-slot="sheet-content"]')).toBeNull();
    await user.click(within(popup).getByRole('button', { name: /done/iu }));
    expect(document.querySelector('[data-slot="doc-line-details"]')).toBeNull();
  });

  it('editing: under 640px the same panel is a bottom sheet', async () => {
    screenWidth(390);
    const user = await show({ spec, editable: true, rows: [make(1), make(2)] });
    await user.click(
      document.querySelectorAll(
        '[data-line-key] [data-part="details"]',
      )[0] as HTMLElement,
    );
    const sheet = await within(document.body).findByRole('region', {
      name: /details 1$/iu,
    });
    expect(sheet.closest('[data-slot="sheet-content"]')).not.toBeNull();
  });

  it('editing: a button on the line opens the cells without a column as inputs, and what is typed lands on the line', async () => {
    const user = await show({ spec, editable: true, rows: [make(1), make(2)] });
    // Nothing is opened under a row, and no second tier of buttons ("Mở đủ ô") exists.
    expect(strips()).toBeNull();
    expect(document.querySelector('[data-slot="doc-line-details"]')).toBeNull();
    const buttons = document.querySelectorAll(
      '[data-line-key] [data-part="details"]',
    );
    expect(buttons).toHaveLength(2);
    await user.click(buttons[1] as HTMLElement);
    const panel = await within(document.body).findByRole('region', {
      name: /details 2$/iu,
    });
    expect(strips()).toBeNull();
    // The cells with a column stay in the table; the others are the panel's inputs.
    expect(within(panel).getAllByRole('textbox')).toHaveLength(4);
    // The selected line is framed and says so.
    expect(
      document
        .querySelector('[data-line-key="row-2"]')
        ?.getAttribute('aria-selected'),
    ).toBe('true');
    expect(
      document
        .querySelector('[data-line-key="row-1"]')
        ?.getAttribute('aria-selected'),
    ).toBe('false');
    const first = within(panel).getAllByRole('textbox')[0] as HTMLInputElement;
    await user.clear(first);
    await user.type(first, 'Mới');
    expect(
      (within(panel).getAllByRole('textbox')[0] as HTMLInputElement).value,
    ).toBe('Mới');
    // Another line is reached from the panel, which stays open and changes its data.
    await user.click(
      within(panel).getByRole('button', { name: /previous row/iu }),
    );
    expect(
      (
        await within(document.body).findByRole('region', {
          name: /details 1$/iu,
        })
      ).getAttribute('aria-label'),
    ).toMatch(/1$/u);
  });

  it('reading, one to three texts are a sub-line and open nothing', async () => {
    const user = await show({
      spec: few,
      editable: false,
      rows: [make(1), make(2)],
    });
    const sub = document.querySelectorAll('[data-slot="doc-subline"]');
    expect(sub.length).toBeGreaterThan(0);
    expect(sub[0]!.textContent).toContain('A1');
    await user.click(
      document.querySelector('[data-line-key="row-1"]') as HTMLElement,
    );
    expect(document.querySelector('[data-slot="doc-line-details"]')).toBeNull();
    expect(strips()).toBeNull();
  });

  it('reading, four texts or more open the panel from a click on the line, as text', async () => {
    const user = await show({
      spec,
      editable: false,
      rows: [make(1), make(2)],
    });
    expect(document.querySelector('[data-slot="doc-subline"]')).toBeNull();
    await user.click(
      document.querySelector('[data-line-key="row-1"]') as HTMLElement,
    );
    const panel = await within(document.body).findByRole('region', {
      name: /details 1$/iu,
    });
    expect(within(panel).queryByRole('textbox')).toBeNull();
    for (const text of ['A1', 'B1', 'C-1', 'D1'])
      expect(panel.textContent).toContain(text);
    expect(strips()).toBeNull();
  });

  it('a refusal on a cell that is in the panel selects its line and opens it', async () => {
    await show({
      spec,
      editable: true,
      rows: [make(1), make(2), make(3)],
      problems: { 'lines.rows.2.c': 'Giá trị này đã có.' },
    });
    const panel = await within(document.body).findByRole('region', {
      name: /details 3$/iu,
    });
    expect(panel.textContent).toContain('Giá trị này đã có.');
    expect(
      document
        .querySelector('[data-line-key="row-3"]')
        ?.getAttribute('aria-selected'),
    ).toBe('true');
  });
});

describe('a table inside a closed fold is measured when the fold opens', () => {
  it('draws cards, not the wide table, in a narrow pane', async () => {
    const original = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'clientWidth',
    );
    class Observer {
      constructor(private readonly callback: () => void) {}
      observe() {
        this.callback();
      }
      disconnect() {}
    }
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get: () => 300,
    });
    vi.stubGlobal('ResizeObserver', Observer);
    try {
      const user = await show({
        spec: { ...spec, tableFrom: 600, fold: true },
        editable: true,
        rows: [make(1)],
      });
      // The fold is closed: the table is not drawn yet, so nothing was measured at the first render.
      expect(document.querySelector('[data-slot="lines-editor"]')).toBeNull();
      await user.click(
        document.querySelector<HTMLElement>('button[aria-expanded]')!,
      );
      const section = document.querySelector('[data-slot="lines-editor"]');
      expect(section).not.toBeNull();
      expect(section!.getAttribute('data-wide')).toBeNull();
    } finally {
      if (original)
        Object.defineProperty(HTMLElement.prototype, 'clientWidth', original);
      else
        delete (HTMLElement.prototype as unknown as Record<string, unknown>)
          .clientWidth;
      vi.unstubAllGlobals();
    }
  });
});
