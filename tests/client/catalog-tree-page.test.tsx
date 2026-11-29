// The "Cây" view of a tree catalog, drawn by the shared DataTable (docs/design/accounting-ui.md, section 1;
// components.md, "Tree data is a DataTable"): the roots, opening and closing a branch with a skeleton while it is read,
// a search that opens the branches above the hit and picks it with the keyboard, and no auto code on an account.
// Driven through the chart of accounts with the real route definitions, started from tests/client/page-harness.test.tsx.
import type {
  AppClientRegisteredRoute,
  AppClientRouteDefinition,
} from '@nocobase/app-client/plugins';
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import { clearDrawerSettingsCache } from '../../client/hooks/use-drawer-settings.js';
import enUS from '../../client/locales/en-US.js';
import { CATALOG_CONFIGS } from '../../client/pages/catalogs/config.js';
import { catalogModule } from '../../client/pages/catalogs/modules.js';
import { catalogRoutes } from '../../client/pages/catalogs/routes.js';
import { RouteTreeProvider } from '../../client/routing/route-context.js';
import { renderRouteTree } from '../../client/routing/route-tree.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const LOAD = { timeout: 10_000 };

const choice = (name: string, options: [string, string][]) => ({
  name,
  title: `catalogs.fields.${name}`,
  common: false,
  type: 'choice' as const,
  required: false,
  filterable: true,
  searchable: false,
  options: options.map(([value, title]) => ({ value, title })),
});
const text = (name: string) => ({
  name,
  title: `catalogs.fields.${name}`,
  common: false,
  type: 'string' as const,
  required: name === 'name',
  filterable: true,
  searchable: name === 'name' || name === 'accountNumber',
});

const description: DocumentTypeDescription = {
  key: 'account',
  kind: 'catalog',
  title: 'catalogs.types.account',
  subsystem: 'accounting',
  statuses: [],
  fields: [
    text('code'),
    text('name'),
    text('accountNumber'),
    choice('rootType', [
      ['asset', 'catalogs.options.rootType.asset'],
      ['liability', 'catalogs.options.rootType.liability'],
    ]),
    choice('accountType', [
      ['bank', 'catalogs.options.accountType.bank'],
      ['receivable', 'catalogs.options.accountType.receivable'],
    ]),
  ],
  lines: [],
};

const node = (
  id: string,
  name: string,
  over: Record<string, unknown> = {},
) => ({
  id,
  code: `TK-${id}`,
  name,
  active: true,
  isGroup: false,
  parentId: null,
  hasChildren: false,
  number: null,
  values: {},
  ...over,
});

const roots = [
  node('a', 'Assets', {
    isGroup: true,
    hasChildren: true,
    values: { rootType: 'asset' },
  }),
  node('l', 'Liabilities', {
    isGroup: true,
    hasChildren: true,
    values: { rootType: 'liability' },
  }),
];
const groups = [
  node('a11', 'Cash and banks', {
    isGroup: true,
    hasChildren: true,
    parentId: 'a',
    number: '11',
  }),
];
const leaves = [
  node('a1121', 'Bank VND', {
    parentId: 'a11',
    number: '1121',
    values: { accountType: 'bank' },
  }),
];
const chain = [roots[0], groups[0]];

let release: (() => void) | undefined;
let held: Promise<void> | undefined;
let searched: string[] = [];

