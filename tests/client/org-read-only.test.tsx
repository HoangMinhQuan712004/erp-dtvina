import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import OrganizationPage from '../../client/pages/settings/organization/index.js';
import type {
  MemberRow,
  OrgUnitRow,
} from '../../client/pages/settings/organization/model.js';

/**
 * Tổ chức for someone who may read it but not change it (organization-ui.md, mục 6 "Quyền chỉ xem"): everything to
 * look at, the main buttons in place but off with ⓘ, no row selection or row menus, the unit's ⋯ down to "Xem trên sơ
 * đồ", a person's sheet without add, remove or the profile link, and never an address (the server sends none; the
 * server tests check the refused writes and the missing addresses).
 */
const namespace = '@nocobase/org-read-only-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

const UNITS: OrgUnitRow[] = [
  {
    id: 'cty',
    title: 'Company',
    parentId: null,
    head: { id: 'an', name: 'An' },
    deputies: [],
    sortOrder: 0,
    active: true,
    effective: true,
    memberCount: 1,
  },
  {
    id: 'sales',
    title: 'Sales',
    parentId: 'cty',
    head: { id: 'binh', name: 'Bình' },
    deputies: [],
    sortOrder: 0,
    active: true,
    effective: true,
    memberCount: 1,
  },
];
const ROWS: MemberRow[] = [
  {
    id: 'binh',
    name: 'Bình',
    username: 'binh',
    email: null,
    disabled: false,
    unitId: 'sales',
    unitTitle: 'Sales',
    isMember: true,
    isPrimary: true,
    title: 'Manager',
    positions: ['head'],
    primaryUnit: { id: 'sales', title: 'Sales' },
  },
];

beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: /min-width:\s*1024px|pointer:\s*fine/u.test(query),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});
afterEach(() => vi.unstubAllGlobals());

it('shows a reader everything without a way to change it and without addresses', async () => {
  const user = userEvent.setup();
  await renderWithApp(
    <Routes>
      <Route path='/settings/organization' element={<OrganizationPage />} />
    </Routes>,
    {
      route: '/settings/organization?u=sales&t=members',
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        if (call.path === 'authorization/permissions')
          return {
            data: {
              unrestricted: false,
              permissions: [
                {
                  resource: { type: 'settings', id: 'org.units' },
                  actions: ['read'],
                },
                { resource: { type: 'user', id: '*' }, actions: ['read'] },
              ],
            },
          };
        if (call.path.startsWith('me/tableSettings/')) return { data: null };
        if (call.path === 'org/units') return { data: UNITS };
        if (call.path === 'org/people')
          return { data: [], meta: { limit: 50, offset: 0, hasMore: false } };
        if (call.path === 'org/units/sales/members')
          return {
            data: ROWS,
            meta: {
              limit: 50,
              offset: 0,
              hasMore: false,
              counts: {
                all: 1,
                head: 1,
                deputy: 0,
                dispatcher: 0,
                lead: 1,
                secondary: 0,
                nonMember: 0,
                disabled: 0,
              },
            },
          };
        if (call.path === 'org/users/binh')
          return {
            data: {
              position: 'head',
              primaryUnitId: 'sales',
              units: [
                {
                  id: 'sales',
                  title: 'Sales',
                  isPrimary: true,
                  effective: true,
                  jobTitle: 'Manager',
                },
              ],
              headOf: [{ id: 'sales', title: 'Sales' }],
              deputyOf: [],
              dispatcherOf: [],
            },
          };
        return { data: [] };
      }),
    },
  );
  const table = await screen.findByRole('table');
  await within(table).findByText('Manager');

  // The main buttons stay in place, off, with the reason beside them.
  expect(screen.getByRole('button', { name: 'Add people' })).toBeDisabled();
  expect(
    screen.getByRole('button', { name: 'Why this is off' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add unit' })).toBeDisabled();
  // No selection and no row menus.
  expect(within(table).queryByRole('checkbox')).not.toBeInTheDocument();
  expect(
    within(table).queryByRole('button', { name: 'Actions for Bình' }),
  ).not.toBeInTheDocument();
  // Nothing drags.
  for (const row of within(
    screen.getByRole('tree', { name: 'Unit tree' }),
  ).getAllByRole('treeitem'))
    expect(row).toHaveAttribute('draggable', 'false');

  // The unit's ⋯: only "View on chart" works.
  await user.click(screen.getByRole('button', { name: 'Actions for Sales' }));
  expect(
    await screen.findByRole('menuitem', { name: 'View on chart' }),
  ).not.toHaveAttribute('aria-disabled', 'true');
  for (const name of ['Edit details', 'Add sub-unit', 'Archive...'])
    expect(screen.getByRole('menuitem', { name })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  expect(
    screen.getByText('You can only view Organization'),
  ).toBeInTheDocument();
  await user.keyboard('{Escape}');

  // A person's sheet: units to read, no add, no menus, the primary radio off, no profile link.
  await user.click(within(table).getByRole('button', { name: /Bình/ }));
  const sheet = await screen.findByRole('dialog', { name: /Bình/ });
  await within(sheet).findByText('Manager');
  expect(
    within(sheet).getByRole('radio', { name: 'Make Sales the primary unit' }),
  ).toHaveAttribute('aria-disabled', 'true');
  expect(
    within(sheet).queryByRole('button', { name: /^Actions for/ }),
  ).not.toBeInTheDocument();
  expect(within(sheet).queryByText('Add to a unit')).not.toBeInTheDocument();
  expect(
    within(sheet).queryByRole('link', { name: /Open profile/ }),
  ).not.toBeInTheDocument();

  // No address anywhere on the page.
  await waitFor(() =>
    expect(document.body.textContent ?? '').not.toMatch(/@/u),
  );
  expect(document.querySelector('[title*="@"]')).toBeNull();
});
