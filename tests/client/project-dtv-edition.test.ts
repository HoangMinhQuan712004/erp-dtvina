/**
 * The browser of DT Vina as it is installed: the core's tests run with this project's data off (`underTest`), so here it is
 * switched on before anything is imported.
 */
import {
  resolveAppClientContributions,
  type AppClientRegisteredRoute,
} from '@nocobase/app-client/plugins';
import { expect, it, vi } from 'vitest';

const held = vi.hoisted(() => {
  const value = process.env.VITEST;
  delete process.env.VITEST;
  return value;
});

import { resolveDocumentLinks } from '../../client/lib/document-links.js';
import viVN from '../../client/locales/vi-VN.js';
import { REAL_INVOICE } from '../../client/project/dtvina/locales/plain-words.js';
import { openRoutes } from '../../client/routing/feature-routes.js';
import {
  buildRouteNavigation,
  routeKey,
  type RouteNavigationItem,
} from '../../client/routing/route-navigation.js';
import { createApplicationRoutes } from '../../client/routes.js';
import { PROJECT_CEILING, underTest } from '../../server/features/project.js';

process.env.VITEST = held;

const open = openRoutes(
  resolveAppClientContributions([
    {
      packageName: '@nocobase/app-template-default',
      source: 'application',
      routes: createApplicationRoutes({}),
    },
  ]).routes,
  PROJECT_CEILING,
);
const leaves = (item: RouteNavigationItem): RouteNavigationItem[] =>
  item.children.length ? item.children.flatMap(leaves) : [item];
const flat = (
  routes: readonly AppClientRegisteredRoute[],
): AppClientRegisteredRoute[] =>
  routes.flatMap((route) => [route, ...flat(route.children ?? [])]);

it('runs with the data of DT Vina', () => {
  expect(underTest).toBe(false);
});

it('the menu of Kho starts with the two slips, and no menu names a closed paper', () => {
  const menu = buildRouteNavigation(open, new Set());
  const names = menu
    .filter((item) => item.subsystem)
    .flatMap(leaves)
    .flatMap((item) => item.pages ?? []);
  const stock = menu.find((item) => item.subsystem === 'stock');
  expect(stock?.children.slice(0, 3).map((item) => item.route.name)).toEqual([
    'dtvGoodsReceipts',
    'dtvGoodsIssues',
    'stockEntries',
  ]);
  for (const name of [
    'salesDeliveryNotes',
    'salesInvoices',
    'purchaseReceipts',
    'purchaseInvoices',
    'salesReceipts',
    'purchasingPayments',
    'manufacturingJobCards',
  ])
    expect([name, names.includes(name)]).toEqual([name, false]);
});

it('every page of the slips is guarded by the right on its slip', () => {
  const pages = flat(open).filter((route) => /^dtvGoods/u.test(route.name));
  expect(pages.map((route) => [route.name, route.path])).toEqual([
    ['dtvGoodsReceipts', '/stock/goods-receipts'],
    ['dtvGoodsReceiptsNew', '/stock/goods-receipts/new'],
    ['dtvGoodsReceiptsRecord', '/stock/goods-receipts/:id'],
    ['dtvGoodsIssues', '/stock/goods-issues'],
    ['dtvGoodsIssuesNew', '/stock/goods-issues/new'],
    ['dtvGoodsIssuesRecord', '/stock/goods-issues/:id'],
  ]);
  for (const { name, authz } of pages)
    expect([name, authz]).toEqual([
      name,
      {
        resource: {
          type: 'composite',
          id: name.startsWith('dtvGoodsReceipt')
            ? 'doc.dtvGoodsReceipt'
            : 'doc.dtvGoodsIssue',
        },
        action: 'view',
      },
    ]);
  const links = resolveDocumentLinks(open, new Set(), routeKey);
  expect(links.recordPath('dtvGoodsReceipt', 'a')).toBe(
    '/stock/goods-receipts/a',
  );
  expect(links.recordPath('dtvGoodsIssue', 'a')).toBe('/stock/goods-issues/a');
});

it('the words a person reads name the slips', () => {
  expect(viVN.purchasingScreens.order.receive).toBe('Nhập kho');
  expect(viVN.shortForms.view.makeDelivery).toBe('Xuất kho');
  // A real invoice, such as the one a supplier sends, keeps its name (`REAL_INVOICE`).
  const said = (value: unknown, path = ''): string[] =>
    typeof value === 'string'
      ? /h(?:oá|óa) đơn/iu.test(value) && !REAL_INVOICE.test(path)
        ? [path]
        : []
      : Object.entries(value ?? {}).flatMap(([key, inner]) =>
          said(inner, path ? `${path}.${key}` : key),
        );
  expect(said(viVN)).toEqual([]);
});
