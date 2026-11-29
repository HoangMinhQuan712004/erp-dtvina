// The shared list toolbar (docs/design/accounting-ui.md, "Làm lại 3", "Mô hình lọc chung"): quick tabs that hold one value
// and never become condition chips, the "Đã huỷ" toggle chip, "Về mặc định", saved filters kept per person, the filter
// on the URL, "Lọc" listing the usual fields first. Driven through `DocumentListPage`, the way a person meets it.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  DocumentListPage,
  type DocumentTypeDescription,
  type ListToolbarOptions,
} from '../../client/components/document-list.js';
import { clearTableSettingsCache } from '../../client/hooks/use-table-settings.js';
import enUS from '../../client/locales/en-US.js';
import { chipTexts } from './filter-chips.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const field = (name: string, type: string, extra = {}) => ({
  name,
  type,
  title: `orders.${name}`,
  common: false,
  filterable: true,
  searchable: name === 'number',
  ...extra,
});
const description = {
  key: 'orders',
  kind: 'document',
  title: 'orders.title',
  subsystem: 'sales',
  statuses: ['draft', 'approved', 'cancelled'],
  fields: [
    field('number', 'string', { common: true }),
    field('status', 'string', { common: true }),
    field('customerName', 'string'),
    field('postingDate', 'date'),
    field('amount', 'decimal'),
    field('note', 'string'),
    field('region', 'string'),
  ],
  lines: [],
} as unknown as DocumentTypeDescription;

const copy = {
  ...enUS,
  orders: {
    title: 'Orders',
    number: 'Number',
    status: 'Status',
    customerName: 'Customer',
    postingDate: 'Posting date',
    amount: 'Amount',
    note: 'Note',
    region: 'Region',
  },
};

const options: ListToolbarOptions = {
  quickTabs: {
    label: 'Quick views',
    tabs: [
      { value: 'all', label: 'All' },
      {
        value: 'draft',
        label: 'Draft',
        conditions: [{ field: 'status', op: 'in', value: ['draft'] }],
      },
      {
        value: 'approved',
        label: 'Approved',
        conditions: [{ field: 'status', op: 'in', value: ['approved'] }],
      },
    ],
  },
  hideByDefault: 'cancelled',
  savedViews: true,
  common: ['customerName', 'postingDate', 'amount'],
  suggestions: [
    {
      key: 'big',
      label: 'Amount from 1,000',
      conditions: [{ field: 'amount', op: 'gte', value: '1000' }],
    },
  ],
};

let saved: unknown = null;
const api = vi.fn(({ method, path }: ApiCall) => {
  if (method === 'GET' && path === 'documents/orders')
    return { data: description };
  if (method === 'GET' && path === 'documents/orders/records')
    return {
      data: {
        refs: { users: {}, units: {} },
        hasMore: false,
        total: 1,
        totalCapped: false,
        items: [
          {
            id: '1',
            number: 'SO-1',
            status: 'draft',
            customerName: 'Acme',
            amount: 12.5,
          },
        ],
      },
    };
  if (path === 'excel/types')
    return {
      data: [
        {
          key: 'orders',
          kind: 'document',
          title: 'orders.title',
          subsystem: 'sales',
          export: true,
          import: false,
        },
      ],
    };
  if (path === 'me/tableSettings/documents.orders') {
    if (method === 'PUT') return new Response(null, { status: 204 });
    return { data: saved };
  }
  if (path.startsWith('me/tableSettings/')) return { data: null };
  return new Response(null, { status: 404 });
});

const recordCalls = () =>
  api.mock.calls
    .map(([call]) => call)
    .filter((call) => call.path === 'documents/orders/records');
const lastQuery = () => recordCalls().at(-1)?.query ?? {};
const lastFilter = () =>
  lastQuery().filter ? JSON.parse(String(lastQuery().filter)) : undefined;
const url = () =>
  new URLSearchParams(screen.getByTestId('search').textContent ?? '');

function Probe(): ReactElement {
  const location = useLocation();
  return <output data-testid='search'>{location.search}</output>;
}

