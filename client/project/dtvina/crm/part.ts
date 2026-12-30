import type {
  AppClientRegisteredRoute,
  AppClientRouteComponentLoader,
} from '@nocobase/app-client/plugins';
import type { LucideIcon } from 'lucide-react';

import type { DocumentTypeRoutes } from '#lib/document-links';

/**
 * One part of the CRM in the browser (`index.ts` lists them). It is read when the application starts, so it names pages and loads
 * none: what a page draws is behind its loader, and the tabs of a customer or a product are in the part's own `tabs.ts`.
 */
export interface ClientPart {
  /** The part's pages, inside the module `parent` (Bán hàng). */
  readonly routes: (
    parent: AppClientRegisteredRoute,
  ) => readonly AppClientRegisteredRoute[];
  /** Where search, related documents and notices find the part's types. */
  readonly links: readonly DocumentTypeRoutes[];
}

type Right = NonNullable<AppClientRegisteredRoute['authz']>;

/** The right to view the records of a type. */
export const viewOf = (type: string): Right => ({
  resource: { type: 'composite', id: `doc.${type}` },
  action: 'view',
});

/** A page with a row in the menu; `children` are the drawers over it, each at its whole address. */
export function crmPage(
  parent: AppClientRegisteredRoute,
  page: {
    readonly name: string;
    readonly path: string;
    readonly title: string;
    readonly icon: LucideIcon;
    readonly authz: Right;
    readonly load: AppClientRouteComponentLoader;
    readonly children?: readonly {
      readonly name: string;
      readonly path: string;
      readonly title: string;
      readonly load: AppClientRouteComponentLoader;
    }[];
  },
): AppClientRegisteredRoute {
  const { name, path, title, icon, authz, load, children } = page;
  const base = (own: string) => ({
    id: `${parent.id}.${own}`,
    name: own,
    packageName: parent.packageName,
    source: parent.source,
    auth: 'required' as const,
    authz,
  });
  return {
    ...base(name),
    path,
    navigation: { title, icon },
    breadcrumb: { title },
    componentLoader: load,
    ...(children
      ? {
          children: children.map((one) => ({
            ...base(one.name),
            path: one.path,
            presentation: { kind: 'drawer' as const, title: one.title },
            componentLoader: one.load,
          })),
        }
      : {}),
  };
}
