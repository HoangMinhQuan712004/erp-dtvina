import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import NumberingPage from '../../client/pages/settings/numbering/index.js';
import NextNumberDrawer from '../../client/pages/settings/numbering/next-drawer.js';
import SeriesDrawer from '../../client/pages/settings/numbering/series-drawer.js';
import {
  buildPattern,
  DEFAULT_PIECES,
  filterFactsOf,
  parsePieces,
  samplePattern,
  splitPattern,
} from '../../client/pages/settings/numbering/model.js';
import enUS from '../../client/locales/en-US.js';
import { serializeConditions } from '../../client/components/data-table/index.js';

const namespace = '@nocobase/numbering-page-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

const series = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  type: 'invoice',
  pattern: `${id.toUpperCase()}-{YYYY}-{####}`,
  conditions: [{ field: 'kind', op: 'eq', value: id }],
  sortOrder: 1,
  reset: 'year',
  active: true,
  isDefault: false,
  used: false,
  next: `${id.toUpperCase()}-2026-0001`,
  nextValue: 1,
  periodKey: '2026',
  usedInPeriod: 41,
  capacity: 9999,
  nearlyFull: false,
  lastIssued: null,
  ...overrides,
});

const invoice = () => ({
  type: 'invoice',
  kind: 'document',
  title: 'Invoice',
  subsystem: 'sales',
  manualNumber: false,
  manualSetting: null,
  series: [
    series('hx', {
      pattern: 'HX-{YY}{MM}-{###}',
      reset: 'month',
      next: 'HX-2611-001',
      periodKey: '2026-11',
      usedInPeriod: 41,
      capacity: 9999,
      nearlyFull: false,
      lastIssued: null,
    }),
    series('hy', {
      conditions: [{ field: 'kind', op: 'in', value: ['Y', 'Z'] }],
      used: true,
      next: 'HY-2026-0042',
      nextValue: 42,
    }),
    series('invoice:default', {
      pattern: 'INVOICE-{YYYY}-{#####}',
      conditions: [],
      isDefault: true,
      used: true,
      next: 'INVOICE-2026-00007',
      nextValue: 7,
    }),
  ],
});

function LocationProbe(): ReactElement {
  const location = useLocation();
  return (
    <output data-testid='location'>{`${location.pathname}${location.search}`}</output>
  );
}

async function renderNumbering(
  route: string,
  answer: (call: ApiCall) => unknown = () => undefined,
) {
  const calls: ApiCall[] = [];
  await renderWithApp(
    <>
      <Routes>
        <Route path='/settings/numbering' element={<NumberingPage />}>
          <Route path='new' element={<SeriesDrawer />} />
          <Route path='edit/:seriesId' element={<SeriesDrawer />} />
          <Route path='next/:seriesId' element={<NextNumberDrawer />} />
        </Route>
        <Route path='/settings/audit/events' element={<p>audit</p>} />
      </Routes>
      <LocationProbe />
    </>,
    {
      route,
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        calls.push(call);
        const answered = answer(call);
        if (answered !== undefined) return answered;
        if (call.path === 'authorization/permissions')
          return { data: { unrestricted: true, permissions: [] } };
        // One call answers every type: the page is a single table.
        if (call.path === 'numbering/overview')
          return {
            data: [
              invoice(),
              {
                type: 'customer',
                kind: 'catalog',
                title: 'Customer',
                subsystem: 'sales',
                manualNumber: true,
                manualSetting: null,
                series: [
                  series('customer:default', {
                    type: 'customer',
                    pattern: 'KH-{#####}',
                    conditions: [],
                    isDefault: true,
                    reset: 'never',
                    next: 'KH-00012',
                    nextValue: 12,
                  }),
                ],
              },
            ],
          };
        if (call.path === 'numbering/types/invoice' && call.method === 'GET')
          return { data: invoice() };
        // The type's description is refused: the editor falls back to a field-name box.
        if (call.path === 'documents/invoice')
          return new Response(null, { status: 403 });
        if (call.path === 'numbering/types/invoice/preview')
          return { data: { number: 'HD-2611-001' } };
        return new Response(null, { status: 204 });
      }),
    },
  );
  return calls;
}

const writes = (calls: readonly ApiCall[]) =>
  calls.filter(
    (call) =>
      call.method !== 'GET' &&
      !call.path.endsWith('/preview') &&
      call.path !== 'authorization/permissions',
  );

afterEach(() => vi.unstubAllGlobals());

