import {
  PageBreadcrumbProvider,
  usePageBreadcrumbLevels,
} from '@nocobase/app-client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation, useNavigate } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import DatabaseExplorerPage from '../../client/pages/settings/database-explorer/index.js';
import enUS from '../../client/locales/en-US.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const table = (name: string, extra: Record<string, unknown> = {}) => ({
  name,
  tableName: name,
  schema: 'main',
  kind: 'table',
  ...extra,
});
const detail = (
  name: string,
  fields: readonly Record<string, unknown>[] = [
    { name: `${name}_name`, type: 'string', nullable: true },
  ],
  extra: Record<string, unknown> = {},
) => ({
  data: {
    collection: {
      formatVersion: 1,
      name,
      collection: { kind: 'table', name, fields, ...extra },
      warnings: [],
    },
    metadata: null,
  },
});
const main = {
  name: 'main',
  isDefault: true,
  dialect: 'mysql',
  schemaManagement: 'managed',
};
const external = {
  name: 'external',
  isDefault: false,
  dialect: 'postgres',
  schemaManagement: 'external',
};
const apiError = (status: number, reason: string) =>
  Response.json(
    {
      error: {
        code: status,
        reason,
        domain: 'databaseExplorer',
        message: reason,
      },
    },
    { status },
  );

/** Drives the memory router the page renders under, as the browser's Back button and address bar would. */
function RouterProbe() {
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <>
      <button type='button' onClick={() => void navigate(-1)}>
        history back
      </button>
      <output data-testid='location'>{location.search}</output>
    </>
  );
}

/** Shows the trail the page declares, as the shell header would render it. */
function TrailProbe() {
  const levels = usePageBreadcrumbLevels();
  return (
    <output data-testid='trail'>{levels ? JSON.stringify(levels) : ''}</output>
  );
}

function mount(
  api: (call: ApiCall) => unknown,
  route = '/settings/database-explorer?browse=1',
) {
  return renderWithApp(
    <PageBreadcrumbProvider>
      <DatabaseExplorerPage />
      <RouterProbe />
      <TrailProbe />
    </PageBreadcrumbProvider>,
    {
      route,
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
    },
  );
}

const search = () =>
  new URLSearchParams(screen.getByTestId('location').textContent ?? '');
const tableList = () => screen.getByRole('list', { name: /^Tables in / });
const trail = () =>
  JSON.parse(screen.getByTestId('trail').textContent || 'null') as
    { label: string; to?: unknown }[] | null;
/** The table links Tab stops on. */
const tabStops = () =>
  within(tableList())
    .getAllByRole('link')
    .filter((link) => link.tabIndex === 0)
    .map((link) => link.textContent);

afterEach(() => {
  vi.unstubAllGlobals();
});

