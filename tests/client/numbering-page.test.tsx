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
import NextNumberDialog from '../../client/pages/settings/numbering/next-dialog.js';
import SeriesDialog from '../../client/pages/settings/numbering/series-dialog.js';
import { splitPattern } from '../../client/pages/settings/numbering/model.js';
import enUS from '../../client/locales/en-US.js';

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

const refusal = (reason: string, field?: string) =>
  Response.json(
    {
      error: {
        code: 400,
        reason,
        domain: 'numbering',
        message: `server text for ${reason}`,
        ...(field
          ? { fieldViolations: [{ field, description: 'server text' }] }
          : {}),
      },
    },
    { status: 400 },
  );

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
          <Route path='new' element={<SeriesDialog />} />
          {/* A row's menu opens the dialogs alone; the pattern's drawer stacks them on it (routes.ts). */}
          <Route path='edit/:seriesId' element={<SeriesDialog />} />
          <Route path='next/:seriesId' element={<NextNumberDialog />} />
          <Route path=':seriesId/edit' element={<SeriesDialog />} />
          <Route path=':seriesId/next' element={<NextNumberDialog />} />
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
        if (call.path === 'numbering/types')
          return {
            data: [
              {
                type: 'invoice',
                kind: 'document',
                title: 'Invoice',
                subsystem: 'sales',
              },
              {
                type: 'customer',
                kind: 'catalog',
                title: 'Customer',
                subsystem: 'sales',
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

const location = () => screen.getByTestId('location').textContent ?? '';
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

  it('lists the types and shows a type’s patterns in the order they are tried', async () => {
    const user = userEvent.setup();
    const calls = await renderNumbering('/settings/numbering');
    expect(await screen.findByText('Choose a type')).toBeInTheDocument();
    await user.click(await screen.findByRole('link', { name: /Invoice/u }));
    expect(location()).toBe('/settings/numbering?type=invoice');

    const list = await screen.findByRole('list', {
      name: 'Patterns of Invoice',
    });
    const rows = within(list).getAllByRole('listitem');
    expect(rows.map((row) => row.dataset.series)).toEqual([
      'hx',
      'hy',
      'invoice:default',
    ]);
    // The default pattern is last, applies to everything else, and cannot be dragged.
    expect(rows[2]).toHaveTextContent('Default');
    expect(rows[2]).toHaveTextContent('Every other record');
    expect(
      within(rows[2]).queryByRole('button', { name: /Drag to reorder/u }),
    ).not.toBeInTheDocument();
    // Conditions read as words, the next number with its period, a used pattern says so.
    expect(rows[1]).toHaveTextContent('kind is one of Y, Z');
    expect(rows[0]).toHaveTextContent('HX-2611-001');
    expect(rows[0]).toHaveTextContent('11/2026');
    expect(rows[1]).toHaveTextContent('Issued numbers');
    expect(rows[0]).not.toHaveTextContent('Issued numbers');
    expect(within(rows[0]).getByText('In use')).toBeInTheDocument();

    // Typing a number by hand follows the type's default until changed.
    await user.click(
      screen.getByRole('combobox', { name: 'Typing a number by hand' }),
    );
    await user.click(await screen.findByRole('option', { name: 'Allowed' }));
    await waitFor(() =>
      expect(writes(calls)).toContainEqual(
        expect.objectContaining({
          method: 'PUT',
          path: 'numbering/types/invoice/settings',
          json: { manualNumber: true },
        }),
      ),
    );
    expect(
      screen.getByRole('button', { name: 'Numbering history' }),
    ).toHaveAttribute('href', '/settings/audit/events?module=numbering');
  });

  it('reorders, stops and deletes patterns from their menus', async () => {
    const user = userEvent.setup();
    const calls = await renderNumbering('/settings/numbering?type=invoice');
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

    // The default pattern has neither ordering nor stopping.
    const fallback = await menu('INVOICE-{YYYY}-{#####}');
    expect(
      within(fallback).queryByRole('menuitem', { name: 'Move up' }),
    ).not.toBeInTheDocument();
    expect(
      within(fallback).queryByRole('menuitem', { name: 'Stop using' }),
    ).not.toBeInTheDocument();
    await user.keyboard('{Escape}');

    await user.click(
      within(await menu('HX-{YY}{MM}-{###}')).getByRole('menuitem', {
        name: 'Delete',
      }),
    );
    const confirm = await screen.findByRole('alertdialog');
    expect(confirm).toHaveTextContent('Delete pattern HX-{YY}{MM}-{###}?');
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(writes(calls).at(-1)).toMatchObject({
        method: 'DELETE',
        path: 'numbering/series/hx',
      }),
    );
  });

  it('adds a pattern with a live preview and puts every refusal under its field', async () => {
    const user = userEvent.setup();
    let created = 0;
    const calls = await renderNumbering(
      '/settings/numbering?type=invoice',
      (call) => {
        if (call.path === 'numbering/types/invoice/preview') {
          const { pattern, reset } = call.json as {
            pattern: string;
            reset: string;
          };
          return reset === 'month' && !pattern.includes('{MM}')
            ? refusal('PATTERN_RESET', 'pattern')
            : { data: { number: 'HD-2611-001' } };
        }
        if (call.path === 'numbering/types/invoice/series') {
          created += 1;
          return created === 1
            ? refusal('NUMBERING_PREFIX_TAKEN', 'pattern')
            : { data: series('hd') };
        }
        return undefined;
      },
    );
    await user.click(
      await screen.findByRole('button', { name: 'Add pattern' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Add pattern' });
    const pattern = within(dialog).getByRole('textbox', { name: 'Pattern' });

    // Codes are inserted with the buttons and read back as chips.
    await user.click(pattern);
    await user.paste('HD-');
    await user.click(
      within(dialog).getByRole('button', {
        name: 'Insert a code: Year, 2 digits',
      }),
    );
    await user.click(
      within(dialog).getByRole('button', {
        name: 'Insert a code: Counter, 4 digits',
      }),
    );
    expect(pattern).toHaveValue('HD-{YY}{####}');
    // Counter buttons offer 4 to 6 digits; type the 3-digit counter by hand instead.
    await user.clear(pattern);
    await user.paste('HD-{YY}-{###}');
    expect(within(dialog).getByText('Year, 2 digits')).toBeInTheDocument();
    expect(within(dialog).getByText('Counter, 3 digits')).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole('combobox', { name: 'Starts again at 1' }),
    );
    await user.click(await screen.findByRole('option', { name: 'Each month' }));
    expect(
      await within(dialog).findByText(
        'A series reset by year, month or day must show that year, month or day in its pattern.',
      ),
    ).toBeInTheDocument();

    await user.clear(pattern);
    await user.paste('HD-{YY}{MM}-{###}');
    await waitFor(() =>
      expect(within(dialog).getByText('HD-2611-001')).toBeInTheDocument(),
    );

    // Saving without a complete condition sends nothing.
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      within(dialog).getByText(
        'Fill in the field and value of every condition.',
      ),
    ).toBeInTheDocument();
    expect(created).toBe(0);

    await user.type(
      within(dialog).getByRole('textbox', { name: 'Field name 1' }),
      'kind',
    );
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Value 1' }),
      'D',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    // The server's refusal reads in the application's words, under the pattern.
    expect(
      await within(dialog).findByText(
        /Another series of this type starts with the same fixed text/u,
      ),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText(/server text/u)).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(location()).toBe('/settings/numbering?type=invoice'),
    );
    expect(
      writes(calls)
        .filter((call) => call.path.endsWith('/series'))
        .at(-1),
    ).toMatchObject({
      method: 'POST',
      json: {
        pattern: 'HD-{YY}{MM}-{###}',
        reset: 'month',
        conditions: [{ field: 'kind', op: 'eq', value: 'D' }],
      },
    });
  });

  it('keeps a used pattern’s text and reset and says why', async () => {
    const user = userEvent.setup();
    const calls = await renderNumbering(
      '/settings/numbering/hy/edit?type=invoice',
    );
    const dialog = await screen.findByRole('dialog', { name: 'Edit pattern' });
    expect(
      await within(dialog).findByText('Text and reset are fixed'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('textbox', { name: 'Pattern' }),
    ).toHaveAttribute('readonly');
    expect(
      within(dialog).queryByRole('group', { name: 'Insert a code' }),
    ).not.toBeInTheDocument();
    const value = within(dialog).getByRole('textbox', { name: 'Value 1' });
    expect(value).toHaveValue('Y, Z');
    await user.clear(value);
    await user.type(value, 'Y, Z, W');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(writes(calls).at(-1)).toMatchObject({
        method: 'PATCH',
        path: 'numbering/series/hy',
      }),
    );
    expect(writes(calls).at(-1)!.json).toEqual({
      conditions: [{ field: 'kind', op: 'in', value: ['Y', 'Z', 'W'] }],
    });
  });

  it('sets the next number no lower than the period’s current one', async () => {
    const user = userEvent.setup();
    const calls = await renderNumbering(
      '/settings/numbering/hy/next?type=invoice&date=2026-11-21',
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Set next number',
    });
    expect(await within(dialog).findByText('HY-2026-0042')).toBeInTheDocument();
    const input = within(dialog).getByRole('textbox', {
      name: 'New next number',
    });
    await user.type(input, '10');
    await user.click(within(dialog).getByRole('button', { name: 'Set' }));
    expect(
      within(dialog).getByText(
        'Choose 42 or higher: numbers below it may already be issued in this period.',
      ),
    ).toBeInTheDocument();
    expect(writes(calls)).toEqual([]);

    await user.clear(input);
    await user.type(input, '100');
    await user.click(within(dialog).getByRole('button', { name: 'Set' }));
    await waitFor(() =>
      expect(writes(calls).at(-1)).toMatchObject({
        method: 'PUT',
        path: 'numbering/series/hy/next',
        json: { next: 100, date: '2026-11-21' },
      }),
    );
  });

  it('explains a list with no types', async () => {
    await renderNumbering('/settings/numbering', (call) =>
      call.path === 'numbering/types' ? { data: [] } : undefined,
    );
    expect(
      await screen.findByText('No document types or catalogs yet'),
    ).toBeInTheDocument();
  });

  it('reads conditions with the field titles and the names of units and Yes or No when the type is readable', async () => {
    const user = userEvent.setup();
    await renderNumbering('/settings/numbering?type=invoice', (call) => {
      if (call.path === 'numbering/types/invoice' && call.method === 'GET') {
        const state = invoice();
        return {
          data: {
            ...state,
            series: [
              {
                ...state.series[0],
                conditions: [
                  { field: 'unitId', op: 'in', value: ['u1', 'u9'] },
                ],
              },
              {
                ...state.series[1],
                conditions: [{ field: 'paid', op: 'eq', value: true }],
              },
              state.series[2],
            ],
          },
        };
      }
      if (call.path === 'documents/invoice')
        return {
          data: {
            key: 'invoice',
            fields: [
              { name: 'paid', type: 'boolean', title: 'Paid', common: false },
              { name: 'note', type: 'string', title: 'Note', common: false },
            ],
          },
        };
      if (call.path === 'documents/invoice/options/unitId') {
        expect(call.query).toEqual({ ids: 'u1,u9' });
        return { data: [{ id: 'u1', name: 'North branch' }] };
      }
      return undefined;
    });
    const rows = within(
      await screen.findByRole('list', { name: 'Patterns of Invoice' }),
    ).getAllByRole('listitem');
    // A known unit by its name, an unknown id as written.
    await waitFor(() =>
      expect(rows[0]).toHaveTextContent('Unit is one of North branch, u9'),
    );
    expect(rows[1]).toHaveTextContent('Paid is Yes');

    // The editor offers the fields by title and Yes or No for a boolean.
    await user.click(
      await screen.findByRole('button', {
        name: 'Actions for HY-{YYYY}-{####}',
      }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit pattern' });
    expect(
      within(dialog).getByRole('combobox', { name: 'Field 1' }),
    ).toHaveTextContent('Paid');
    expect(
      within(dialog).getByRole('combobox', { name: 'Value 1' }),
    ).toHaveTextContent('Yes');
  });

  it('sends a dialog opened without a type back to the page to choose one', async () => {
    await renderNumbering('/settings/numbering/new');
    await waitFor(() => expect(location()).toBe('/settings/numbering'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText('Choose a type')).toBeInTheDocument();
  });
});