async function renderAt(route = '/orders', toolbar?: ListToolbarOptions) {
  await renderWithApp(
    <>
      <Probe />
      <Routes>
        <Route
          path='/orders'
          element={<DocumentListPage type='orders' listToolbar={toolbar} />}
        />
      </Routes>
    </>,
    {
      route,
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: copy },
      fetch: answerApi(api),
    },
  );
  await screen.findByRole('heading', { name: 'Orders' });
  await waitFor(() => expect(recordCalls().length).toBeGreaterThan(0));
}

/** The list has drawn its row (a table row and a phone card both carry the number). */
const ready = () => screen.findAllByText('SO-1');
const tab = (name: string) => screen.getByRole('tab', { name });
const toggle = () =>
  document.querySelector<HTMLElement>('[data-slot=toggle-chip]')!;
const filterButton = () =>
  document.querySelector<HTMLElement>('[data-slot=data-table-filter-button]')!;

function stubViewport(phone: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: phone,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

beforeEach(() => {
  api.mockClear();
  saved = null;
  clearTableSettingsCache();
});
afterEach(() => vi.unstubAllGlobals());

describe('the list toolbar is off until a list asks for it', () => {
  it('draws no tabs, toggle chip or saved filters, and asks the server for every document', async () => {
    await renderAt('/orders');
    await ready();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(document.querySelector('[data-slot=toggle-chip]')).toBeNull();
    expect(document.querySelector('[data-slot=saved-views]')).toBeNull();
    // A list that does not hide cancelled documents asks for them, so it lists what it always listed.
    expect(lastQuery().includeCancelled).toBe('true');
  });

  it('turns the tabs off by leaving out the declaration, and keeps the rest', async () => {
    await renderAt('/orders', { ...options, quickTabs: undefined });
    await ready();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(toggle()).toBeInTheDocument();
    expect(document.querySelector('[data-slot=saved-views]')).not.toBeNull();
  });
});

describe('quick tabs', () => {
  it('choose one value, hold its condition and never show as a condition chip', async () => {
    const user = userEvent.setup();
    await renderAt('/orders', options);
    await ready();
    expect(screen.getByRole('tablist', { name: 'Quick views' })).toBeVisible();
    expect(tab('All')).toHaveAttribute('aria-selected', 'true');
    expect(lastFilter()).toBeUndefined();

    await user.click(tab('Draft'));
    await waitFor(() =>
      expect(lastFilter()).toEqual([
        { field: 'status', op: 'in', value: ['draft'] },
      ]),
    );
    expect(tab('Draft')).toHaveAttribute('aria-selected', 'true');
    expect(tab('All')).toHaveAttribute('aria-selected', 'false');
    expect(url().get('tab')).toBe('draft');
    // The condition is held by the tab: no chip says it again.
    expect(chipTexts()).toEqual([]);

    await user.click(tab('All'));
    await waitFor(() => expect(lastFilter()).toBeUndefined());
    expect(url().has('tab')).toBe(false);
  });

  it('read the URL, and a tab goes back to page 1', async () => {
    const user = userEvent.setup();
    await renderAt('/orders?page=3&tab=approved', options);
    await ready();
    expect(tab('Approved')).toHaveAttribute('aria-selected', 'true');
    await user.click(tab('Draft'));
    await waitFor(() => expect(url().get('tab')).toBe('draft'));
    expect(url().has('page')).toBe(false);
  });

  it('move with the arrow keys', async () => {
    const user = userEvent.setup();
    await renderAt('/orders', options);
    await ready();
    tab('All').focus();
    await user.keyboard('{ArrowRight}');
    await waitFor(() =>
      expect(tab('Draft')).toHaveAttribute('aria-selected', 'true'),
    );
  });
});

describe('the Đã huỷ chip', () => {
  it('is off by default, pressed when on, and asks the server for cancelled documents only then', async () => {
    const user = userEvent.setup();
    await renderAt('/orders', options);
    await ready();
    expect(toggle()).toHaveAttribute('aria-pressed', 'false');
    expect(toggle()).toHaveTextContent('Cancelled');
    expect(lastQuery().includeCancelled).toBeUndefined();

    await user.click(toggle());
    await waitFor(() => expect(lastQuery().includeCancelled).toBe('true'));
    expect(toggle()).toHaveAttribute('aria-pressed', 'true');
    expect(url().get('cancelled')).toBe('1');
    // A list setting, not a condition: no chip and no `status` condition sent.
    expect(chipTexts()).toEqual([]);
    expect(lastFilter()).toBeUndefined();

    await user.click(toggle());
    await waitFor(() => expect(lastQuery().includeCancelled).toBeUndefined());
    expect(url().has('cancelled')).toBe(false);
  });

  it('stands on the toolbar row, not on a row of its own above it, when the list has no tabs (R4-4)', async () => {
    await renderAt('/orders', { ...options, quickTabs: undefined });
    await ready();
    expect(document.querySelector('[data-slot=toggle-row]')).toBeNull();
    const row = document.querySelector('[data-slot=data-table-toolbar-main]')!;
    expect(row.contains(toggle())).toBe(true);
  });

  it('reads the URL', async () => {
    await renderAt('/orders?cancelled=1', options);
    await ready();
    expect(toggle()).toHaveAttribute('aria-pressed', 'true');
    expect(lastQuery().includeCancelled).toBe('true');
  });
});

describe('"Về mặc định"', () => {
  const condition = JSON.stringify([
    { field: 'customerName', op: 'contains', value: 'Acme' },
  ]);

  it('is absent at the default', async () => {
    await renderAt('/orders', options);
    await ready();
    expect(document.querySelector('[data-slot=reset-filters]')).toBeNull();
  });

  it('clears the tab, the chip and the conditions but not the search', async () => {
    const user = userEvent.setup();
    await renderAt(
      `/orders?tab=draft&cancelled=1&q=SO&filter=${encodeURIComponent(condition)}`,
      options,
    );
    const reset = await waitFor(() => {
      const found = document.querySelector<HTMLElement>(
        '[data-slot=reset-filters]',
      );
      expect(found).not.toBeNull();
      return found!;
    });
    // The only chip is the condition the tab and the toggle do not hold.
    expect(chipTexts()).toHaveLength(1);
    expect(chipTexts()[0]).toContain('Acme');
    await user.click(reset);
    await waitFor(() => {
      expect(url().has('tab')).toBe(false);
      expect(url().has('cancelled')).toBe(false);
      expect(url().has('filter')).toBe(false);
    });
    expect(url().get('q')).toBe('SO');
    expect(chipTexts()).toEqual([]);
  });
});

describe('"Lọc"', () => {
  it('lists the suggestions and the usual fields first, the rest behind "Add N more fields"', async () => {
    const user = userEvent.setup();
    await renderAt('/orders', options);
    await ready();
    await user.click(filterButton());
    const dialog = await screen.findByRole('dialog', { name: 'Add a filter' });
    const list = within(dialog);
    expect(list.getByText('Suggestions')).toBeVisible();
    expect(list.getByText('Often used')).toBeVisible();
    const names = list
      .getAllByRole('option')
      .map((option) => option.textContent ?? '');
    // The suggestion, then the usual fields in the list's order, then the fold.
    expect(names[0]).toContain('Amount from 1,000');
    expect(names[1]).toContain('Customer');
    expect(names[2]).toContain('Posting date');
    expect(names[3]).toContain('Amount');
    expect(names.at(-1)).toMatch(/Add \d+ more fields/);
    expect(list.queryByRole('option', { name: /Region/ })).toBeNull();
    await user.click(list.getByRole('option', { name: /Add \d+ more fields/ }));
    expect(await list.findByRole('option', { name: /Region/ })).toBeVisible();
  });

  it('adds a suggestion whole, as a chip, and closes with Esc back to the button', async () => {
    const user = userEvent.setup();
    await renderAt('/orders', options);
    await ready();
    await user.click(filterButton());
    await user.click(
      await screen.findByRole('option', { name: /Amount from 1,000/ }),
    );
    await waitFor(() =>
      expect(lastFilter()).toEqual([
        { field: 'amount', op: 'gte', value: '1000' },
      ]),
    );
    expect(chipTexts()).toHaveLength(1);
    await user.click(filterButton());
    await screen.findByRole('dialog', { name: 'Add a filter' });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(filterButton()).toHaveFocus();
  });

  it('is a plain list, with no groups, for a list that names no usual field', async () => {
    const user = userEvent.setup();
    await renderAt('/orders', {
      ...options,
      common: undefined,
      suggestions: undefined,
    });
    await ready();
    await user.click(filterButton());
    await screen.findByRole('dialog', { name: 'Add a filter' });
    expect(screen.queryByText('Often used')).toBeNull();
    expect(screen.getByRole('option', { name: 'Region' })).toBeVisible();
  });

  it('rises from the bottom as a sheet on a phone', async () => {
    stubViewport(true);
    const user = userEvent.setup();
    await renderAt('/orders', options);
    await ready();
    await user.click(filterButton());
    const sheet = await screen.findByRole('dialog', { name: 'Add a filter' });
    expect(sheet).toHaveAttribute('data-side', 'bottom');
  });
});

describe('saved filters', () => {
  it('save what is applied under a name, kept with the table settings, and show the tick while it matches', async () => {
    const user = userEvent.setup();
    // "Lưu bộ lọc" stands in the applied row, which exists while a condition chip does.
    const held = JSON.stringify([
      { field: 'customerName', op: 'contains', value: 'Acme' },
    ]);
    await renderAt(
      `/orders?tab=draft&filter=${encodeURIComponent(held)}`,
      options,
    );
    await ready();
    await user.click(
      await screen.findByRole('button', { name: 'Save filter' }),
    );
    await user.type(await screen.findByLabelText('Name'), 'My drafts{Enter}');
    await waitFor(() => {
      const put = api.mock.calls
        .map(([call]) => call)
        .find((call) => call.method === 'PUT');
      expect(put?.path).toBe('me/tableSettings/documents.orders');
      expect(put?.json).toMatchObject({
        views: [
          { name: 'My drafts', query: expect.stringContaining('tab=draft') },
        ],
      });
    });
    // It is saved now, so there is nothing more to save.
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Save filter' })).toBeNull(),
    );
    await user.click(
      document.querySelector<HTMLElement>('[data-slot=saved-views]')!,
    );
    const entry = await screen.findByRole('menuitem', {
      name: 'Apply My drafts',
    });
    expect(entry.querySelector('[aria-label="In use"]')).not.toBeNull();
  });

  it('apply a saved filter: the tab, the toggle and the conditions come back from its query', async () => {
    const user = userEvent.setup();
    saved = {
      views: [
        {
          id: 'v1',
          name: 'Approved and cancelled',
          query: 'tab=approved&cancelled=1',
        },
      ],
    };
    await renderAt('/orders?page=2', options);
    await ready();
    await user.click(
      document.querySelector<HTMLElement>('[data-slot=saved-views]')!,
    );
    await user.click(
      await screen.findByRole('menuitem', {
        name: 'Apply Approved and cancelled',
      }),
    );
    await waitFor(() => {
      expect(url().get('tab')).toBe('approved');
      expect(url().get('cancelled')).toBe('1');
    });
    expect(url().has('page')).toBe(false);
    expect(tab('Approved')).toHaveAttribute('aria-selected', 'true');
    // Changing a piece ends the match: no hidden "editing view".
    await user.click(tab('Draft'));
    await waitFor(() => expect(url().get('tab')).toBe('draft'));
    await user.click(
      document.querySelector<HTMLElement>('[data-slot=saved-views]')!,
    );
    const entry = await screen.findByRole('menuitem', {
      name: 'Apply Approved and cancelled',
    });
    expect(entry.querySelector('[aria-label="In use"]')).toBeNull();
  });

  it('keep the saved filters when the columns are saved, and the other way round', async () => {
    saved = {
      hidden: ['note'],
      views: [{ id: 'v1', name: 'Mine', query: 'tab=draft' }],
    };
    const user = userEvent.setup();
    await renderAt('/orders', options);
    await ready();
    await user.click(
      document.querySelector<HTMLElement>('[data-slot=saved-views]')!,
    );
    await user.click(
      await screen.findByRole('button', { name: 'More for Mine' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    await waitFor(() => {
      const put = api.mock.calls
        .map(([call]) => call)
        .filter((call) => call.method === 'PUT')
        .at(-1);
      // The columns stay; the list of views is empty.
      expect(put?.json).toEqual({ hidden: ['note'] });
    });
  });
});

describe('the column gear', () => {
  it('has no column of its own: it sits over the last heading cell', async () => {
    await renderAt('/orders', options);
    await ready();
    expect(document.querySelector('th[data-column="settings"]')).toBeNull();
    const gear = document.querySelector('[data-slot=data-table-settings]')!;
    expect(gear).toBeInTheDocument();
    const cells = [...document.querySelectorAll('thead th[data-leaf]')];
    expect(cells.at(-1)!.contains(gear)).toBe(true);
  });
});

describe('the first row of the toolbar', () => {
  const condition = JSON.stringify([
    { field: 'customerName', op: 'contains', value: 'Acme' },
  ]);

  it('keeps "Xuất Excel" a secondary button, not the blue-outlined one', async () => {
    await renderAt('/orders', options);
    await ready();
    const button = await screen.findByRole('button', {
      name: 'Export to Excel',
    });
    expect(button.className).toContain('bg-secondary');
    expect(button.className).not.toContain('border-border');
  });

  it('under 640px is search, "Lọc" and "⋯" in one row: the Đã huỷ chip is inside "Lọc", the export inside "⋯"', async () => {
    stubViewport(true);
    const user = userEvent.setup();
    await renderAt('/orders', options);
    await ready();
    // No chip and no export button of their own on the row.
    expect(document.querySelector('[data-slot=toggle-chip]')).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Export to Excel' }),
    ).toBeNull();
    const more = document.querySelector<HTMLElement>(
      '[data-slot=toolbar-more]',
    );
    expect(more).not.toBeNull();
    await user.click(more!);
    expect(await screen.findByText('As the table shows')).toBeVisible();
    await user.keyboard('{Escape}');
    // The chip is the first thing of the "Lọc" sheet; pressing it asks the server for cancelled documents.
    await user.click(filterButton());
    const sheet = await screen.findByRole('dialog', { name: 'Add a filter' });
    const chip = within(sheet).getByRole('button', { name: /Cancelled/ });
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    await user.click(chip);
    await waitFor(() => expect(url().get('cancelled')).toBe('1'));
  });

  it('under 640px a chip turned on puts a mark on "Lọc"', async () => {
    stubViewport(true);
    await renderAt('/orders?cancelled=1', options);
    await ready();
    expect(
      within(filterButton()).getByRole('img', {
        name: /Differs from the default/,
      }),
    ).toBeInTheDocument();
  });

  it('has no row of its own for "Về mặc định" while no condition chip is applied', async () => {
    await renderAt('/orders?tab=draft&cancelled=1', options);
    await ready();
    expect(document.querySelector('[data-slot=applied-row]')).toBeNull();
    const reset = document.querySelector('[data-slot=reset-filters]');
    expect(reset).not.toBeNull();
    // It stands in the toolbar's own row, after "Lọc".
    expect(
      reset!.closest('[data-slot=data-table-toolbar-main]'),
    ).not.toBeNull();
  });

  it('shows the applied row, with "Về mặc định", only when a condition chip is applied', async () => {
    await renderAt(
      `/orders?tab=draft&filter=${encodeURIComponent(condition)}`,
      options,
    );
    await ready();
    const row = await waitFor(() => {
      const found = document.querySelector('[data-slot=applied-row]');
      expect(found).not.toBeNull();
      return found!;
    });
    expect(row.querySelector('[data-slot=reset-filters]')).not.toBeNull();
    expect(document.querySelectorAll('[data-slot=reset-filters]')).toHaveLength(
      1,
    );
  });
});
