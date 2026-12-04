import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { describe, expect, it, vi } from 'vitest';

import {
  loadRouteModule,
  prefetchRouteModules,
} from '../../client/routing/route-modules.ts';

// perf-server.md, "Đợt 4": the modules of the routes an address names start loading ahead of the permissions.
function route(
  path: string,
  loads: string[],
  children: AppClientRegisteredRoute[] = [],
): AppClientRegisteredRoute {
  return {
    id: path,
    name: path,
    path,
    packageName: 'test',
    source: 'application',
    auth: 'required',
    authz: 'skip',
    componentLoader: vi.fn(async () => {
      loads.push(path);
      return { default: () => null };
    }),
    children,
  };
}

describe('route module prefetch', () => {
  it('loads the matched page and the routes it sits under, once, and nothing else', async () => {
    const loads: string[] = [];
    const tree = [
      route('/', loads),
      route('/sales/sales-invoices', loads, [
        route('/sales/sales-invoices/new', loads),
        route('/sales/sales-invoices/:id', loads),
      ]),
      route('/settings/users', loads),
    ];
    prefetchRouteModules(tree, '/sales/sales-invoices/abc');
    prefetchRouteModules(tree, '/sales/sales-invoices/abc');
    await Promise.resolve();
    expect(loads.sort()).toEqual([
      '/sales/sales-invoices',
      '/sales/sales-invoices/:id',
    ]);
  });

  it('prefers the fixed path over a parameter, as the router does', async () => {
    const loads: string[] = [];
    const tree = [
      route('/sales/sales-invoices', loads, [
        route('/sales/sales-invoices/new', loads),
        route('/sales/sales-invoices/:id', loads),
      ]),
    ];
    prefetchRouteModules(tree, '/sales/sales-invoices/new');
    await Promise.resolve();
    expect(loads.sort()).toEqual([
      '/sales/sales-invoices',
      '/sales/sales-invoices/new',
    ]);
  });

  it('asks again only for a retry', async () => {
    const loader = vi.fn(async () => ({ default: () => null }));
    await loadRouteModule(loader);
    await loadRouteModule(loader);
    expect(loader).toHaveBeenCalledTimes(1);
    await loadRouteModule(loader, 1);
    await loadRouteModule(loader, 1);
    expect(loader).toHaveBeenCalledTimes(2);
  });
});