const api = vi.fn(async (call: ApiCall) => {
  const { method, path } = call;
  if (path === 'authorization/permissions')
    return {
      data: {
        unrestricted: false,
        permissions: [
          {
            resource: { type: 'composite', id: 'doc.account' },
            actions: ['read', 'create', 'update', 'delete'],
          },
        ],
      },
    };
  if (path.startsWith('me/tableSettings/')) {
    if (method === 'GET') return { data: null };
    return new Response(null, { status: 204 });
  }
  if (method === 'GET' && path === 'documents/account')
    return { data: description };
  if (method === 'GET' && path === 'documents/account/tree/children') {
    const parent = (call.query as { parent?: string } | undefined)?.parent;
    if (parent === 'a') await held;
    const items = !parent
      ? roots
      : parent === 'a'
        ? groups
        : parent === 'a11'
          ? leaves
          : [];
    return { data: { items, hasMore: false } };
  }
  if (method === 'GET' && path === 'documents/account/records') {
    searched.push(String((call.query as { q?: string } | undefined)?.q));
    return {
      data: {
        items: [
          { id: 'a1121', name: 'Bank VND', accountNumber: '1121' },
          { id: 'a1122', name: 'Bank USD', accountNumber: '1122' },
        ],
        total: 2,
        totalCapped: false,
        hasMore: false,
        refs: {},
      },
    };
  }
  if (method === 'GET' && path.endsWith('/ancestors')) return { data: chain };
  return new Response(null, { status: 404 });
});

function register(
  definition: AppClientRouteDefinition,
  base: string,
): AppClientRegisteredRoute {
  const source = definition as unknown as AppClientRegisteredRoute & {
    children?: AppClientRouteDefinition[];
  };
  const path = `${base}/${String(source.path).replace(/^\//u, '')}`;
  return {
    ...source,
    id: `test:${source.name}`,
    path,
    authz: 'skip',
    packageName: packageMetadata.name,
    source: 'application',
    children: source.children?.map((child) => register(child, path)),
  };
}

const place = catalogModule('accounting')
  .groups.flatMap((group) => group.places)
  .find((item) => item.key === 'account')!;
const account = register(
  catalogRoutes(place, CATALOG_CONFIGS.account!),
  '/accounting',
);
const routes: AppClientRegisteredRoute[] = [
  {
    id: 'test:accounting',
    name: 'accounting',
    path: '/accounting',
    auth: 'required',
    authz: 'skip',
    packageName: packageMetadata.name,
    source: 'application',
    children: [account],
  },
];