describe('document numbering', () => {
  it('splits a pattern into fixed text, codes and the counter', () => {
    expect(splitPattern('HD-{YY}{MM}-{###}')).toEqual([
      { kind: 'text', text: 'HD-' },
      { kind: 'code', code: 'YY' },
      { kind: 'code', code: 'MM' },
      { kind: 'text', text: '-' },
      { kind: 'counter', digits: 3 },
    ]);
  });

  it('builds a pattern from pieces, reads it back and shows a sample number', () => {
    const pieces = {
      ...DEFAULT_PIECES,
      prefix: 'HD',
      year: 'YY' as const,
      month: true,
      digits: 3,
    };
    const pattern = buildPattern(pieces);
    expect(parsePieces(pattern)).toEqual(pieces);
    // A pattern the pieces cannot rebuild stays in "type the pattern" mode.
    expect(parsePieces('{#####}-{YYYY}-X')).toBeUndefined();
    expect(samplePattern('HD-{YY}-{MM}-{###}', '2026-11-21')).toBe(
      'HD-26-11-001',
    );
  });

  it('shows every type in one table, its patterns in the order they are tried', async () => {
    const user = userEvent.setup();
    const calls = await renderNumbering('/settings/numbering');
    // No type to pick first: the invoice and its three patterns are on the page at once.
    await waitFor(() =>
      expect(document.querySelector('[data-series="hx"]')).not.toBeNull(),
    );
    const rows = Array.from(
      document.querySelectorAll<HTMLElement>('[data-series]'),
    );
    expect(rows.map((row) => row.dataset.series)).toEqual([
      'hx',
      'hy',
      'invoice:default',
    ]);
    // Conditions read as words once the type's description has answered (refused here: the field's own name is the
    // words); the default pattern applies to every other case.
    await waitFor(() => expect(rows[1]).toHaveTextContent('kind is one of Y, Z'));
    expect(rows[2]).toHaveTextContent('Every other case');
    // The next number is the big text of each row.
    expect(rows[1]).toHaveTextContent('HY-2026-0042');
    // How many numbers each pattern issued this period is a column of its own; none is nearly out.
    expect(rows[1]).toHaveTextContent('41');
    expect(
      screen.queryByTestId('numbering-nearly-full'),
    ).not.toBeInTheDocument();
    expect(
      calls.filter((call) => call.path === 'numbering/overview'),
    ).toHaveLength(1);

    // Typing a number by hand is one switch in the type's row.
    await screen.findByRole('switch', {
      name: /Allow typed numbers: Invoice/u,
    });
    await waitFor(() =>
      expect(
        screen.getByRole('switch', { name: /Allow typed numbers: Invoice/u }),
      ).not.toHaveAttribute('aria-disabled', 'true'),
    );
    await user.click(
      screen.getByRole('switch', { name: /Allow typed numbers: Invoice/u }),
    );
    await waitFor(() =>
      expect(writes(calls)).toContainEqual(
        expect.objectContaining({
          method: 'PUT',
          path: 'numbering/types/invoice/settings',
          json: { manualNumber: true },
        }),
      ),
    );
  });

  it('shows no field or choice codes while the type is still being read', async () => {
    let described!: () => void;
    const released = new Promise<void>((resolve) => {
      described = resolve;
    });
    // Two patterns: a type with several patterns lists each as its own row, and only those rows say when they apply.
    const payment = {
      ...invoice(),
      series: [
        series('pt', {
          pattern: 'PT-{YYYY}-{#####}',
          conditions: [{ field: 'paymenttype', op: 'eq', value: 'receive' }],
        }),
        series('invoice:default', {
          pattern: 'IV-{#####}',
          conditions: [],
          isDefault: true,
          reset: 'never',
        }),
      ],
    };
    await renderNumbering('/settings/numbering', (call) => {
      if (call.path === 'numbering/overview') return { data: [payment] };
      // The type's description (its field names and choice names) arrives only once `released` resolves.
      if (call.path === 'documents/invoice')
        return released.then(() => ({
          data: {
            fields: [
              {
                name: 'paymenttype',
                title: 'Loại thanh toán',
                common: false,
                type: 'string',
                // The server sends translation keys for choice names; `receive` reads as the key's text.
                options: [
                  { value: 'receive', title: 'numbering.admin.values.true' },
                  { value: 'pay', title: 'numbering.admin.values.false' },
                ],
              },
            ],
          },
        }));
      return undefined;
    });
    await waitFor(() =>
      expect(document.querySelector('[data-series="pt"]')).not.toBeNull(),
    );
    const row = document.querySelector<HTMLElement>('[data-series="pt"]')!;
    // Waiting: a grey bar stands where the condition's words will be; the codes never show.
    expect(
      row.querySelector('[data-slot="condition-summary-loading"]'),
    ).not.toBeNull();
    expect(row).not.toHaveTextContent('paymenttype');
    expect(row).not.toHaveTextContent('receive');
    // Once the names arrive, the condition reads as words.
    described();
    await waitFor(() => expect(row).toHaveTextContent('Yes'));
    expect(row).not.toHaveTextContent('paymenttype');
    expect(
      row.querySelector('[data-slot="condition-summary-loading"]'),
    ).toBeNull();
  });

  it('warns when a pattern is nearly out of numbers', async () => {
    await renderNumbering('/settings/numbering', (call) => {
      if (call.path !== 'numbering/overview') return undefined;
      const full = invoice();
      return {
        data: [
          {
            ...full,
            series: full.series.map((item, index) =>
              index === 1
                ? {
                    ...item,
                    usedInPeriod: 950,
                    capacity: 999,
                    nearlyFull: true,
                  }
                : item,
            ),
          },
        ],
      };
    });
    expect(await screen.findAllByTestId('numbering-nearly-full')).toHaveLength(
      1,
    );
  });

  it('keeps catalogs under their own filter and finds a type by search', async () => {
    const user = userEvent.setup();
    await renderNumbering('/settings/numbering');
    await waitFor(() =>
      expect(document.querySelector('[data-series="hx"]')).not.toBeNull(),
    );
    expect(screen.queryByText('KH-00012')).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /Catalog/u }));
    expect(await screen.findByText('KH-00012')).toBeInTheDocument();
    // A type with one pattern shows its number and how it restarts in its own row.
    expect(document.querySelector('[data-type="customer"]')).toHaveTextContent(
      'No restart',
    );
    await user.type(screen.getByRole('searchbox'), 'invoice');
    expect(await screen.findByText('HY-2026-0042')).toBeInTheDocument();
    expect(screen.queryByText('KH-00012')).not.toBeInTheDocument();
  });

  it('reorders, stops and deletes patterns from their menus', async () => {
    const user = userEvent.setup();
    const calls = await renderNumbering('/settings/numbering');
    const menu = async (pattern: string) => {
      await user.click(
        await screen.findByRole('button', { name: `Actions for ${pattern}` }),
      );
      return screen.findByRole('menu');
    };

    await user.click(
      within(await menu('HY-{YYYY}-{####}')).getByRole('menuitem', {
        name: 'Move up',
      }),
    );
    await waitFor(() =>
      expect(writes(calls).at(-1)).toMatchObject({
        method: 'PUT',
        path: 'numbering/types/invoice/order',
        json: { ids: ['hy', 'hx'] },
      }),
    );

    // A pattern that issued numbers is stopped, never deleted.
    const used = await menu('HY-{YYYY}-{####}');
    expect(
      within(used).queryByRole('menuitem', { name: 'Delete' }),
    ).not.toBeInTheDocument();
    await user.click(
      within(used).getByRole('menuitem', { name: 'Stop using' }),
    );
    await waitFor(() =>
      expect(writes(calls).at(-1)).toMatchObject({
        method: 'PATCH',
        path: 'numbering/series/hy',
        json: { active: false },
      }),
    );
    await user.keyboard('{Escape}');

    await user.click(
      within(await menu('HX-{YY}{MM}-{###}')).getByRole('menuitem', {
        name: 'Delete',
      }),
    );
    const confirm = await screen.findByRole('alertdialog');
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(writes(calls).at(-1)).toMatchObject({
        method: 'DELETE',
        path: 'numbering/series/hx',
      }),
    );
  });

  it('sets the next number no lower than the period’s current one', async () => {
    const user = userEvent.setup();
    const calls = await renderNumbering(
      '/settings/numbering/next/hy?type=invoice&date=2026-11-21',
    );
    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText('HY-2026-0042')).toBeInTheDocument();
    const input = within(drawer).getByRole('textbox', {
      name: 'New next number',
    });
    await user.type(input, '10');
    await user.click(within(drawer).getByRole('button', { name: 'Set' }));
    expect(
      await within(drawer).findByText(
        'Choose 42 or higher: numbers below it may already be issued in this period.',
      ),
    ).toBeInTheDocument();
    expect(writes(calls)).toEqual([]);

    await user.clear(input);
    await user.type(input, '100');
    await user.click(within(drawer).getByRole('button', { name: 'Set' }));
    await waitFor(() =>
      expect(writes(calls).at(-1)).toMatchObject({
        method: 'PUT',
        path: 'numbering/series/hy/next',
        json: { next: 100, date: '2026-11-21' },
      }),
    );
  });

  it('builds the new pattern from pieces and previews it', async () => {
    const user = userEvent.setup();
    const calls = await renderNumbering(
      '/settings/numbering/new?type=invoice',
      (call) =>
        call.path === 'numbering/types/invoice/series'
          ? { data: series('hd') }
          : undefined,
    );
    const drawer = await screen.findByRole('dialog');
    const prefix = await within(drawer).findByRole('textbox', {
      name: 'Prefix',
    });
    // Nothing is asked of the server while the prefix is empty (it would answer 400).
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(calls.filter((call) => call.path.endsWith('/preview'))).toEqual([]);
    await user.type(prefix, 'HD');
    // The preview follows the pieces at once, before the server answers.
    await waitFor(() =>
      expect(
        calls.filter((call) => call.path.endsWith('/preview')).at(-1)?.json,
      ).toMatchObject({ pattern: expect.stringMatching(/^HD-/u) }),
    );
    expect(
      within(drawer).getByRole('button', { name: /^Save/u }),
    ).toBeEnabled();
  });

  it('explains a list with no types', async () => {
    await renderNumbering('/settings/numbering', (call) =>
      call.path === 'numbering/overview' ? { data: [] } : undefined,
    );
    expect(
      await screen.findByText('No document types or catalogs yet'),
    ).toBeInTheDocument();
  });

  describe('filter', () => {
    const stock = () => ({
      type: 'receipt',
      kind: 'document',
      title: 'Receipt',
      subsystem: 'stock',
      manualNumber: true,
      manualSetting: null,
      series: [
        series('receipt:default', {
          type: 'receipt',
          pattern: 'PN-{YYYY}{MM}-{####}',
          conditions: [],
          isDefault: true,
          reset: 'day',
          usedInPeriod: 0,
          nearlyFull: true,
        }),
      ],
    });
    const overview = (call: ApiCall) =>
      call.path === 'numbering/overview'
        ? { data: [invoice(), stock()] }
        : undefined;
    const url = (...conditions: Parameters<typeof serializeConditions>[0]) =>
      `/settings/numbering?filter=${encodeURIComponent(serializeConditions(conditions) ?? '')}`;
    const shown = () =>
      Array.from(document.querySelectorAll<HTMLElement>('[data-type]')).map(
        (row) => row.dataset.type,
      );

    it('reads what a type is from the overview alone', () => {
      expect(filterFactsOf(invoice() as never)).toEqual({
        module: 'sales',
        resets: ['month', 'year'],
        manual: 'off',
        status: ['several', 'used'],
      });
      expect(filterFactsOf(stock() as never)).toEqual({
        module: 'stock',
        resets: ['day'],
        manual: 'on',
        status: ['nearlyFull', 'unused'],
      });
    });

    it('keeps only the types of a module, from the address, without a request', async () => {
      const calls = await renderNumbering(
        url({ field: 'module', op: 'in', value: ['stock'] }),
        overview,
      );
      await waitFor(() => expect(shown()).toEqual(['receipt']));
      expect(
        calls.filter((call) => call.path === 'numbering/overview'),
      ).toHaveLength(1);
    });

    it('filters on the reset rhythm, the manual switch and the status', async () => {
      await renderNumbering(
        url({ field: 'reset', op: 'in', value: ['month'] }),
        overview,
      );
      await waitFor(() => expect(shown()).toEqual(['invoice']));
      await renderNumbering(
        url({ field: 'manual', op: 'in', value: ['on'] }),
        overview,
      );
      await waitFor(() => expect(shown()).toContain('receipt'));
    });

    it('says so and offers "Clear filters" when nothing matches, and the address loses the filter', async () => {
      const user = userEvent.setup();
      await renderNumbering(
        url(
          { field: 'status', op: 'in', value: ['nearlyFull'] },
          { field: 'module', op: 'in', value: ['sales'] },
        ),
        overview,
      );
      expect(
        await screen.findByText('No type matches the filter.'),
      ).toBeInTheDocument();
      expect(screen.getByTestId('location').textContent).toContain('filter=');
      const clear = screen
        .getAllByRole('button', { name: 'Clear filters' })
        .at(-1) as HTMLElement;
      await user.click(clear);
      await waitFor(() =>
        expect(screen.getByTestId('location').textContent).not.toContain(
          'filter=',
        ),
      );
      await waitFor(() => expect(shown()).toContain('invoice'));
    });

    it('keeps "Danh mục" on the address and filters inside it', async () => {
      await renderNumbering('/settings/numbering?kind=catalog');
      await waitFor(() => expect(shown()).toEqual(['customer']));
    });
  });
});
