import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import PermissionsPage from '../../client/pages/settings/permissions/index.js';
import {
  BIG_CATALOG,
  bigMatrix,
  FIXTURE_SUBSYSTEMS,
  FIXTURE_TEXTS,
} from '../fixtures/permission-catalog.js';

/**
 * The grid's rows are memoized; writing the address (the open module, a filter, the search) must not re-render them,
 * on the real page with its own `go` (docs/design/roles-page-ui.md, mục 6; .agents/rules/permission-matrix.md,
 * Performance). Each grid row draws one LevelSwatch, so counting its calls counts row renders.
 */
const swatches = vi.hoisted(() => ({ count: 0 }));
vi.mock(
  '../../client/pages/settings/permissions/matrix/parts.js',
  async (importOriginal) => {
    const original =
      await importOriginal<
        typeof import('../../client/pages/settings/permissions/matrix/parts.js')
      >();
    return {
      ...original,
      LevelSwatch: (props: Parameters<typeof original.LevelSwatch>[0]) => {
        swatches.count += 1;
        return <original.LevelSwatch {...props} />;
      },
    };
  },
);

const namespace = '@nocobase/permission-matrix-renders-test';
const namespaces = {
  [namespace]: {
    'en-US': async () => ({
      default: {
        ...FIXTURE_TEXTS,
        ...enUS,
        docs: {
          ...enUS.docs,
          subsystems: { ...enUS.docs.subsystems, ...FIXTURE_SUBSYSTEMS },
        },
      },
    }),
  },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );
const SUMMARY = {
  key: 'sales',
  title: 'Sales',
  description: 'Creates orders',
  revision: 'r1',
  assignments: 2,
  recipientCount: 2,
  unrestricted: false,
  editable: true,
  deletable: true,
};

afterEach(() => window.localStorage.removeItem('erp2.roles.permissionLayout'));

it('writes the open module to the address without re-rendering the grid rows', async () => {
  const user = userEvent.setup();
  window.localStorage.setItem('erp2.roles.permissionLayout', 'grid');
  await renderWithApp(
    <Routes>
      <Route path='/settings/permissions' element={<PermissionsPage />} />
    </Routes>,
    {
      route: '/settings/permissions?granted=0',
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
                  resource: {
                    type: 'settings',
                    id: 'authorization.permission-sets',
                  },
                  actions: ['read', 'update'],
                },
              ],
            },
          };
        if (call.path.startsWith('me/tableSettings/')) return { data: null };
        if (call.path === 'erp/permissions/roles') return { data: [SUMMARY] };
        if (call.path === 'erp/permissions/catalog')
          return { data: BIG_CATALOG };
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
          return { data: { ...SUMMARY, matrix: bigMatrix() } };
        return { data: [] };
      }),
    },
  );
  const rows = BIG_CATALOG.types.length;
  await screen.findByTitle('Open Quotation');
  await waitFor(() =>
    expect(
      document.querySelectorAll('[data-matrix-scroll] tbody tr').length,
    ).toBeGreaterThan(rows),
  );
  // Tổng quan is built hidden beside the grid, after it; let that finish before counting. Reading it is the table of
  // subsystems (one row each), not a line per module.
  await waitFor(() =>
    expect(
      document.querySelectorAll('[data-matrix-scroll="overview"] tbody tr')
        .length,
    ).toBeGreaterThan(1),
  );
  const settled = swatches.count;
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(swatches.count).toBe(settled);

  // The open module: only its row (now selected) and the drawer's own swatch draw again, in the grid and in the hidden
  // Tổng quan.
  swatches.count = 0;
  await user.click(screen.getByTitle('Open Payslip'));
  await screen.findByRole('complementary');
  expect(swatches.count).toBeGreaterThan(0);
  expect(swatches.count).toBeLessThanOrEqual(6);

  // Another module: again two rows (the one left, the one opened) and the drawer, not one render per row.
  swatches.count = 0;
  await user.click(screen.getByTitle('Open Quotation'));
  await waitFor(() => expect(swatches.count).toBeGreaterThan(0));
  expect(swatches.count).toBeLessThanOrEqual(8);
});
