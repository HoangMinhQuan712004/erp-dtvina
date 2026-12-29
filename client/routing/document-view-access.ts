import type { ApiClient } from '@nocobase/app-client';
import {
  useAuthorizationClient,
  useAuthorizationRevision,
  type AuthorizationClient,
  type AuthorizationRequirement,
} from '@nocobase/app-plugin-authorization/client';
import { useApiClient } from '@nocobase/app-client';
import { useEffect, useMemo, useState } from 'react';

import { useAskedType } from '../project/dtvina/asked-type.js';

/**
 * Application change (owner decision 2026-11-25, docs/design/catalogs.md): a page opens for whoever may view a document
 * type or catalog, whatever the record scope. `client.can()` reads the session's permission snapshot, and that
 * snapshot leaves out an action granted only with a condition (a role that views "Cá nhân" records only), so the
 * built-in check hides the page from exactly the people the owner wants to let in. For a `composite` `doc.<key>` view
 * check, the answer comes from `GET /api/documents`, which the server fills from the same decision it makes on every
 * request. Every other requirement keeps going through `client.can`. See .agents/rules/shell.md.
 */
export function documentViewKey(
  check: AuthorizationRequirement | undefined,
): string | undefined {
  if (!check || check === 'unrestricted') return undefined;
  return check.action === 'view' ? documentKey(check) : undefined;
}

/** The type key of any `composite` `doc.<key>` requirement, whatever its action (Sửa, Xoá, Nhân bản…). */
export function documentKey(
  check: AuthorizationRequirement | undefined,
): string | undefined {
  if (!check || check === 'unrestricted') return undefined;
  const { resource } = check;
  return resource.type === 'composite' && resource.id.startsWith('doc.')
    ? resource.id.slice('doc.'.length)
    : undefined;
}

interface Listing {
  readonly revision: number;
  readonly keys: Promise<ReadonlyMap<string, ReadonlySet<string>>>;
}
// One request per session snapshot, shared by every route and the menu; a new revision (permissions or session
// changed) asks again.
const listings = new WeakMap<AuthorizationClient, Listing>();

function viewableTypes(
  api: ApiClient,
  client: AuthorizationClient,
): Promise<ReadonlyMap<string, ReadonlySet<string>>> {
  const revision = client.revision();
  const known = listings.get(client);
  if (known && known.revision === revision) return known.keys;
  const keys = api
    .request<{ data: { key: string; actions?: string[] }[] }>({
      path: 'documents',
    })
    .then(
      ({ data }) =>
        new Map(
          data.map((type) => [type.key, new Set(type.actions ?? ['view'])]),
        ),
    );
  const listing = { revision, keys };
  listings.set(client, listing);
  // A failed request is not kept: the next check asks again.
  keys.catch(() => {
    if (listings.get(client) === listing) listings.delete(client);
  });
  return keys;
}

/**
 * The answers already had, per session snapshot, so a screen drawn again (the second record opened) has them on its first
 * render instead of one frame later (.agents/rules/performance.md, "Opening a record in one round"). A new revision
 * starts empty.
 */
const answered = new WeakMap<
  AuthorizationClient,
  { revision: number; can: Map<string, boolean> }
>();

function answersOf(client: AuthorizationClient): Map<string, boolean> {
  const revision = client.revision();
  let held = answered.get(client);
  if (!held || held.revision !== revision)
    answered.set(client, (held = { revision, can: new Map() }));
  return held.can;
}

/** Whether the session permits the requirement; throws when the answer cannot be had. */
export async function canAccess(
  api: ApiClient,
  client: AuthorizationClient,
  check: AuthorizationRequirement,
): Promise<boolean> {
  // The snapshot settles administrators and unconditional grants without a request.
  if (await client.can(check)) return true;
  const key = documentKey(check);
  if (key === undefined || check === 'unrestricted') return false;
  // `actions` are the ones the caller's roles give on the type, conditional grants included.
  return (
    (await viewableTypes(api, client)).get(key)?.has(check.action) ?? false
  );
}

/**
 * `useCan` for a requirement, with the document rule above: any action of a `doc.<key>` composite is also answered from
 * the server's list. Answers at the level of the type; a record's own answer is its bundle's `permissions`.
 */
export function useRouteCan(check: AuthorizationRequirement | undefined): {
  readonly can: boolean;
  readonly isPending: boolean;
} {
  const api = useApiClient();
  const client = useAuthorizationClient();
  const revision = useAuthorizationRevision();
  // Primitives, like `useCan`, so an equal requirement in a new object does not ask again.
  const unrestricted = check === 'unrestricted';
  const type = check && !unrestricted ? check.resource.type : undefined;
  const id = check && !unrestricted ? check.resource.id : undefined;
  const action = check && !unrestricted ? check.action : undefined;
  const request = useMemo(
    () => ({ api, client, revision, unrestricted, type, id, action }),
    [api, client, revision, unrestricted, type, id, action],
  );
  const asked = unrestricted ? 'unrestricted' : `${type}:${id}:${action}`;
  const [result, setResult] = useState<
    { request: typeof request; can: boolean } | undefined
  >(() => {
    const known = check ? answersOf(client).get(asked) : undefined;
    return known === undefined ? undefined : { request, can: known };
  });
  useEffect(() => {
    let requirement: AuthorizationRequirement;
    if (request.unrestricted) requirement = 'unrestricted';
    else if (
      request.type !== undefined &&
      request.id !== undefined &&
      request.action !== undefined
    )
      requirement = {
        resource: { type: request.type, id: request.id },
        action: request.action,
      };
    else return;
    let current = true;
    const held = answersOf(request.client);
    const name = request.unrestricted
      ? 'unrestricted'
      : `${request.type}:${request.id}:${request.action}`;
    void canAccess(request.api, request.client, requirement).then(
      (can) => {
        held.set(name, can);
        if (current) answer(can);
      },
      () => current && answer(false),
    );
    // The same answer as the one remembered keeps it: a new object drew the form that asked once more.
    function answer(can: boolean): void {
      setResult((old) =>
        old?.request === request && old.can === can ? old : { request, can },
      );
    }
    return () => {
      current = false;
    };
  }, [request]);
  const active = check !== undefined;
  const fresh = result?.request === request;
  return {
    can: active && fresh && result.can,
    isPending: active && !fresh,
  };
}

/** Whether the session may take `action` on records of document type or catalog `key` (some record, maybe not each). */
export function useDocumentCan(
  key: string,
  action: string,
): { readonly can: boolean; readonly isPending: boolean } {
  // Project edition: dtvina, a closed paper is nobody's to make, and its slip's right answers for it.
  const asked = useAskedType(key, action);
  const requirement = useMemo(
    () => ({ resource: { type: 'composite', id: `doc.${asked}` }, action }),
    [asked, action],
  );
  // An empty key asks nothing, for a caller that only sometimes has a type to check.
  return useRouteCan(asked ? requirement : undefined);
}
