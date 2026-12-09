import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';

import type { AccountingFramework } from '#hooks/use-accounting-framework';

/**
 * The statement pages of each regime (docs/design/accounting-fields/tt133.md 5): a company keeps its books under one circular and sees
 * the set of that circular only. These are route names (`client/pages/accounting/financial/routes.ts`); the shell
 * (`useRouteNavigation`) puts the routes of the other regime among the pages the viewer may not open, so they leave the menu and a
 * typed address shows the "no access" page. While the regime is not yet known both sets are kept out of the menu.
 */
const FRAMEWORK_ROUTES: Readonly<
  Record<AccountingFramework, ReadonlySet<string>>
> = {
  tt99: new Set([
    'accountingTt99Reports',
    'accountingTt99B01',
    'accountingTt99B02',
    'accountingTt99B03',
  ]),
  tt133: new Set([
    'accountingTt133Reports',
    'accountingTt133B01a',
    'accountingTt133B01b',
    'accountingTt133B02',
    'accountingTt133B03',
    'accountingTt133F01',
  ]),
};

/** The names of the routes to keep from the viewer for this regime (or for both while it is unknown). */
export function frameworkHiddenNames(
  framework: AccountingFramework | undefined,
): ReadonlySet<string> {
  if (framework === 'tt99') return FRAMEWORK_ROUTES.tt133;
  if (framework === 'tt133') return FRAMEWORK_ROUTES.tt99;
  return new Set([...FRAMEWORK_ROUTES.tt99, ...FRAMEWORK_ROUTES.tt133]);
}

/** The route keys (`routeKey`) of every route with one of the names, groups and nested ones included. */
export function frameworkHiddenKeys(
  routes: readonly AppClientRegisteredRoute[],
  names: ReadonlySet<string>,
  keyOf: (route: AppClientRegisteredRoute) => string,
): Set<string> {
  const out = new Set<string>();
  const walk = (nodes: readonly AppClientRegisteredRoute[]): void => {
    for (const route of nodes) {
      if (names.has(route.name)) out.add(keyOf(route));
      walk(route.children ?? []);
    }
  };
  walk(routes);
  return out;
}
