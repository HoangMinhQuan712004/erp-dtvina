// Phase 6i (build-plan.md): the shared document list page and the DataTable filter and search it is built from,
// started from tests/client/page-harness.test.tsx. The page reads a type's description and its records through the
// real API client; the test answers those requests and checks the `filter` and `q` each change sends.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  DocumentListPage,
  type DocumentTypeDescription,
} from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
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
const api = vi.fn(({ method, path }: ApiCall) => {
  if (method === 'GET' && path === 'documents/orders')
    return { data: description };
  if (method === 'GET' && path === 'documents/orders/records')
    return {
      data: { refs: { users: {}, units: {} }, ...records, totalCapped: false },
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

async function renderAt(route = '/orders', quickFilters?: readonly string[]) {
  const view = await renderWithApp(
    <>
      <LocationProbe />
      <Routes>
        <Route
          path='/orders'
          element={
            <DocumentListPage type='orders' quickFilters={quickFilters} />
          }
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
    ).toHaveAttribute('placeholder', 'Search by Number, Customer');
    // The default quick filters: status, owner and creation date.
    expect(screen.getByRole('combobox', { name: 'Status' })).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Owner' })).toBeVisible();
    const toolbar = within(
      document.querySelector<HTMLElement>('[data-slot="data-table-toolbar"]')!,
    );
    expect(toolbar.getByRole('button', { name: 'Created' })).toBeVisible();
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

  it('sends a condition added, changed and removed in the popover', async () => {
    const user = userEvent.setup();
    await renderAt();
    await user.click(screen.getByRole('button', { name: 'Filter' }));
    const popover = await screen.findByRole('dialog', {
      name: 'Filter conditions',
    });
    // The field picker lists the document's fields, then the line table's under its title.
    await user.click(within(popover).getByRole('combobox', { name: 'Field' }));
    expect(await screen.findByText('Items')).toBeInTheDocument();
    await pickOption('Customer');
    await user.type(
      within(popover).getByRole('textbox', { name: 'Value of Customer' }),
      'acme',
    );
    await waitFor(() =>
      expect(sentFilters().at(-1)).toEqual([
        { field: 'customerName', op: 'contains', value: 'acme' },
      ]),
    );
    // One request per applied filter, not one per keystroke.
    expect(sentFilters()).toHaveLength(2);

    await user.click(
      within(popover).getByRole('combobox', {
        name: 'Comparison for Customer',
      }),
    );
    await pickOption('is');
    await waitFor(() =>
      expect(sentFilters().at(-1)).toEqual([
        { field: 'customerName', op: 'eq', value: 'acme' },
      ]),
    );
    expect(
      screen.getByRole('button', { name: 'Filter, 1 conditions applied' }),
    ).toBeInTheDocument();

    await user.click(
      within(popover).getByRole('button', { name: 'Remove condition 1' }),
    );
    await waitFor(() => expect(sentFilters().at(-1)).toBeUndefined());
  });

  it('filters on a line table field and marks an unfinished row without sending it', async () => {
    const user = userEvent.setup();
    await renderAt();
    await user.click(screen.getByRole('button', { name: 'Filter' }));
    const popover = await screen.findByRole('dialog', {
      name: 'Filter conditions',
    });
    await user.click(within(popover).getByRole('combobox', { name: 'Field' }));
    await pickOption('Amount');
    expect(
      within(popover).getByText('Not finished: fill in the value to apply it'),
    ).toBeVisible();
    const before = sentFilters().length;

    await user.click(
      within(popover).getByRole('button', { name: 'Add condition' }),
    );
    // A picked field names the picker ("Field: Amount"); the new line's is still empty.
    expect(
      within(popover).getByRole('combobox', { name: 'Field: Amount' }),
    ).toBeInTheDocument();
    await user.click(within(popover).getByRole('combobox', { name: 'Field' }));
    await pickOption('Product');
    await user.type(
      within(popover).getByRole('textbox', { name: 'Value of Product' }),
      'bolt',
    );
    await waitFor(() =>
      expect(sentFilters().at(-1)).toEqual([
        { field: 'items.product', op: 'contains', value: 'bolt' },
      ]),
    );
    // The amount row still has no value: it never reached the server.
    expect(sentFilters().slice(before)).toEqual([
      [{ field: 'items.product', op: 'contains', value: 'bolt' }],
    ]);
  });

  it('keeps a quick filter and its popover row in step both ways', async () => {
    const user = userEvent.setup();
    await renderAt('/orders', ['customerName', 'ownerId']);
    const quick = screen.getByRole('textbox', { name: 'Customer' });
    await user.type(quick, 'acme');
    await waitFor(() =>
      expect(sentFilters().at(-1)).toEqual([
        { field: 'customerName', op: 'contains', value: 'acme' },
      ]),
    );
    // "contains" switches to "exactly".
    await user.click(
      screen.getByRole('button', {
        name: 'Customer: matching contains, select to switch',
      }),
    );
    await waitFor(() =>
      expect(sentFilters().at(-1)).toEqual([
        { field: 'customerName', op: 'eq', value: 'acme' },
      ]),
    );

    await user.click(
      screen.getByRole('button', { name: 'Filter, 1 conditions applied' }),
    );
    const popover = await screen.findByRole('dialog', {
      name: 'Filter conditions',
    });
    const value = within(popover).getByRole('textbox', {
      name: 'Value of Customer',
    });
    expect(value).toHaveValue('acme');
    await user.clear(value);
    await user.type(value, 'beta');
    await waitFor(() =>
      expect(sentFilters().at(-1)).toEqual([
        { field: 'customerName', op: 'eq', value: 'beta' },
      ]),
    );
    expect(screen.getByRole('textbox', { name: 'Customer' })).toHaveValue(
      'beta',
    );
  });

  it('stores "Me" as a symbol on the URL, never the person’s id, and Back returns to the previous filter', async () => {
    const user = userEvent.setup();
    await renderAt();
    await user.click(screen.getByRole('combobox', { name: 'Owner' }));
    await pickOption('Me');
    await waitFor(() =>
      expect(sentFilters().at(-1)).toEqual([
        { field: 'ownerId', op: 'in', value: ['@me'] },
      ]),
    );
    await pickOption('An Nguyen');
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
    expect(
      screen.getByRole('button', { name: 'Created: Last 30 days' }),
    ).toBeVisible();
  });

  it('moves the cursor into the search box on "/", but not while typing in another field', async () => {
    const user = userEvent.setup();
    await renderAt('/orders', ['customerName']);
    const search = screen.getByRole('searchbox', { name: 'Search Orders' });
    const other = screen.getByRole('textbox', { name: 'Customer' });
    await user.click(other);
    await user.keyboard('/');
    expect(other).toHaveFocus();
    expect(other).toHaveValue('/');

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
  it('sends the conditions of the filter sheet only on "Apply"', async () => {
    stubViewport(true);
    const user = userEvent.setup();
    await renderAt();
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    const sheet = await screen.findByRole('dialog', { name: 'Filters' });
    await user.click(within(sheet).getByRole('combobox', { name: 'Field' }));
    await pickOption('Customer');
    await user.type(
      within(sheet).getByRole('textbox', { name: 'Value of Customer' }),
      'acme',
    );
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
    expect(sentFilters()).toEqual([undefined]);

    await user.click(within(sheet).getByRole('button', { name: 'Apply' }));
    await waitFor(() =>
      expect(sentFilters()).toEqual([
        undefined,
        [{ field: 'customerName', op: 'contains', value: 'acme' }],
      ]),
    );
    expect(
      screen.getByRole('button', { name: 'Filters, 1 applied' }),
    ).toBeInTheDocument();
  });
});