beforeEach(() => {
  api.mockClear();
  searched = [];
  held = undefined;
  release = undefined;
  clearDrawerSettingsCache();
  window.localStorage.clear();
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: 1440,
  });
  vi.stubGlobal('matchMedia', (query: string) => {
    const max = /max-width:\s*(\d+)/u.exec(query);
    return {
      matches: max ? window.innerWidth <= Number(max[1]) : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    };
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function renderAccounts() {
  const user = userEvent.setup();
  await renderWithApp(
    <RouteTreeProvider routes={routes}>
      <Routes>{renderRouteTree(routes)}</Routes>
    </RouteTreeProvider>,
    {
      route: '/accounting/accounts',
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
      services(app) {
        app.container.singleton(
          authorizationClientToken,
          (resolver) =>
            new AuthorizationClient(resolver.resolve(apiClientToken)),
        );
      },
    },
  );
  return user;
}

const treeRow = (id: string) =>
  document.querySelector<HTMLElement>(`[data-tree-row="${id}"]`);

describe('the tree view of the chart of accounts', () => {
  it('draws the roots as rows of the shared table, with no auto code', async () => {
    await renderAccounts();
    const grid = await screen.findByRole('treegrid', {}, LOAD);
    await waitFor(() => expect(treeRow('a')).not.toBeNull(), LOAD);
    expect(
      within(grid)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual(expect.arrayContaining(['Name', 'Account type']));
    // Out of use accounts are hidden, so a column of "In use" is not drawn until the chip shows them (R4 job 3).
    expect(
      within(grid).queryByRole('columnheader', { name: 'Status' }),
    ).toBeNull();
    // The number stands in the tree column ("1121 Bank deposit"), never in a column of its own (owner, 2026-11-28).
    expect(
      within(grid).queryByRole('columnheader', { name: /Account number/u }),
    ).toBeNull();
    // The account is told apart by its number: neither a "Code" column nor an auto code is drawn.
    expect(
      within(grid).queryByRole('columnheader', { name: /^Code$/u }),
    ).toBeNull();
    expect(screen.queryByText('TK-a')).toBeNull();
    expect(treeRow('a')).toHaveAttribute('aria-level', '1');
    expect(treeRow('a')).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens a branch with skeleton rows while it is read, then closes it', async () => {
    held = new Promise((resolve) => {
      release = resolve;
    });
    const user = await renderAccounts();
    await user.click(
      await screen.findByRole('button', { name: 'Expand Assets' }, LOAD),
    );
    await waitFor(() =>
      expect(document.querySelectorAll('tr[aria-busy="true"]')).toHaveLength(3),
    );
    release?.();
    await waitFor(() => expect(treeRow('a11')).not.toBeNull(), LOAD);
    expect(treeRow('a11')).toHaveAttribute('aria-level', '2');
    expect(treeRow('a')).toHaveAttribute('aria-expanded', 'true');
    expect(document.querySelectorAll('tr[aria-busy="true"]')).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Collapse Assets' }));
    await waitFor(() => expect(treeRow('a11')).toBeNull());
    // Opened again, the branch is not read twice.
    const reads = () =>
      api.mock.calls.filter(
        ([call]) => call.path === 'documents/account/tree/children',
      ).length;
    const before = reads();
    await user.click(screen.getByRole('button', { name: 'Expand Assets' }));
    await waitFor(() => expect(treeRow('a11')).not.toBeNull());
    expect(reads()).toBe(before);
  });

  it('narrows the tree to the matches of a search, the branches above them open and the others hidden (R4 job 3)', async () => {
    const user = await renderAccounts();
    await screen.findByRole('treegrid', {}, LOAD);
    await waitFor(() => expect(treeRow('l')).not.toBeNull(), LOAD);
    const box = screen.getByRole('combobox', { name: /Search/u });
    await user.type(box, '1121');
    // No pick list on a desktop: the tree itself shows the hit and the nodes above it, open.
    await waitFor(() => expect(treeRow('a1121')).not.toBeNull(), LOAD);
    expect(searched).toContain('1121');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(treeRow('a')).toHaveAttribute('aria-expanded', 'true');
    expect(treeRow('a11')).toHaveAttribute('aria-expanded', 'true');
    expect(treeRow('a1121')).toHaveAttribute('aria-level', '3');
    // What does not lead to a hit is hidden.
    expect(treeRow('l')).toBeNull();
    // The use column draws the account's use as a chip.
    expect(within(treeRow('a1121')!).getByText('Bank')).toBeVisible();
    // Clearing the search brings every root back.
    await user.clear(box);
    await waitFor(() => expect(treeRow('l')).not.toBeNull(), LOAD);
  });

  it("filters through the table's own Filter button and puts expand all and collapse all on the toolbar, not in a heading", async () => {
    await renderAccounts();
    await screen.findByRole('treegrid', {}, LOAD);
    await waitFor(() => expect(treeRow('a')).not.toBeNull(), LOAD);
    // No filter control of its own on the toolbar: the one "Filter" button, as on the flat table.
    expect(
      screen.queryByRole('combobox', { name: 'Filter by root type' }),
    ).toBeNull();
    expect(screen.queryByRole('checkbox', { name: /out of use/u })).toBeNull();
    const heading = screen.getByRole('columnheader', { name: /Name/u });
    expect(
      within(heading).queryByRole('button', { name: 'Expand all' }),
    ).toBeNull();
    const toolbar = document.querySelector<HTMLElement>(
      '[data-slot="data-table-toolbar"]',
    )!;
    expect(
      within(toolbar).getByRole('button', { name: 'Expand all' }),
    ).toBeEnabled();
    expect(
      within(toolbar).getByRole('button', { name: 'Collapse all' }),
    ).toBeEnabled();
    expect(screen.getByRole('button', { name: /^Filter/u })).toBeVisible();
  });
});
