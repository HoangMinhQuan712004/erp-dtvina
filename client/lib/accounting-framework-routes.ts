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
    'accountingTt99B01Klt',
    'accountingTt99B02Klt',
    'accountingTt99B03Klt',
    'accountingTt99InterimReports',
    'accountingTt99B01a',
    'accountingTt99B02a',
    'accountingTt99B03a',
    'accountingTt99B01b',
    'accountingTt99B02b',
    'accountingTt99B03b',
  ]),
  tt133: new Set([
    'accountingTt133Reports',
    'accountingTt133B01a',
    'accountingTt133B01b',
    'accountingTt133B01Klt',
    'accountingTt133B01Sn',
    'accountingTt133B02',
    'accountingTt133B02Sn',
    'accountingTt133B03',
    'accountingTt133F01',
  ]),
};

/**
 * The route of each statement a regime may have, by the form name the server gives (`GET accounting/financial/framework` `forms`):
 * the statements a fiscal year's basis has (going concern, not a going concern, micro enterprise: docs/design/accounting-fields/bctc-bo-sung.md 1).
 * A form without a page here (`b09`, until its screen exists) hides nothing.
 */
const FORM_ROUTES: Readonly<
  Record<AccountingFramework, Readonly<Record<string, string>>>
> = {
  tt99: {
    b01: 'accountingTt99B01',
    b02: 'accountingTt99B02',
    b03: 'accountingTt99B03',
    b01klt: 'accountingTt99B01Klt',
    b02klt: 'accountingTt99B02Klt',
    b03klt: 'accountingTt99B03Klt',
    b01a: 'accountingTt99B01a',
    b02a: 'accountingTt99B02a',
    b03a: 'accountingTt99B03a',
    b01b: 'accountingTt99B01b',
    b02b: 'accountingTt99B02b',
    b03b: 'accountingTt99B03b',
  },
  tt133: {
    b01a: 'accountingTt133B01a',
    b01b: 'accountingTt133B01b',
    b01klt: 'accountingTt133B01Klt',
    b01sn: 'accountingTt133B01Sn',
    b02: 'accountingTt133B02',
    b02sn: 'accountingTt133B02Sn',
    b03: 'accountingTt133B03',
    f01: 'accountingTt133F01',
  },
};

/** The forms of the default basis (going concern), used while the basis is not yet known. */
const DEFAULT_FORMS: Readonly<Record<AccountingFramework, readonly string[]>> =
  {
    tt99: ['b01', 'b02', 'b03', 'b01a', 'b02a', 'b03a', 'b01b', 'b02b', 'b03b'],
    tt133: ['b01a', 'b01b', 'b02', 'b03', 'f01'],
  };

/**
 * The names of the routes to keep from the viewer for this regime and its statements (or for both regimes while the regime is
 * unknown). Within the regime, a statement the basis of the current fiscal year does not have is kept too.
 */
export function frameworkHiddenNames(
  framework: AccountingFramework | undefined,
  forms?: readonly string[],
): ReadonlySet<string> {
  // The list of the notes (`accountingFinancialNotes`) is in neither set: both circulars have a B09, on one page.
  if (!framework)
    return new Set([...FRAMEWORK_ROUTES.tt99, ...FRAMEWORK_ROUTES.tt133]);
  const other = framework === 'tt99' ? 'tt133' : 'tt99';
  const hidden = new Set(FRAMEWORK_ROUTES[other]);
  const shown = new Set(forms ?? DEFAULT_FORMS[framework]);
  for (const [form, name] of Object.entries(FORM_ROUTES[framework]))
    if (!shown.has(form)) hidden.add(name);
  // The fold of the interim statements goes with its pages.
  if (framework === 'tt99' && !shown.has('b01a'))
    hidden.add('accountingTt99InterimReports');
  return hidden;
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
