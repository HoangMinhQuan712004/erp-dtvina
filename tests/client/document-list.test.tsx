// Phase 6i (build-plan.md): the shared document list page and the DataTable filter and search it is built from,
// started from tests/client/page-harness.test.tsx. The page reads a type's description and its records through the
// real API client; the test answers those requests and checks the `filter` and `q` each change sends.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  DocumentListPage,
  type DocumentTypeDescription,
} from '../../client/components/document-list.js';
import { clearTableSettingsCache } from '../../client/hooks/use-table-settings.js';
import enUS from '../../client/locales/en-US.js';
import { addFilter, chipTexts, openChip } from './filter-chips.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const copy = {
  ...enUS,
  orders: {
    title: 'Orders',
    customer: 'Customer',
    amount: 'Amount',
    items: 'Items',
    product: 'Product',
  },
};

const description: DocumentTypeDescription = {
  key: 'orders',
  kind: 'document',
  title: 'orders.title',
  subsystem: 'sales',
  statuses: ['draft', 'review', 'approved'],
  fields: [
    {
      name: 'number',
      type: 'string',
      title: 'documents.columns.number',
      common: true,
      filterable: true,
      searchable: true,
    },
    {
      name: 'status',
      type: 'string',
      title: 'documents.columns.status',
      common: true,
      filterable: true,
      searchable: false,
    },
    {
      name: 'ownerId',
      type: 'string',
      title: 'documents.columns.ownerId',
      common: true,
      filterable: true,
      searchable: false,
      ref: 'user',
    },
    {
      name: 'unitId',
      type: 'string',
      title: 'documents.columns.unitId',
      common: true,
      filterable: true,
      searchable: false,
      ref: 'unit',
    },
    {
      name: 'createdAt',
      type: 'datetime',
      title: 'documents.columns.createdAt',
      common: true,
      filterable: true,
      searchable: false,
    },
    {
      name: 'customerName',
      type: 'string',
      title: 'orders.customer',
      common: false,
      filterable: true,
      searchable: true,
    },
    {
      name: 'amount',
      type: 'decimal',
      title: 'orders.amount',
      common: false,
      filterable: true,
      searchable: false,
    },
  ],
  lines: [
    {
      key: 'items',
      title: 'orders.items',
      fields: [
        {
          name: 'product',
          type: 'string',
          title: 'orders.product',
          common: false,
          filterable: true,
          searchable: false,
        },
      ],
    },
  ],
};

let records: {
  items: Record<string, unknown>[];
  total: number;
  refs?: { users: Record<string, string>; units: Record<string, string> };
};
/** A test's own answer to a records request, by its query; `records` otherwise. */
let recordsFor: ((query: Record<string, unknown>) => unknown) | undefined;
const api = vi.fn(({ method, path, query }: ApiCall) => {
  if (method === 'GET' && path === 'documents/orders')
    return { data: description };
  if (method === 'GET' && path === 'documents/orders/records')
    return {
      data: recordsFor?.((query ?? {}) as Record<string, unknown>) ?? {
        refs: { users: {}, units: {} },
        hasMore: false,
        ...records,
        totalCapped: false,
      },
    };
  // The type's own pickers (GET /api/documents/:type/options/:field), open to anyone whose role views the type.
  if (method === 'GET' && path === 'documents/orders/options/ownerId')
    return { data: [{ id: 'u-42', name: 'An Nguyen' }] };
  if (method === 'GET' && path === 'documents/orders/options/unitId')
    return { data: [{ id: 'unit-1', name: 'Sales', parentId: null }] };
  if (path.startsWith('me/tableSettings/')) return { data: null };
  return new Response(null, { status: 404 });
});

/** The `filter` of every records request, parsed, in order. */
function sentFilters(): unknown[] {
  return api.mock.calls
    .map(([call]) => call)
    .filter((call) => call.path === 'documents/orders/records')
    .map((call) =>
      call.query?.filter ? JSON.parse(String(call.query.filter)) : undefined,
    );
}
const lastQuery = () =>
  api.mock.calls
    .map(([call]) => call)
    .filter((call) => call.path === 'documents/orders/records')
    .at(-1)?.query;

