import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { UnitsTab } from '../../client/pages/settings/user-admin/units-tab.js';
import enUS from '../../client/locales/en-US.js';

/** Hồ sơ › Đơn vị (access-redesign.md): head, deputy and dispatcher show as labels, changed in Organisation. */
const namespace = '@nocobase/units-tab-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

it('shows where the person dispatches, as a label with a link to change it in Organisation', async () => {
  await renderWithApp(
    <UnitsTab userId='lan' userName='Lan' onSaved={vi.fn()} />,
    {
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
              ],
            },
          };
        if (call.path === 'org/users/lan')
          return {
            data: {
              position: null,
              primaryUnitId: 'u1',
              units: [
                {
                  id: 'u1',
                  title: 'Unit 1',
                  isPrimary: true,
                  effective: true,
                  jobTitle: 'Clerk',
                },
              ],
              headOf: [{ id: 'u1', title: 'Unit 1' }],
              deputyOf: [],
              // Dispatches for a unit she is not a member of, and for her own.
              dispatcherOf: [
                { id: 'u1', title: 'Unit 1' },
                { id: 'u2', title: 'Unit 2' },
              ],
            },
          };
        return { data: [] };
      }),
    },
  );
  const list = await screen.findByRole('list', {
    name: 'Units of this person',
  });
  const rows = within(list).getAllByRole('listitem');
  expect(rows).toHaveLength(2);
  const [own, other] = rows;
  expect(within(own).getByText('Head')).toBeInTheDocument();
  expect(within(own).getByText('Dispatcher')).toBeInTheDocument();
  expect(within(other).getByText('Unit 2')).toBeInTheDocument();
  expect(within(other).getByText('Dispatcher')).toBeInTheDocument();
  expect(within(other).getByText('not a member')).toBeInTheDocument();
  expect(
    within(other).getByRole('link', { name: 'Change in Organisation' }),
  ).toHaveAttribute('href', '/settings/organization?unit=u2&tab=members');
});
