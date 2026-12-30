/**
 * The CRM of DT Vina (`client/project/dtvina/crm/`), in the browser as it is installed: `underTest` is off while the modules load.
 * What a part does is tested in a file of its own (`project-dtv-<part>.test.tsx`).
 */
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthenticationProvider,
  authenticationClientToken,
} from '@nocobase/app-plugin-authentication/client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import {
  resolveAppClientContributions,
  type AppClientRegisteredRoute,
} from '@nocobase/app-client/plugins';
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import type { ComponentType } from 'react';
import { expect, it, vi } from 'vitest';

const held = vi.hoisted(() => {
  const value = process.env.VITEST;
  delete process.env.VITEST;
  return value;
});

import viVN from '../../client/locales/vi-VN.js';
import { openRoutes } from '../../client/routing/feature-routes.js';
import { createApplicationRoutes } from '../../client/routes.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { PROJECT_CEILING } from '../../server/features/project.js';

process.env.VITEST = held;

const tree = resolveAppClientContributions([
  {
    packageName: '@nocobase/app-template-default',
    source: 'application',
    routes: createApplicationRoutes({}),
  },
]).routes;
const all = (
  routes: readonly AppClientRegisteredRoute[],
): AppClientRegisteredRoute[] =>
  routes.flatMap((route) => [route, ...all(route.children ?? [])]);

const PAGES = [
  ['dtvOverview', '/sales/overview', 'Tổng quan kinh doanh'],
  ['dtvActivities', '/sales/calendar', 'Lịch làm việc'],
  ['dtvCostings', '/sales/costings', 'Tính giá thành'],
  ['dtvContracts', '/sales/contracts', 'Hợp đồng'],
  ['dtvCashBook', '/sales/cash-book', 'Sổ quỹ'],
] as const;

it.each(PAGES)('%s is a page with its name', async (name, path, title) => {
  const route = all(openRoutes(tree, PROJECT_CEILING)).find(
    (one) => one.name === name,
  );
  expect(route?.path).toBe(path);
  const page = await route!.componentLoader!();
  const Page = page.default as ComponentType;
  await renderWithApp(
    <AuthenticationProvider>
      <Page />
    </AuthenticationProvider>,
    {
      // A page asks what the person may do.
      services: (app) => {
        app.container.instance(authenticationClientToken, {
          getSession: async () => ({ data: null }),
        } as never);
        app.container.singleton(
          authorizationClientToken,
          (resolver) =>
            new AuthorizationClient(resolver.resolve(apiClientToken)),
        );
      },
      route: path,
      locale: 'vi-VN',
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: { ...viVN } },
      // A page that is a list asks for its type and its records.
      fetch: answerApi(({ path }) => ({
        data: path.startsWith('documents/')
          ? { items: [], hasMore: false, statuses: [], fields: [], lines: [] }
          : path.startsWith('dtv/cash/book')
            ? { funds: [], lines: [], more: false }
            : [],
      })),
    },
  );
  // Asked anew each time: a page may draw its name while its type is read, and again with the list.
  await waitFor(() =>
    expect(
      screen.getByRole('heading', { level: 1, name: title }),
    ).toBeInTheDocument(),
  );
});

it('goes with its key', () => {
  const names = all(openRoutes(tree, [...PROJECT_CEILING, 'dtvCrm'])).map(
    (route) => route.name,
  );
  for (const [name] of PAGES) expect(names).not.toContain(name);
  expect(names).toContain('dtvGoodsIssues');
});
