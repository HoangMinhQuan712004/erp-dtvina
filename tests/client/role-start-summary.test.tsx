import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import { RoleStartSummary } from '../../client/pages/settings/permissions/role-start-summary.js';

/**
 * The line under "Bắt đầu từ…" of the create-role dialog: what the new role starts with, counted from the role it copies
 * (all its actions, and the high-risk ones among them), and nothing counted until that role is read.
 */
const namespace = '@nocobase/role-start-test';
const namespaces = {
  [namespace]: {
    'en-US': async () => ({
      default: { ...enUS, tests: { orderA: 'Order A', orderB: 'Order B' } },
    }),
  },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );
const type = (key: string, title: string) => ({
  key,
  title,
  kind: 'document',
  subsystem: 'general',
  actions: [
    { name: 'view', standard: true, highRisk: false },
    { name: 'create', standard: true, highRisk: false },
    { name: 'delete', standard: true, highRisk: true },
  ],
  groups: [],
  scopes: ['erp.all', 'erp.unit', 'erp.personal'],
});
const CATALOG = {
  types: [type('A', 'tests.orderA'), type('B', 'tests.orderB')],
  highRiskActions: ['delete'],
};

async function render(matrix: object) {
  await renderWithApp(<RoleStartSummary from='sales' name='Sales' />, {
    namespace,
    namespaces,
    services,
    fetch: answerApi((call) => {
      if (call.path === 'erp/permissions/catalog') return { data: CATALOG };
      if (call.path === 'authorization/permissionSets/options')
        return {
          data: {
            sections: [],
            subjectTypes: [],
            recordAccess: [],
            collections: [],
          },
        };
      if (call.path === 'erp/permissions/roles/sales')
        return { data: { key: 'sales', matrix } };
      return { data: [] };
    }),
  });
}

it('counts the actions the chosen role holds and how many of them are risky', async () => {
  await render({
    documents: {
      A: {
        actions: ['view', 'create', 'delete'],
        scope: 'erp.all',
        groups: {},
      },
      B: { actions: ['view'], scope: 'erp.all', groups: {} },
    },
    admin: [],
  });
  expect(
    await screen.findByText('Copies 4 permissions from Sales'),
  ).toBeVisible();
  expect(screen.getByText('1 of them risky')).toBeVisible();
});

it('says no risk when the chosen role holds none', async () => {
  await render({
    documents: {
      A: { actions: ['view'], scope: 'erp.all', groups: {} },
    },
    admin: [],
  });
  expect(
    await screen.findByText('Copies 1 permission from Sales'),
  ).toBeVisible();
  expect(screen.queryByText(/of them risky/u)).toBeNull();
});
