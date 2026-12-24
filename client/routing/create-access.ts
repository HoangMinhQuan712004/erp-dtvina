import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';

/**
 * Application change (.agents/rules/shell.md): the one place an entry form is closed to who may not make the record. A
 * list route checks `view` of its type and its `new` child opens over it; typed by hand, that address showed the whole
 * form. The child is marked here with the types whose `create` opens it, and `ClientRoute` refuses it otherwise.
 */
export type CreateRoute = AppClientRegisteredRoute & {
  /** Document types or catalogs: being allowed to make any one of them opens the form. */
  readonly createOf?: readonly string[];
};

/** A return is made against a delivery or an invoice: either right opens its form. */
const EITHER: Readonly<Record<string, readonly string[]>> = {
  salesReturnsNew: ['deliveryNote', 'salesInvoice'],
  purchasingReturnsNew: ['purchaseReceipt', 'purchaseInvoice'],
};

function viewedType(route: AppClientRegisteredRoute): string | undefined {
  const { authz } = route;
  if (!authz || authz === 'skip' || authz === 'unrestricted') return undefined;
  const { type, id } = authz.resource;
  return type === 'composite' && id.startsWith('doc.')
    ? id.slice('doc.'.length)
    : undefined;
}

export function withCreateAccess(
  routes: readonly AppClientRegisteredRoute[],
  parent?: AppClientRegisteredRoute,
): readonly CreateRoute[] {
  return routes.map((route) => {
    const type = parent ? viewedType(parent) : undefined;
    const createOf =
      type &&
      route.path
        ?.replace(/^\/|\/$/gu, '')
        .split('/')
        .pop() === 'new'
        ? (EITHER[route.name ?? ''] ?? [type])
        : undefined;
    return {
      ...route,
      ...(createOf ? { createOf } : {}),
      ...(route.children
        ? { children: withCreateAccess(route.children, route) }
        : {}),
    };
  });
}