it('reads every page of tables, searches the whole list and shows key and reference information', async () => {
  const user = userEvent.setup();
  const tokens: (string | undefined)[] = [];
  await mount(({ path, query }) => {
    if (path.endsWith('/connections')) return { data: [main] };
    if (path.endsWith('/collections')) {
      const token = query.pageToken as string | undefined;
      tokens.push(token);
      return token === undefined
        ? { data: [table('orders')], meta: { nextPageToken: 'next' } }
        : { data: [table('customers', { title: 'Customers' })] };
    }
    if (path.endsWith('/collections/orders'))
      return detail(
        'orders',
        [
          { name: 'id', type: 'integer', nullable: false },
          { name: 'customerId', type: 'integer', nullable: false },
          { name: 'note', type: 'text' },
        ],
        {
          constraints: [
            { type: 'primary', fields: ['id'] },
            {
              type: 'foreignKey',
              fields: ['customerId'],
              references: { collection: 'customers', fields: ['id'] },
            },
          ],
        },
      );
    if (path.endsWith('/collections/customers')) return detail('customers');
    throw new Error(`Unexpected request: ${path}`);
  });

  expect(await screen.findByText('2 tables')).toBeInTheDocument();
  expect(tokens).toEqual([undefined, 'next']);
  await user.type(
    screen.getByRole('searchbox', { name: 'Search by table name or title' }),
    'cust',
  );
  expect(screen.getByText('1 of 2 tables matches')).toBeInTheDocument();
  expect(
    within(tableList()).queryByRole('link', { name: /orders/ }),
  ).not.toBeInTheDocument();
  expect(search().get('q')).toBe('cust');

  await user.clear(screen.getByRole('searchbox', { name: /Search by table/ }));
  await user.click(within(tableList()).getByRole('link', { name: 'orders' }));
  const fields = await screen.findByRole('table', { name: 'Fields of orders' });
  const id = within(fields).getByRole('row', { name: /^id/ });
  expect(within(id).getByText('Primary key')).toBeInTheDocument();
  expect(within(id).getByText('No')).toBeInTheDocument();
  expect(
    within(within(fields).getByRole('row', { name: /^note/ })).getByText(
      'Not reported',
    ),
  ).toBeInTheDocument();
  expect(
    within(
      within(fields).getByRole('row', { name: /^customerId/ }),
    ).queryByText('Primary key'),
  ).not.toBeInTheDocument();

  // A reference opens the referenced table in the same connection.
  await user.click(within(fields).getByRole('link', { name: 'customers' }));
  expect(
    await screen.findByRole('table', { name: 'Fields of customers' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('heading', { name: 'Customers' }),
  ).toBeInTheDocument();
  expect(search().get('table')).toBe('customers');

  await user.type(
    screen.getByRole('searchbox', { name: /Search by field/ }),
    'missing',
  );
  expect(screen.getByText('No results')).toBeInTheDocument();
  expect(search().get('fieldQ')).toBe('missing');
});

it('restores the browsing context from the URL and follows Back', async () => {
  const user = userEvent.setup();
  await mount(({ path }) => {
    if (path.endsWith('/connections')) return { data: [main, external] };
    if (path.endsWith('external/collections'))
      return { data: [table('contacts'), table('accounts')] };
    if (path.endsWith('/contacts')) return detail('contacts');
    if (path.endsWith('/accounts')) return detail('accounts');
    throw new Error(`Unexpected request: ${path}`);
  }, '/settings/database-explorer?connection=external&table=contacts&q=c&fieldQ=name');

  expect(
    await screen.findByRole('table', { name: 'Fields of contacts' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('combobox', { name: 'Connection' }),
  ).toHaveTextContent('external');
  expect(
    screen.getByRole('searchbox', { name: /Search by table/ }),
  ).toHaveValue('c');
  expect(
    screen.getByRole('searchbox', { name: /Search by field/ }),
  ).toHaveValue('name');
  expect(
    within(tableList()).getByRole('link', { name: 'contacts' }),
  ).toHaveAttribute('aria-current', 'true');

  await user.click(within(tableList()).getByRole('link', { name: 'accounts' }));
  expect(
    await screen.findByRole('table', { name: 'Fields of accounts' }),
  ).toBeInTheDocument();
  // Opening another table starts its own field search.
  expect(search().get('fieldQ')).toBeNull();

  await user.click(screen.getByRole('button', { name: 'history back' }));
  expect(
    await screen.findByRole('table', { name: 'Fields of contacts' }),
  ).toBeInTheDocument();
  expect(search().get('table')).toBe('contacts');
});

it('never shows a late response for a table that is no longer selected', async () => {
  const user = userEvent.setup();
  const slow = Promise.withResolvers<unknown>();
  await mount(({ path }) => {
    if (path.endsWith('/connections')) return { data: [main] };
    if (path.endsWith('/collections'))
      return { data: [table('orders'), table('customers')] };
    if (path.endsWith('/orders')) return slow.promise;
    if (path.endsWith('/customers')) return detail('customers');
    throw new Error(`Unexpected request: ${path}`);
  });
  await user.click(
    await within(
      await screen.findByRole('list', { name: /^Tables in / }),
    ).findByRole('link', { name: 'orders' }),
  );
  // While the fields load, the panel already names the table and holds its place.
  expect(screen.getByRole('heading', { name: 'orders' })).toBeInTheDocument();
  expect(
    screen.getByText('Loading').closest('[aria-busy="true"]'),
  ).not.toBeNull();
  await user.click(
    within(tableList()).getByRole('link', { name: 'customers' }),
  );
  await screen.findByRole('table', { name: 'Fields of customers' });
  await act(async () => slow.resolve(detail('orders')));
  expect(screen.queryByText('orders_name')).not.toBeInTheDocument();
  expect(screen.getByText('customers_name')).toBeInTheDocument();
});

it('clears the table selection when switching connections and ignores the old connection’s late list', async () => {
  const user = userEvent.setup();
  const slowMain = Promise.withResolvers<unknown>();
  let mainReads = 0;
  await mount(({ path }) => {
    if (path.endsWith('/connections')) return { data: [main, external] };
    if (path.endsWith('main/collections'))
      return ++mainReads === 1 ? { data: [table('orders')] } : slowMain.promise;
    if (path.endsWith('external/collections'))
      return { data: [table('contacts')] };
    if (path.endsWith('/orders')) return detail('orders');
    throw new Error(`Unexpected request: ${path}`);
  });
  await user.click(
    await within(
      await screen.findByRole('list', { name: 'Tables in main' }),
    ).findByRole('link', { name: 'orders' }),
  );
  await screen.findByRole('table', { name: 'Fields of orders' });

  await user.click(screen.getByRole('combobox', { name: 'Connection' }));
  await user.click(await screen.findByRole('option', { name: /external/ }));
  expect(
    await screen.findByRole('list', { name: 'Tables in external' }),
  ).toBeInTheDocument();
  expect(search().get('table')).toBeNull();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(
    screen.getByText('Select a table to view its fields.'),
  ).toBeInTheDocument();

  // Back to main starts a new read; switching away before it settles must not let it replace the newer list.
  await user.click(screen.getByRole('button', { name: 'history back' }));
  await user.click(screen.getByRole('button', { name: 'history back' }));
  await screen.findByText('Loading');
  await user.click(screen.getByRole('combobox', { name: 'Connection' }));
  await user.click(await screen.findByRole('option', { name: /external/ }));
  await screen.findByRole('list', { name: 'Tables in external' });
  await act(async () => slowMain.resolve({ data: [table('late_table')] }));
  expect(screen.queryByText('late_table')).not.toBeInTheDocument();
});

it('keeps the tables read before a failed page and offers to load them again', async () => {
  const user = userEvent.setup();
  let failing = true;
  await mount(({ path, query }) => {
    if (path.endsWith('/connections')) return { data: [main] };
    if (path.endsWith('/collections')) {
      if (query.pageToken === undefined)
        return { data: [table('orders')], meta: { nextPageToken: 'next' } };
      return failing
        ? new Response(null, { status: 500 })
        : { data: [table('customers')] };
    }
    throw new Error(`Unexpected request: ${path}`);
  });
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Loading stopped after 1 table; search covers these tables only.',
  );
  expect(
    within(tableList()).getByRole('link', { name: 'orders' }),
  ).toBeInTheDocument();
  failing = false;
  await user.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('2 tables')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('explains connections, tables and searches that have nothing to show', async () => {
  const user = userEvent.setup();
  await mount(({ path }) => {
    if (path.endsWith('/connections')) return { data: [main, external] };
    if (path.endsWith('main/collections')) return { data: [table('orders')] };
    if (path.endsWith('external/collections')) return { data: [] };
    if (path.endsWith('/orders')) return detail('orders', []);
    if (path.endsWith('/gone')) return apiError(404, 'COLLECTION_NOT_FOUND');
    throw new Error(`Unexpected request: ${path}`);
  }, '/settings/database-explorer?table=gone');
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'This table does not exist on the connection',
  );
  expect(
    screen.queryByRole('button', { name: 'Retry' }),
  ).not.toBeInTheDocument();

  await user.click(within(tableList()).getByRole('link', { name: 'orders' }));
  expect(
    await screen.findByText('This table has no fields'),
  ).toBeInTheDocument();

  await user.type(
    screen.getByRole('searchbox', { name: /Search by table/ }),
    'zzz',
  );
  expect(screen.getByText('No results')).toBeInTheDocument();

  await user.click(screen.getByRole('combobox', { name: 'Connection' }));
  await user.click(await screen.findByRole('option', { name: /external/ }));
  expect(
    await screen.findByText('This connection has no tables'),
  ).toBeInTheDocument();
});

it('reports a connection named in the URL that does not exist', async () => {
  await mount(({ path }) => {
    if (path.endsWith('/connections')) return { data: [main] };
    throw new Error(`Unexpected request: ${path}`);
  }, '/settings/database-explorer?connection=removed&table=orders');
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'This connection does not exist',
  );
  expect(
    screen.getByRole('combobox', { name: 'Connection' }),
  ).toHaveTextContent('Choose a connection');
});

it('offers retry for a failed or unavailable read and handles an empty connection list', async () => {
  let attempts = 0;
  const user = userEvent.setup();
  await mount(() =>
    ++attempts === 1 ? apiError(503, 'CONNECTION_UNAVAILABLE') : { data: [] },
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'The database is unavailable right now',
  );
  await user.click(screen.getByRole('button', { name: 'Retry' }));
  expect(
    await screen.findByText('No database connections are configured'),
  ).toBeInTheDocument();
});

it('explains forbidden access without offering a retry', async () => {
  await mount(() => new Response(null, { status: 403 }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'You do not have permission to browse databases',
  );
  expect(
    screen.queryByRole('button', { name: 'Retry' }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
});

it('asks to sign in again when the session has expired', async () => {
  await mount(({ path }) => {
    if (path.endsWith('/connections')) return { data: [main] };
    return new Response(null, { status: 401 });
  });
  expect(await screen.findByRole('alert')).toHaveTextContent('Session expired');
  expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
    'href',
    expect.stringMatching(/\/login$/u),
  );
});

it('moves through the table list with the keyboard', async () => {
  const user = userEvent.setup();
  await mount(({ path }) => {
    if (path.endsWith('/connections')) return { data: [main] };
    if (path.endsWith('/collections'))
      return { data: [table('alpha'), table('beta'), table('gamma')] };
    if (path.endsWith('/beta')) return detail('beta');
    throw new Error(`Unexpected request: ${path}`);
  });
  await screen.findByText('3 tables');
  // The list is one Tab stop, so Tab moves past it instead of through every table.
  expect(tabStops()).toEqual(['alpha']);
  await user.click(screen.getByRole('searchbox', { name: /Search by table/ }));
  await user.keyboard('{ArrowDown}');
  expect(
    within(tableList()).getByRole('link', { name: 'alpha' }),
  ).toHaveFocus();
  await user.keyboard('{ArrowDown}');
  expect(within(tableList()).getByRole('link', { name: 'beta' })).toHaveFocus();
  await user.keyboard('{End}');
  expect(
    within(tableList()).getByRole('link', { name: 'gamma' }),
  ).toHaveFocus();
  await user.keyboard('{ArrowUp}{Enter}');
  expect(
    await screen.findByRole('table', { name: 'Fields of beta' }),
  ).toBeInTheDocument();
  expect(tabStops()).toEqual(['beta']);
  await user.click(screen.getByRole('searchbox', { name: /Search by table/ }));
  await user.tab();
  expect(within(tableList()).getByRole('link', { name: 'beta' })).toHaveFocus();
  // The next Tab leaves the list rather than visiting the other tables.
  await user.tab();
  expect(tableList()).not.toContainElement(
    document.activeElement as HTMLElement,
  );
});

it('marks relations, keeps only notes about what is shown and names the open table in the trail', async () => {
  const user = userEvent.setup();
  await mount(({ path }) => {
    if (path.endsWith('/connections')) return { data: [main] };
    if (path.endsWith('/collections'))
      return { data: [table('orders'), table('customers')] };
    if (path.endsWith('/orders')) {
      const response = detail('orders', [
        { name: 'id', type: 'integer', nullable: false },
        { name: 'customer', type: 'belongsTo', target: 'customers' },
      ]);
      response.data.collection.warnings = [
        {
          code: 'PARTIAL',
          aspect: 'checkConstraints',
          message: 'Checks are partial.',
        },
        {
          code: 'UNSUPPORTED',
          aspect: 'comments',
          message: 'Comments are unsupported.',
        },
        {
          code: 'PARTIAL',
          aspect: 'foreignKeys',
          message: 'Foreign keys are partial.',
        },
      ] as never;
      return response;
    }
    throw new Error(`Unexpected request: ${path}`);
  });
  expect(trail()).toBeNull();
  await user.click(
    await within(
      await screen.findByRole('list', { name: /^Tables in / }),
    ).findByRole('link', { name: 'orders' }),
  );
  const fields = await screen.findByRole('table', { name: 'Fields of orders' });
  expect(
    within(within(fields).getByRole('row', { name: /^customer/ })).getByText(
      'Not applicable',
    ),
  ).toBeInTheDocument();
  expect(screen.getByText(/^1 inspection note/)).toBeInTheDocument();
  await user.click(screen.getByText(/^1 inspection note/));
  expect(screen.getByText('Foreign keys are partial.')).toBeInTheDocument();
  expect(screen.queryByText('Checks are partial.')).not.toBeInTheDocument();
  expect(
    screen.queryByText('Comments are unsupported.'),
  ).not.toBeInTheDocument();

  // The header's way back leads to this connection's tables, not out of the page.
  expect(trail()).toEqual([
    { label: 'System settings', to: '/settings' },
    {
      label: 'Database',
      to: {
        pathname: '/settings/database-explorer',
        search: '?browse=1&connection=main',
      },
    },
    { label: 'orders' },
  ]);
});

it('shows one level at a time on a narrow screen and returns to the table it came from', async () => {
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        matches: false,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
  const user = userEvent.setup();
  await mount(({ path }) => {
    if (path.endsWith('/connections')) return { data: [main] };
    if (path.endsWith('/collections'))
      return { data: [table('orders'), table('customers')] };
    if (path.endsWith('/orders')) return detail('orders');
    throw new Error(`Unexpected request: ${path}`);
  });
  await user.click(
    await within(
      await screen.findByRole('list', { name: /^Tables in / }),
    ).findByRole('link', { name: 'orders' }),
  );
  // Fields stack as compact blocks instead of a wide table, naming only what applies.
  const fields = await screen.findByRole('list', { name: 'Fields of orders' });
  expect(within(fields).getByText('orders_name')).toBeInTheDocument();
  expect(within(fields).getByText('Nullable')).toBeInTheDocument();
  expect(within(fields).queryByText('References')).toBeNull();
  // The introduction gives way to the fields.
  expect(
    screen.queryByText(
      'Browse the application’s database connections, tables and fields.',
    ),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'orders' })).toHaveFocus();

  await user.click(screen.getByRole('link', { name: 'All tables' }));
  expect(search().get('table')).toBeNull();
  expect(
    within(tableList()).getByRole('link', { name: 'orders' }),
  ).toHaveFocus();
});

it.each([
  ['sqlite', 'main', false],
  ['mysql', 'app', false],
  ['postgres', 'public', true],
  ['mssql', 'dbo', true],
  ['postgres', '', false],
])(
  'shows only applicable schema metadata for %s (%s)',
  async (dialect, schema, visible) => {
    await mount(({ path }) => {
      if (path.endsWith('/connections'))
        return { data: [{ ...main, dialect }] };
      if (path.endsWith('/collections'))
        return {
          data: [
            table('orders', {
              title: 'Orders',
              tableName: 'sales_orders',
              schema,
            }),
          ],
        };
      if (path.endsWith('/orders')) return detail('orders');
      throw new Error(`Unexpected request: ${path}`);
    }, '/settings/database-explorer?table=orders');

    await screen.findByRole('table', { name: 'Fields of orders' });
    const panel = screen.getByRole('region', { name: 'Orders' });
    expect(Boolean(within(panel).queryByText('Schema'))).toBe(visible);
    if (visible) expect(within(panel).getByText(schema)).toBeInTheDocument();
    expect(within(panel).getByText('sales_orders')).toBeInTheDocument();
    const link = within(tableList()).getByRole('link', { name: 'Orders' });
    expect(link).toHaveAttribute('title', 'Orders\norders\nsales_orders');
    expect(link).toHaveTextContent(/^Orders$/);
  },
);

it('keeps inspection notes collapsed until requested without hiding the fields', async () => {
  const user = userEvent.setup();
  await mount(({ path }) => {
    if (path.endsWith('/connections')) return { data: [main] };
    if (path.endsWith('/collections')) return { data: [table('orders')] };
    if (path.endsWith('/orders')) {
      const result = detail('orders');
      return {
        data: {
          ...result.data,
          collection: {
            ...result.data.collection,
            warnings: [
              {
                code: 'PARTIAL',
                message: 'Native defaults could not be inspected.',
              },
            ],
          },
        },
      };
    }
    throw new Error(`Unexpected request: ${path}`);
  }, '/settings/database-explorer?table=orders');

  const trigger = await screen.findByRole('button', {
    name: '1 inspection note',
  });
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(
    screen.queryByText('Native defaults could not be inspected.'),
  ).not.toBeInTheDocument();
  await user.click(trigger);
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  expect(
    screen.getByText('Native defaults could not be inspected.'),
  ).toBeVisible();
  expect(screen.getByRole('table', { name: 'Fields of orders' })).toBeVisible();
});

it('sorts the fields by any column and explains a field search that matches nothing', async () => {
  const user = userEvent.setup();
  await mount(({ path }) => {
    if (path.endsWith('/connections')) return { data: [main] };
    if (path.endsWith('/collections')) return { data: [table('orders')] };
    if (path.endsWith('/orders'))
      return detail('orders', [
        { name: 'total', type: 'decimal', nullable: true },
        { name: 'id', type: 'integer', nullable: false },
        { name: 'createdAt', type: 'datetime', nullable: false },
      ]);
    throw new Error(`Unexpected request: ${path}`);
  });
  await user.click(
    await within(
      await screen.findByRole('list', { name: /^Tables in / }),
    ).findByRole('link', { name: 'orders' }),
  );
  const fields = await screen.findByRole('table', { name: 'Fields of orders' });
  const names = () =>
    within(fields)
      .getAllByRole('row')
      .slice(1)
      .map(
        (row) => row.querySelector('td')?.textContent?.trim().split(/\s/)[0],
      );
  const heading = (name: string) =>
    within(fields).getByRole('columnheader', { name });

  // The definition's order until a heading is pressed; then ascending, descending and back.
  expect(names()).toEqual(['total', 'id', 'createdAt']);
  await user.click(within(heading('Field')).getByRole('button'));
  expect(heading('Field')).toHaveAttribute('aria-sort', 'ascending');
  expect(names()).toEqual(['createdAt', 'id', 'total']);
  await user.click(within(heading('Field')).getByRole('button'));
  expect(heading('Field')).toHaveAttribute('aria-sort', 'descending');
  expect(names()).toEqual(['total', 'id', 'createdAt']);
  await user.click(within(heading('Type')).getByRole('button'));
  expect(heading('Field')).toHaveAttribute('aria-sort', 'none');
  expect(names()).toEqual(['createdAt', 'total', 'id']);
  await user.click(within(heading('Nullable')).getByRole('button'));
  expect(names().at(-1)).toBe('total');

  await user.type(
    screen.getByRole('searchbox', {
      name: 'Search by field name, title or type',
    }),
    'zzz',
  );
  const empty = await screen.findByText(
    'No field name, title or type contains “zzz”.',
  );
  const state = empty.closest('[data-variant]') as HTMLElement;
  await user.click(within(state).getByRole('button', { name: 'Clear search' }));
  expect(
    await screen.findByRole('table', { name: 'Fields of orders' }),
  ).toBeVisible();
});

const physical = {
  data: {
    schema: {
      formatVersion: 1,
      name: 'orders',
      physical: {
        tableName: 'orders',
        schema: 'main',
        kind: 'table',
        columns: [
          {
            columnName: 'customer_id',
            ordinalPosition: 2,
            dataType: 'bigInt',
            nativeType: 'bigint',
            nullable: true,
            autoIncrement: false,
          },
          {
            columnName: 'id',
            ordinalPosition: 1,
            dataType: 'bigInt',
            nativeType: 'bigint',
            nullable: false,
            autoIncrement: true,
            default: { expression: 'nextval()' },
          },
        ],
        primaryKey: { name: 'orders_pkey', columns: ['id'] },
        uniqueConstraints: [{ name: 'uq_orders_code', columns: ['code'] }],
        indexes: [
          {
            name: 'ix_orders_customer',
            keys: [
              { columnName: 'customer_id' },
              { columnName: 'created_at', order: 'desc' },
            ],
            unique: false,
            partial: true,
            predicate: 'deleted_at is null',
          },
        ],
        foreignKeys: [
          {
            name: 'fk_orders_customer',
            columns: ['customer_id'],
            referencedCollection: { tableName: 'customers', schema: 'main' },
            referencedColumns: ['id'],
            onDelete: 'cascade',
          },
        ],
        checkConstraints: [{ name: 'ck_total', expression: 'total >= 0' }],
        inspection: {
          aspects: {
            columns: 'complete',
            primaryKey: 'complete',
            uniqueConstraints: 'complete',
            indexes: 'complete',
            foreignKeys: 'complete',
            checkConstraints: 'unsupported',
            comments: 'complete',
            viewDefinition: 'complete',
          },
          warnings: [],
        },
      },
    },
  },
};

// Application change (2026-11-22): the physical structure tab.
it('reads the physical structure only when its tab is opened and shows columns, keys, indexes and constraints', async () => {
  const user = userEvent.setup();
  const physicalReads: string[] = [];
  await mount(({ path }) => {
    if (path.endsWith('/connections')) return { data: [main] };
    if (path.endsWith('/collections')) return { data: [table('orders')] };
    if (path.endsWith('/collections/orders')) return detail('orders');
    if (path.endsWith('/collections/orders/physicalSchema')) {
      physicalReads.push(path);
      return physical;
    }
    throw new Error(`Unexpected request: ${path}`);
  }, '/settings/database-explorer?connection=main&table=orders');
  await screen.findByRole('tab', { name: 'Physical structure' });
  expect(physicalReads).toEqual([]);

  await user.click(screen.getByRole('tab', { name: 'Physical structure' }));
  const columns = await screen.findByRole('region', { name: /^Columns/ });
  // In ordinal order, the primary key and auto increment marked.
  const rows = within(columns).getAllByRole('row').slice(1);
  expect(rows[0]?.cells[0]).toHaveTextContent(/^id/u);
  expect(rows[1]?.cells[0]).toHaveTextContent(/^customer_id$/u);
  expect(rows[0]).toHaveTextContent('Primary key');
  expect(rows[0]).toHaveTextContent('Auto increment');
  expect(rows[0]).toHaveTextContent('nextval()');
  // A single-column reference is marked on its column.
  expect(rows[1]).toHaveTextContent('customers.id');
  expect(physicalReads).toHaveLength(1);

  const indexes = screen.getByRole('region', { name: /^Indexes/ });
  expect(indexes).toHaveTextContent('ix_orders_customer');
  expect(indexes).toHaveTextContent('customer_id, created_at desc');
  expect(indexes).toHaveTextContent('Partial');
  expect(indexes).toHaveTextContent('deleted_at is null');
  const constraints = screen.getByRole('region', { name: /^Constraints/ });
  expect(constraints).toHaveTextContent('customer_id → customers(id)');
  expect(constraints).toHaveTextContent('on delete cascade');
  expect(constraints).toHaveTextContent('total >= 0');
  expect(constraints).toHaveTextContent('uq_orders_code');
  // What the database could not inspect is said, behind a collapsed note.
  expect(screen.queryByRole('note')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '1 inspection note' }));
  expect(await screen.findByRole('note')).toHaveTextContent(
    'Check constraints: not supported by this database',
  );

  // Back to the fields without reading again.
  await user.click(screen.getByRole('tab', { name: 'Fields' }));
  expect(await screen.findByText('orders_name')).toBeInTheDocument();
});

it('explains a database that refuses to let the connection read its schema', async () => {
  const user = userEvent.setup();
  await mount(({ path }) => {
    if (path.endsWith('/connections')) return { data: [main] };
    if (path.endsWith('/collections')) return { data: [table('orders')] };
    if (path.endsWith('/collections/orders')) return detail('orders');
    if (path.endsWith('/physicalSchema'))
      return apiError(503, 'SCHEMA_READ_DENIED');
    throw new Error(`Unexpected request: ${path}`);
  }, '/settings/database-explorer?connection=main&table=orders');
  await user.click(
    await screen.findByRole('tab', { name: 'Physical structure' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'The database does not let this connection read its schema',
  );
  expect(
    screen.queryByRole('button', { name: 'Retry' }),
  ).not.toBeInTheDocument();
});

it('opens on the overview of the default connection and reaches the list of every table through "Browse all tables"', async () => {
  const user = userEvent.setup();
  await mount(({ path }) => {
    if (path.endsWith('/connections')) return { data: [main] };
    if (path.endsWith('/collections')) return { data: [table('orders')] };
    if (path.endsWith('technicalFigures/database'))
      return {
        data: {
          dialect: 'postgres',
          version: '16.2',
          sizeBytes: 1048576,
          tableCount: 1,
          bigTables: 0,
          connections: null,
          growth: null,
          tables: [{ name: 'orders', rows: 12, bytes: 8192 }],
        },
      };
    if (path.endsWith('systemStatus'))
      return new Response(null, { status: 403 });
    throw new Error(`Unexpected request: ${path}`);
  }, '/settings/database-explorer');
  const browse = await screen.findByRole('link', { name: 'Browse all tables' });
  expect(
    screen.queryByRole('list', { name: /^Tables in / }),
  ).not.toBeInTheDocument();
  await user.click(browse);
  expect(
    await screen.findByRole('list', { name: 'Tables in main' }),
  ).toBeInTheDocument();
  expect(search().get('browse')).toBe('1');
});
