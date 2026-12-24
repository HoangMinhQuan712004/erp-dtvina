import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';

import type { ScreenConfig } from './types.js';

/** What a route needs of a screen: where it lives and what it is called, no component (the screens load lazily). */
export type ScreenStatic = Pick<
  ScreenConfig,
  'key' | 'icon' | 'path' | 'routeName' | 'titleKey' | 'shortTitleKey' | 'shortNewKey' | 'text' | 'base'
>;

type Loader = NonNullable<AppClientRouteDefinition['componentLoader']>;

/**
 * A B12 screen's routes: the list under the accounting module, the add form and the record's drawer as the list's children.
 * Like the closing voucher, the page opens for whoever may view the type; the server checks every request. `list` is the
 * lazy loader of the list page (each screen draws its own columns).
 */
export function screenRoute(
  config: ScreenStatic,
  list: Loader,
  record: Loader,
  create: Loader,
  /** An add page that opens its own panel (a dialog in one edition, a drawer in another): no panel is opened for it. */
  ownPanel = false,
): AppClientRouteDefinition {
  return {
    name: config.routeName,
    path: config.path.replace(/^\//u, ''),
    auth: 'required',
    authz: {
      resource: { type: 'composite', id: `doc.${config.key}` },
      action: 'view',
    },
    navigation: { title: config.titleKey, icon: config.icon },
    breadcrumb: { title: config.titleKey },
    componentLoader: list,
    children: [
      {
        name: `${config.routeName}New`,
        path: 'new',
        ...(ownPanel
          ? {}
          : {
              presentation: {
                kind: 'drawer' as const,
                title: config.text.newTitle,
              },
            }),
        componentLoader: create,
      },
      {
        name: `${config.routeName}Record`,
        path: ':id',
        presentation: { kind: 'drawer', title: config.titleKey },
        componentLoader: record,
      },
    ],
  };
}