const search = () =>
  new URLSearchParams(screen.getByTestId('search').textContent ?? '');

function LocationProbe(): ReactElement {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid='search'>{location.search}</output>
      <button type='button' onClick={() => void navigate(-1)}>
        History back
      </button>
    </>
  );
}

/** The numbered pager (R2-B): the current page is the button marked `aria-current`, the last one is the highest number. */
async function expectPage(page: number, of?: number): Promise<void> {
  await waitFor(() => {
    const current = document.querySelector(
      '[data-slot="data-table-page-number"][aria-current="page"]',
    );
    expect(current?.textContent).toBe(String(page));
    if (of !== undefined) {
      const numbers = [
        ...document.querySelectorAll('[data-slot="data-table-page-number"]'),
      ].map((node) => Number(node.textContent));
      expect(Math.max(...numbers)).toBe(of);
    }
  });
}

async function renderAt(route = '/orders') {
  const view = await renderWithApp(
    <>
      <LocationProbe />
      <Routes>
        <Route path='/orders' element={<DocumentListPage type='orders' />} />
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
  await waitFor(() => expect(sentFilters().length).toBeGreaterThan(0));
  return view;
}

function stubViewport(phone: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: phone,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

async function pickOption(name: string | RegExp) {
  await userEvent.click(await screen.findByRole('option', { name }));
}

beforeEach(() => {
  api.mockClear();
  recordsFor = undefined;
  records = {
    items: [
      {
        id: '1',
        number: 'SO-1',
        status: 'draft',
        ownerId: 'u-42',
        unitId: 'unit-1',
        createdAt: '2026-11-20T03:00:00.000Z',
        customerName: 'Acme',
        amount: 12.5,
      },
    ],
    total: 1,
  };
});
afterEach(() => vi.unstubAllGlobals());

describe('document list page', () => {
  it('builds its columns, search and filters from the type description', async () => {
    await renderAt();
    expect(await screen.findByText('SO-1')).toBeInTheDocument();
    expect(
      screen.getByRole('searchbox', { name: 'Search Orders' }),
    ).toHaveAttribute('placeholder', 'Search by Number');
    // The hint counts the words before the fields too: a phone's box holds about 20 characters, and a longer hint was cut mid-word
    // ("Tìm theo Số, Số tham…", U-B17 round 3), so "Customer" is left out, not marked with "…".
    // No filter of its own on the toolbar (table.md, "Lọc nâng cao", 2026-11-22): the search and "Filter".
    const toolbar = within(
      document.querySelector<HTMLElement>('[data-slot="data-table-toolbar"]')!,
    );
    expect(toolbar.queryAllByRole('combobox')).toHaveLength(0);
    expect(toolbar.getByRole('button', { name: 'Filter' })).toBeVisible();
    expect(sentFilters()).toEqual([undefined]);
  });

  it('names the owner and the unit from the page, without a directory permission', async () => {
    records = {
      ...records,
      refs: {
        users: { 'u-42': 'Lan Tran' },
        units: { 'unit-1': 'Kho Đông Anh' },
      },
    };
    await renderAt();
    expect(await screen.findByText('Lan Tran')).toBeInTheDocument();
    expect(screen.getByText('Kho Đông Anh')).toBeInTheDocument();
    // Nothing reads the Organisation endpoints, which an ordinary viewer may not.
    expect(api.mock.calls.some(([call]) => call.path.startsWith('org/'))).toBe(
      false,
    );
  });

  it('adds a condition from "Filter", changes it in its editor and removes it from its chip', async () => {
    const user = userEvent.setup();
    await renderAt();
    await user.click(screen.getByRole('button', { name: 'Filter' }));
    const fields = await screen.findByRole('dialog', { name: 'Add a filter' });
    // The searchable field list: the document's fields, then the line table's under its title.
    expect(within(fields).getByText('Items')).toBeInTheDocument();
    await user.type(
      within(fields).getByRole('combobox', { name: 'Pick a field' }),
      'cust',
    );
    expect(
      within(fields).queryByRole('option', { name: 'Amount' }),
    ).not.toBeInTheDocument();
    await user.click(within(fields).getByRole('option', { name: 'Customer' }));
    // The field's editor takes the same popover, and its box the focus, so the next keys type the value.
    const editor = await screen.findByRole('dialog', {
      name: 'Filter by Customer',
    });
    const value = within(editor).getByRole('textbox', {
      name: 'Value of Customer',
    });
    await waitFor(() => expect(value).toHaveFocus());
    await user.keyboard('acme');
    await waitFor(() =>
      expect(sentFilters().at(-1)).toEqual([
        { field: 'customerName', op: 'contains', value: 'acme' },
      ]),
    );
    // One request per applied filter, not one per keystroke.
    expect(sentFilters()).toHaveLength(2);

    await user.click(
      within(editor).getByRole('combobox', {
        name: 'Comparison for Customer',
      }),
    );
    await pickOption('is');
    await waitFor(() =>
      expect(sentFilters().at(-1)).toEqual([
        { field: 'customerName', op: 'eq', value: 'acme' },
      ]),
    );
    await user.click(within(editor).getByRole('button', { name: 'Done' }));
    // The chip reads as a short sentence; its comparison shows only when it is not the usual one. No count on "Filter".
    expect(chipTexts()).toEqual(['Customer is acme']);
    expect(screen.getByRole('button', { name: 'Filter' })).toBeVisible();

    const filterButton = screen.getByRole('button', { name: 'Filter' });
    await user.click(
      screen.getByRole('button', { name: 'Remove filter: Customer is acme' }),
    );
    await waitFor(() => expect(sentFilters().at(-1)).toBeUndefined());
    // The chip row goes with its last chip, and the focus goes back to "Filter".
    expect(screen.queryByRole('list', { name: 'Filters in use' })).toBeNull();
    expect(filterButton).toHaveFocus();
  });

  it('filters on a line table field, and never sends nor shows a condition without a value', async () => {
    const user = userEvent.setup();
    await renderAt();
    const before = sentFilters().length;
    await addFilter('Amount', user);
    // The new chip shows its field while its editor is open, and nothing is sent.
    expect(chipTexts()).toEqual(['Amount']);
    // Closed without a value: dropped.
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(chipTexts()).toEqual([]);

    const editor = await addFilter('Product', user);
    await user.type(
      within(editor).getByRole('textbox', { name: 'Value of Product' }),
      'bolt',
    );
    await waitFor(() =>
      expect(sentFilters().at(-1)).toEqual([
        { field: 'items.product', op: 'contains', value: 'bolt' },
      ]),
    );
    expect(sentFilters().slice(before)).toEqual([
      [{ field: 'items.product', op: 'contains', value: 'bolt' }],
    ]);
    expect(chipTexts()).toEqual(['Product bolt']);
  });

  it('goes back from a field to the list of fields, dropping it', async () => {
    const user = userEvent.setup();
    await renderAt();
    const editor = await addFilter('Customer', user);
    await user.click(
      within(editor).getByRole('button', { name: 'Back to fields' }),
    );
    const fields = await screen.findByRole('dialog', { name: 'Add a filter' });
    await user.click(within(fields).getByRole('option', { name: 'Product' }));
    expect(
      await screen.findByRole('dialog', { name: 'Filter by Product' }),
    ).toBeVisible();
    await user.keyboard('{Escape}');
    expect(chipTexts()).toEqual([]);
  });

  it('edits a chip in its own editor, and Escape returns to the chip', async () => {
    const user = userEvent.setup();
    const filter = JSON.stringify([
      { field: 'customerName', op: 'contains', value: 'acme' },
      { field: 'status', op: 'in', value: ['draft'] },
    ]);
    await renderAt(`/orders?filter=${encodeURIComponent(filter)}`);
    expect(chipTexts()).toHaveLength(2);
    const editor = await openChip('Customer: acme', user);
    const box = within(editor).getByRole('textbox', {
      name: 'Value of Customer',
    });
    await user.clear(box);
    await user.type(box, 'beta{Enter}');
    await waitFor(() =>
      expect(sentFilters().at(-1)).toEqual([
        { field: 'customerName', op: 'contains', value: 'beta' },
        { field: 'status', op: 'in', value: ['draft'] },
      ]),
    );
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Change filter: Customer: beta' }),
      ).toHaveFocus(),
    );
  });

  it('clears every condition from the one "Clear filters" after the chips', async () => {
    const user = userEvent.setup();
    const filter = JSON.stringify([
      { field: 'customerName', op: 'contains', value: 'acme' },
      { field: 'status', op: 'in', value: ['draft'] },
    ]);
    await renderAt(`/orders?filter=${encodeURIComponent(filter)}`);
    expect(screen.getAllByRole('button', { name: /^Clear/ })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(sentFilters().at(-1)).toBeUndefined());
    expect(chipTexts()).toEqual([]);
  });

  it('stores "Me" as a symbol on the URL, never the person’s id, and Back returns to the previous filter', async () => {
    const user = userEvent.setup();
    await renderAt();
    const editor = await addFilter('Owner', user);
    await user.click(await within(editor).findByRole('option', { name: 'Me' }));
    await waitFor(() =>
      expect(sentFilters().at(-1)).toEqual([
        { field: 'ownerId', op: 'in', value: ['@me'] },
      ]),
    );
    await user.click(
      await within(editor).findByRole('option', { name: 'An Nguyen' }),
    );
    await waitFor(() =>
      expect(sentFilters().at(-1)).toEqual([
        { field: 'ownerId', op: 'in', value: ['@me', 'u-42'] },
      ]),
    );
    await user.keyboard('{Escape}');
    const search = decodeURIComponent(
      screen.getByTestId('search').textContent!,
    );
    expect(search).toContain('"@me"');

    await user.click(screen.getByRole('button', { name: 'History back' }));
    await waitFor(() =>
      expect(sentFilters().at(-1)).toEqual([
        { field: 'ownerId', op: 'in', value: ['@me'] },
      ]),
    );
    const previous = decodeURIComponent(
      screen.getByTestId('search').textContent!,
    );
    expect(previous).toContain('"@me"');
    expect(previous).not.toContain('u-42');
  });

  it('sends a date period by its name and works it out on the day the link is opened', async () => {
    const filter = JSON.stringify([
      { field: 'createdAt', op: 'period', value: 'last30days' },
    ]);
    await renderAt(`/orders?filter=${encodeURIComponent(filter)}`);
    const [gte, lte] = sentFilters().at(-1) as { value: string }[];
    const today = new Date();
    expect(new Date(lte.value).getDate()).toBe(today.getDate());
    // 30 whole days, today included.
    const days =
      (new Date(lte.value).getTime() + 1 - new Date(gte.value).getTime()) /
      86_400_000;
    expect(Math.round(days)).toBe(30);
    // The chip names the range; its editor marks it among the ready-made ranges.
    expect(chipTexts()[0]).toContain('Last 30 days');
    const editor = await openChip(/Last 30 days/);
    expect(
      within(editor).getByRole('button', { name: 'Last 30 days' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('moves the cursor into the search box on "/", but not while typing in another field', async () => {
    const user = userEvent.setup();
    await renderAt();
    const search = screen.getByRole('searchbox', { name: 'Search Orders' });
    const editor = await addFilter('Customer', user);
    const other = within(editor).getByRole('textbox', {
      name: 'Value of Customer',
    });
    await user.click(other);
    await user.keyboard('/');
    expect(other).toHaveFocus();
    expect(other).toHaveValue('/');

    await user.keyboard('{Escape}');
    await user.click(document.body);
    await user.keyboard('/');
    expect(search).toHaveFocus();
    expect(search).toHaveValue('');
  });

  it('says what matched nothing and clears the search and the filters together', async () => {
    const user = userEvent.setup();
    records = { items: [], total: 0 };
    const filter = JSON.stringify([
      { field: 'status', op: 'in', value: ['draft'] },
    ]);
    await renderAt(`/orders?q=zzz&filter=${encodeURIComponent(filter)}`);
    expect(lastQuery()).toMatchObject({ q: 'zzz' });
    expect(
      await screen.findByText(
        'No record matches “zzz” and the filters in use.',
      ),
    ).toBeVisible();
    await user.click(
      screen.getByRole('button', { name: 'Clear search and filters' }),
    );
    await waitFor(() => {
      expect(lastQuery()?.q).toBeUndefined();
      expect(lastQuery()?.filter).toBeUndefined();
    });
    expect(
      screen.getByRole('searchbox', { name: 'Search Orders' }),
    ).toHaveValue('');
  });

  it('keeps the first page’s total while it turns pages, and asks the server for “next” only', async () => {
    const user = userEvent.setup();
    const row = (id: string) => ({ ...records.items[0]!, id, number: id });
    recordsFor = (query) => {
      const offset = Number(query.offset ?? 0);
      const items = Array.from({ length: offset >= 40 ? 5 : 20 }, (_, index) =>
        row(`SO-${offset + index + 1}`),
      );
      return {
        items,
        hasMore: offset < 40,
        refs: { users: {}, units: {} },
        // The server counts on the first page or when asked (perf-database.md 1a).
        ...(offset === 0 || query.count === 'true'
          ? { total: 45, totalCapped: false }
          : {}),
      };
    };
    await renderAt();
    expect(await screen.findByText('SO-1')).toBeInTheDocument();
    await expectPage(1, 3);
    await user.click(screen.getByRole('button', { name: 'Go to next page' }));
    expect(await screen.findByText('SO-21')).toBeInTheDocument();
    expect(lastQuery()).toMatchObject({ offset: '20' });
    expect(lastQuery()?.count).toBeUndefined();
    await expectPage(2, 3);
    await user.click(screen.getByRole('button', { name: 'Go to next page' }));
    expect(await screen.findByText('SO-41')).toBeInTheDocument();
    await expectPage(3, 3);
    // Nothing follows the last page: "next" is off from the server's answer.
    expect(
      screen.getByRole('button', { name: 'Go to next page' }),
    ).toBeDisabled();
  });

  it('asks for the count once when a link opens on a later page, and goes past a capped count by “next”', async () => {
    const user = userEvent.setup();
    const row = (id: string) => ({ ...records.items[0]!, id, number: id });
    recordsFor = (query) => {
      const offset = Number(query.offset ?? 0);
      return {
        items: [row(`SO-${offset + 1}`)],
        hasMore: true,
        refs: { users: {}, units: {} },
        ...(offset === 0 || query.count === 'true'
          ? { total: 1000, totalCapped: true }
          : {}),
      };
    };
    await renderAt('/orders?page=50&pageSize=20');
    expect(await screen.findByText('SO-981')).toBeInTheDocument();
    const reads = api.mock.calls
      .map(([call]) => call)
      .filter((call) => call.path === 'documents/orders/records');
    expect(reads).toHaveLength(1);
    expect(reads[0]?.query).toMatchObject({ offset: '980', count: 'true' });
    // A capped count: "Page N" alone, no last page, and "next" still goes on.
    await expectPage(50);
    expect(
      screen.getByRole('button', { name: 'Go to last page' }),
    ).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Go to next page' }));
    expect(await screen.findByText('SO-1001')).toBeInTheDocument();
    await expectPage(51);
    expect(lastQuery()?.count).toBeUndefined();
  });

  it('learns a total that grew since it was counted, and reaches the new last page', async () => {
    const user = userEvent.setup();
    const row = (id: string) => ({ ...records.items[0]!, id, number: id });
    // 45 records when the first page counts, 65 by the time the list turns pages.
    let size = 45;
    recordsFor = (query) => {
      const offset = Number(query.offset ?? 0);
      const items = Array.from(
        { length: Math.max(0, Math.min(20, size - offset)) },
        (_, index) => row(`SO-${offset + index + 1}`),
      );
      return {
        items,
        hasMore: offset + items.length < size,
        refs: { users: {}, units: {} },
        ...(offset === 0 || query.count === 'true'
          ? { total: size, totalCapped: false }
          : {}),
      };
    };
    await renderAt();
    await expectPage(1, 3);
    size = 65;
    await user.click(screen.getByRole('button', { name: 'Go to next page' }));
    expect(await screen.findByText('SO-21')).toBeInTheDocument();
    await expectPage(2, 3);
    await user.click(screen.getByRole('button', { name: 'Go to next page' }));
    // A full page with more after it, although the kept total ended on it: the same page is read again, counting.
    await expectPage(3, 4);
    const third = api.mock.calls
      .map(([call]) => call)
      .filter(
        (call) =>
          call.path === 'documents/orders/records' &&
          call.query?.offset === '40',
      )
      .map((call) => call.query?.count);
    expect(third).toEqual([undefined, 'true']);
    await user.click(
      await screen.findByRole('button', { name: 'Go to next page' }),
    );
    expect(await screen.findByText('SO-61')).toBeInTheDocument();
    // The new last page stays: nothing moves it back to the old one.
    await expectPage(4, 4);
    expect(search().get('page')).toBe('4');
    expect(
      await screen.findByRole('button', { name: 'Go to next page' }),
    ).toBeDisabled();
  });

  it('counts again on an empty page after records were deleted, and moves to the last page left', async () => {
    const user = userEvent.setup();
    const row = (id: string) => ({ ...records.items[0]!, id, number: id });
    let size = 45;
    recordsFor = (query) => {
      const offset = Number(query.offset ?? 0);
      const items = Array.from(
        { length: Math.max(0, Math.min(20, size - offset)) },
        (_, index) => row(`SO-${offset + index + 1}`),
      );
      return {
        items,
        hasMore: offset + items.length < size,
        refs: { users: {}, units: {} },
        ...(offset === 0 || query.count === 'true'
          ? { total: size, totalCapped: false }
          : {}),
      };
    };
    await renderAt();
    await expectPage(1, 3);
    size = 30;
    await user.click(screen.getByRole('button', { name: 'Go to last page' }));
    // Page 3 came back empty: counted again, the list goes to page 2, which is the last one now.
    expect(await screen.findByText('SO-30')).toBeInTheDocument();
    await expectPage(2, 2);
    expect(search().get('page')).toBe('2');
    expect(
      api.mock.calls
        .map(([call]) => call)
        .filter(
          (call) =>
            call.path === 'documents/orders/records' &&
            call.query?.offset === '40',
        )
        .map((call) => call.query?.count),
    ).toEqual([undefined, 'true']);
  });

  // perf-server.md, "Đợt 4": a list with nothing in its address reads its first page and the person's table settings
  // beside the type's description, not after it, so the description never holds them back.
  it('asks for the first page and the table settings while the description is still on its way', async () => {
    clearTableSettingsCache();
    const hold = Promise.withResolvers<void>();
    const calls: string[] = [];
    await renderWithApp(<DocumentListPage type='orders' />, {
      route: '/',
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: copy },
      fetch: answerApi(async (call: ApiCall) => {
        calls.push(call.path);
        if (call.path === 'documents/orders') await hold.promise;
        return api(call);
      }),
    });
    await waitFor(() => {
      expect(calls).toContain('documents/orders/records');
      expect(calls).toContain('me/tableSettings/documents.orders');
    });
    hold.resolve();
    expect(await screen.findByText('SO-1')).toBeInTheDocument();
    expect(calls.filter((path) => path === 'documents/orders/records')).toHaveLength(1);
  });

  it('shows a 403 on the type without a list', async () => {
    api.mockImplementationOnce(() =>
      Response.json({ error: { message: 'Forbidden' } }, { status: 403 }),
    );
    await renderWithApp(<DocumentListPage type='orders' />, {
      route: '/',
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: copy },
      fetch: answerApi(api),
    });
    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});

describe('document list on a phone', () => {
  it('adds a filter as on a desktop: it applies as it is typed and shows as a chip', async () => {
    stubViewport(true);
    const user = userEvent.setup();
    await renderAt();
    const editor = await addFilter('Customer', user);
    await user.type(
      within(editor).getByRole('textbox', { name: 'Value of Customer' }),
      'acme',
    );
    await waitFor(() =>
      expect(sentFilters().at(-1)).toEqual([
        { field: 'customerName', op: 'contains', value: 'acme' },
      ]),
    );
    await user.click(within(editor).getByRole('button', { name: 'Done' }));
    expect(chipTexts()).toEqual(['Customer acme']);
  });
});
